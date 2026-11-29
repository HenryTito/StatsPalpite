# Sprint 3 — complementares

Grupos privados, áudio do palpite, palpite ao vivo por WebSocket, relatório
semanal em PDF e o cache do RNF02. O teste de carga está em
[carga.md](carga.md).

| Item | Req.  | Nível         | Onde                                                                                                                                                                           | Verificação                                                                                                                                                         |
| ---- | ----- | ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| B099 | RF23  | Mínimo        | `groupService`, rotas `/groups`, telas `Grupos` e `Grupo` (Perfil → Grupos privados)                                                                                           | convite por código, só o dono vê e troca o código, ranking que começa no dia da entrada, herança do grupo quando o dono sai, `CHECK` de nome e de formato do código |
| B100 | RF50  | Mínimo        | `audioService`, `providers/storage`, `POST/GET/DELETE /predictions/:id/audio`, `GravadorAudio` no registro do palpite, `AudioPlayerButton` no feed e na aba Galera             | 30 s no máximo (aparelho para sozinho; API e banco recusam acima), 1 MB, assinatura do arquivo conferida, só o dono grava ou apaga, regravar apaga o arquivo antigo |
| B101 | RF51  | Demonstrativo | `realtime/liveChannel.js` em `/api/v1/live`, `liveService`, `useCanalAoVivo`, `PalpiteAoVivo` na tela ao vivo                                                                  | handshake recusado sem token (401 antes do upgrade), snapshot ao entrar, placar empurrado, palpite do próximo gol transmitido a todos, rota REST de fallback        |
| B102 | RF40  | Mínimo        | `reportService` (pdfkit + nodemailer), job no `scheduler`, `PUT /reports/weekly/preference`, `GET /reports/weekly/preview`, `POST /admin/reports/weekly/send`, bloco no Perfil | PDF real gerado no teste, janela semanal, envio único por semana, admin dispara agora, caixa de saída quando falta SMTP                                             |
| B103 | RNF02 | Demonstrativo | `RedisTtlCache`, `middlewares/responseCache.js`, índices `users_ranking_order_idx` e `predictions_match_created_idx`, `scripts/load-test.js`, `scripts/ws-load-test.js`        | Redis ausente, fora do ar e falhando no meio do comando caem para memória sem erro; `X-Cache: HIT` na segunda chamada; números em [carga.md](carga.md)              |

Testes: `backend/tests/integration/sprint3-complementares.test.js` (31 casos)
e `tests/modules/complementares.test.ts` no app (8 casos).

## Grupos privados (RF23)

- O código tem 8 caracteres de um alfabeto sem `0/O` e `1/I`, porque ele é
  ditado e digitado à mão. A entrada aceita minúsculas, espaço e hífen.
- **Ranking isolado**: cada membro só soma os palpites apurados depois que
  entrou. Somar a pontuação global deixaria quem chegou depois atrás para
  sempre por pontos feitos fora do grupo.
- Quem está de fora recebe 404, não 403: não descobre que o grupo existe.
- Limites: 50 membros por grupo e 20 grupos por pessoa. A entrada trava a linha
  do grupo, então duas entradas simultâneas não passam do limite.
- O dono que sai passa o grupo para o membro mais antigo. O último a sair apaga
  o grupo.

**Simplificação (Mínimo):** sem rodadas configuráveis, como a planilha prevê.
O ranking do grupo é um só, desde a entrada de cada um.

## Áudio do palpite (RF50)

- Gravado no app com `expo-audio` (AAC/M4A), anexado depois que o palpite é
  salvo. Se o envio falhar, o palpite continua salvo e "Confirmar" reenvia só
  o áudio, sem criar outro palpite.
- Fica em disco no backend (`STORAGE_DIR`), atrás do contrato
  `StorageProvider`. O `FirebaseStorageProvider` está pronto: o Firebase
  Storage só existe no plano **Blaze**, e o projeto ficou no Spark. Para
  ativar: mudar para o Blaze, criar o Storage, `STORAGE_DRIVER=firebase` e
  `FIREBASE_STORAGE_BUCKET`.
- A rota de leitura é autenticada; o player recebe o token no cabeçalho. O
  áudio só baixa no primeiro toque.
- A chave do arquivo é validada antes de virar caminho (`../` é recusado).

**Simplificação (Mínimo):** a duração vem do aparelho, que é quem gravou. O
servidor não decodifica o áudio: limita o tamanho a 1 MB (30 s de AAC a
128 kbps dão cerca de 480 KB) e confere a assinatura do formato. Arquivos de
palpites apagados não são varridos do disco.

## Palpite ao vivo por WebSocket (RF51)

Um único WebSocket por aparelho em `/api/v1/live`. Todas as mensagens levam o
`matchId`; o app se inscreve na partida que está olhando.

| Direção        | Mensagens                                                                                                             |
| -------------- | --------------------------------------------------------------------------------------------------------------------- |
| app → servidor | `subscribe`, `unsubscribe`, `pick` (`home`/`away`/`none`), `ping`                                                     |
| servidor → app | `welcome`, `snapshot`, `match` (placar, minuto, status), `events` (lances novos), `picks` (contagem), `error`, `pong` |

- O token é conferido no `upgrade`, antes de o socket abrir (cabeçalho
  `Authorization` ou `?token=`).
- Com o canal aberto, a tela ao vivo para o polling e mostra "Tempo real". Se o
  canal cai, o polling adaptativo da Sprint 2 volta, e a tela oferece
  "Reconectar".
- "Quem marca o próximo gol?" aparece com a partida ao vivo. Uma escolha por
  pessoa e partida (`UNIQUE` no banco); mudar de ideia troca a escolha.
- Quem entra junto na mesma partida compartilha a mesma leitura do banco
  (memo de 3 s), o que dobrou a vazão de entrada no teste com 2.000 sockets.

**Limitações (Demonstrativo):**

- O palpite ao vivo não vale ponto. Apurar "próximo gol" exige o minuto de
  cada gol em tempo real, e a fonte gratuita não publica lances.
- O placar é lido da mesma fonte do polling, a cada `LIVE_POLL_SECONDS` (15 s),
  só para partidas com alguém inscrito.
- Sem reconexão automática com backoff: o app volta ao polling e reconecta ao
  voltar do segundo plano ou no toque.
- Um processo só. Com várias instâncias, o broadcast passaria pelo pub/sub do
  Redis.

## Relatório semanal em PDF (RF40)

- Segunda-feira 08:00 de Brasília (`WEEKLY_REPORT_WEEKDAY=1`,
  `WEEKLY_REPORT_HOUR_UTC=11`). O job roda de hora em hora e só manda para quem
  ainda não recebeu desde a janela desta semana, então uma API que estava fora
  na segunda manda quando volta, e ninguém recebe duas vezes.
- Quem se inscreve agora só recebe na próxima janela (sem e-mail surpresa).
- O PDF traz pontos da semana, aproveitamento, posição no ranking, melhor
  palpite e os palpites apurados.
- **Transporte**: com `SMTP_HOST`, `SMTP_USER` e `SMTP_PASS` preenchidos, o
  e-mail sai pelo SMTP (Gmail com senha de app). Faltando qualquer um, o
  e-mail inteiro, com o PDF anexado, vira um arquivo `.eml` em
  `MAIL_OUTBOX_DIR` (`backend/storage/outbox`), que abre em qualquer cliente
  de e-mail. Hoje o `.env` tem a senha de app mas `SMTP_USER` vazio, então o
  modo ativo é a caixa de saída.
- A suíte nunca manda e-mail: usa o `jsonTransport` do nodemailer.

**Nota técnica:** o pdfkit 0.21 depende do fontkit 3, que é só ESM. O Node 24
carrega por `require`, o Jest não. O serviço carrega o pdfkit com o
`createRequire` nativo do Node, e o mesmo código gera um PDF de verdade na API
e nos testes.

## Cache e índices (RNF02)

- `RedisTtlCache` implementa o mesmo contrato `TtlCache` da Sprint 1. Sem
  `REDIS_URL`, ou com o Redis fora do ar, cada operação vai para o cache em
  memória e a API continua respondendo. O Redis reconecta sozinho a cada 10 s.
- Cache de resposta nas rotas públicas e iguais para todo mundo: `/ranking`
  (30 s), `/matches` (30 s), `/stats/community` (60 s) e `/tips/today` (5 min).
  A chave é a URL com a query. Resposta servida do cache leva `X-Cache: HIT`.
- `GET /admin/runtime` mostra se o cache está em Redis ou em memória e quantas
  pessoas estão em cada sala do canal ao vivo.
- Índices novos: ordem do ranking (`points DESC, created_at ASC`, só contas
  ativas) e palpites por partida sem os cancelados (feed e espectador).

## Como ver no emulador

1. **Grupos**: Perfil → Grupos privados → criar "Firma". O código aparece em
   destaque com "Compartilhar convite". Entrar com outra conta (por exemplo
   `bia@statspalpite.app`) em Perfil → Grupos privados → "Entrar com código".
   O ranking do grupo mostra os dois com 0 pts até a próxima apuração.
2. **Áudio**: abrir uma partida futura → Fazer palpite → "Gravar áudio",
   falar alguns segundos, "Parar" → Confirmar. Entrar com uma conta que segue
   o henry (`marcos@`, `ana@`, `jp@`, `zagueiro@`) e abrir a aba Galera: o
   card mostra "Ouvir áudio · N s". O mesmo botão aparece na aba Galera do
   detalhe da partida. O emulador grava pelo microfone do computador.
3. **Ao vivo**: marcar uma partida como ao vivo no banco de desenvolvimento
   (`status='live'`, `minute`, placar) e abrir "Acompanhar ao vivo". A faixa
   mostra "Tempo real" em verde e "Quem marca o próximo gol?" com as três
   opções. Votar com duas contas em dois aparelhos (ou um aparelho e o
   `scripts/ws-load-test.js`) e ver a contagem mudar sem tocar em nada. Mudar
   o placar no banco: em até 15 s ele aparece sozinho. Restaurar a partida
   depois.
4. **Relatório**: Perfil → "Relatório semanal por e-mail" → ligar. "Ver o PDF
   desta semana" abre o seletor de compartilhamento com o PDF. Como admin,
   `POST /api/v1/admin/reports/weekly/send` gera o `.eml` em
   `backend/storage/outbox` (ou manda pelo Gmail quando `SMTP_USER` estiver
   preenchido).

A migration da frente é `20261201000400-sprint-3-complementares.js` e precisa
rodar no banco de desenvolvimento antes (`npx sequelize-cli db:migrate`).
