# Sprint 3 — Motor 8: administração, governança e personalização

Itens B087 a B098 do backlog. Profundidade como na planilha: **Completo** tem
regra de negócio com teste; **Mínimo** funciona de ponta a ponta, com as
simplificações escritas abaixo.

| Item | Req. | Nível | Onde | Verificação |
|---|---|---|---|---|
| B087 | — | Completo | `services/crudService.js`, `services/adminResources.js`, `routes/admin.js`; app `AdminRecursoScreen`, `AdminRegistroScreen`, `modules/admin/formulario.ts` | campos, tipos, tamanho, obrigatório e enum lidos do model; `requireRole('admin')` em todas as rotas (testes de integração e unitários, front e back) |
| B088 | RF14 | Completo | `services/resultCorrectionService.js`, `POST /admin/matches/:id/result`; app `PainelAdminScreen` (Resultados) e `AdminCorrecaoScreen` | reapura e move só a diferença; repetir não credita; voltar ao placar original restaura; primeira apuração passa pela apuração normal; partida futura recusada |
| B089 | RF25 | Completo | `middlewares/auditLog.js` (Sprint 1) estendido a curtir, reagir, deixar de seguir, painel, preferências, exportação e denúncia; `GET /admin/audit`; aba Auditoria | filtro por prefixo de ação e por usuário; usuário comum recebe 403 |
| B090 | RF16 | Completo | `GET /matches` com `from`, `to`, `statuses`, `leagueIds`, `ids`, `order`; `modules/partidas/domain/filtroPartidas.ts`, `FilterContext`, `FiltrosScreen` | várias situações, intervalo de dias, só favoritas, ordem; persistido no aparelho (sem as datas) |
| B091 | RF26 | Completo | `core/theme/colors.ts` (paletas), `core/theme/preference.ts`, `app/Bootstrap.tsx`, Perfil | contraste AA dos pares do tema claro em teste; Escuro, Claro ou Do aparelho |
| B092 | RF58 | Completo | `users.followed_league_ids`, `PATCH /users/me/preferences`, `LigasAcompanhadasScreen`, Home | liga inexistente recusada; lista vazia volta a "todas"; vale em qualquer aparelho |
| B093 | RF33 | Completo | `OnboardingScreen`, `modules/onboarding/onboarding.ts` | abre na primeira entrada; dois passos interativos (escolher lado, mexer na aposta e ver o retorno); "Rever o tutorial" no Perfil |
| B094 | RF17 | Completo | `GET /predictions/me/export.csv` (`services/exportService.js`), `modules/export/exportPredictions.ts` | BOM UTF-8, `;`, RFC 4180 e proteção contra fórmula (injeção de CSV) em teste |
| B095 | RNF07 | Completo | `app.js` (helmet, HSTS só em HTTPS, `FORCE_HTTPS`), `server.js` (HTTPS por env), `scripts/generate-cert.sh` | HSTS ausente em HTTP e presente em HTTPS; redirecionamento 308 com `/health` liberado (teste sobe um servidor HTTPS real) |
| B096 | RNF10 | Completo | `docs/arquitetura-sistema.md` (mermaid), `backend/docs/endpoints.md` gerado por `npm run docs:endpoints`, `docs/setup.md` | o catálogo é lido do router; `--check` falha se estiver desatualizado |
| B097 | RF64 | Mínimo | `modules/telemetry/screenTime*.ts`, `POST /telemetry/screen-time`, `screen_time_reports`, aba Uso | anônimo por esquema (tabela sem coluna de usuário, verificado em teste); acumulador testado com relógio falso |
| B098 | RF85 | Mínimo | `content_flags`, `predictions.moderation_status`, `services/moderationService.js`, `DenunciarPalpite`, aba Moderação | 3 denúncias ocultam; uma por pessoa; aprovar devolve e imuniza; remover tira de vez; o dono vê o próprio texto com aviso |

## Decisões que valem registro

**Apagar não leva dados em cascata.** O teste do CRUD mostrou que apagar um
time apagava as partidas dele e, com elas, todos os palpites e pontos dos
usuários (`ON DELETE CASCADE` desde a Sprint 1). Com o painel, esse DELETE
fica a um toque. A migration `20261201000300` troca as chaves de
`matches → leagues/teams` e `predictions → matches` para `RESTRICT`; o painel
responde 409 explicando. Partida com palpites se cancela, não se apaga.

**Correção de resultado move só a diferença.** Cada palpite apurado é
reavaliado contra o placar novo, e o usuário recebe `novo − antigo`
(positivo ou negativo). Repetir a mesma correção não grava nada nem mexe em
ponto. As mudanças de posição entram no histórico do RF84, como numa
apuração. Os pendentes (partida que o admin encerra pela primeira vez, com a
fonte fora do ar) seguem pela apuração normal, já idempotente.

**O gatilho da Sprint 1 bloqueava a moderação.** O gatilho que impede manter
um palpite pendente depois do apito recusava qualquer UPDATE — inclusive
mudar só o estado da moderação. A nova versão deixa passar o UPDATE que não
toca escolha, aposta, placar, partida, situação nem justificativa. Mudar a
aposta depois do apito continua proibido no banco (testado).

**Tema sem reescrever as telas.** Os estilos são criados com
`StyleSheet.create` no carregamento de cada módulo. O `Bootstrap` lê a
preferência antes de carregar o App, e `colors` é o mesmo objeto, com a
paleta trocada no lugar. Trocar o tema salva a escolha e recarrega o JS com
`reloadAppAsync` (funciona no Expo Go e em build de produção).

**O catálogo de endpoints é gerado.** `validate()` e `requireRole()` se
marcam com metadados que `scripts/generate-endpoints.js` lê. Depois de juntar
as frentes da Sprint 3, basta `npm run docs:endpoints`.

## Simplificações (nível Mínimo)

- **Tempo por tela (RF64):** o app envia a cada 5 minutos e ao ir para o
  fundo; sem rede, o acumulado espera a próxima rodada só em memória (fechar
  o app perde esse resto). Visita acima de 30 minutos conta como 30. O dia é
  o dia UTC. Não há amostragem nem consentimento separado: o dado não
  identifica ninguém.
- **Moderação (RF85):** só a justificativa do palpite é moderável (o app não
  tem outro texto livre público). Limite fixo de 3 denúncias. Não há
  notificação ao autor nem recurso da decisão.

## HTTPS e certificado válido (RNF07)

- Desenvolvimento: `cd backend && npm run cert:dev` gera um certificado
  autoassinado (localhost, 127.0.0.1, 10.0.2.2) em `backend/secrets/`. Com
  `HTTPS_KEY_FILE`/`HTTPS_CERT_FILE` no `.env`, a API também escuta na 3443.
- Produção: o certificado **válido** exige um domínio público e uma
  autoridade certificadora. O caminho previsto é o TLS automático do provedor
  (Railway/Render) ou Let's Encrypt atrás de um nginx, com
  `TRUST_PROXY_HOPS=1` e `FORCE_HTTPS=true`. O HSTS sai em toda resposta
  segura, inclusive atrás do proxy, porque o Express passa a reconhecer
  `X-Forwarded-Proto`.
- Cabeçalhos do helmet em todas as respostas: `X-Content-Type-Options`,
  `X-Frame-Options`, `Content-Security-Policy`, `Referrer-Policy`, sem
  `X-Powered-By`.

## Ponto de integração com a frente de notificações

O filtro "Só as favoritas" lê os ids de `modules/partidas/favoriteIds.ts`
(chave local `statspalpite.favoriteMatches`). Quando o RF38 (favoritas
sincronizadas) estiver pronto, basta trocar o corpo de `loadFavoriteMatchIds`.
O backend já filtra por `ids`.

## Como verificar no emulador

Entre com `henry@statspalpite.app` / `Palpite123` (admin).

1. **Tutorial:** na primeira entrada ele abre sozinho. Toque num dos três
   lados, avance, mexa na aposta (+/−) e veja "Se acertar o vencedor".
   Perfil → Rever o tutorial abre de novo.
2. **Tema:** Perfil → Tema → Claro. O app recarrega claro; volte para Escuro.
3. **Ligas:** Perfil → Ligas que acompanho → marque uma → Salvar. A Home só
   mostra partidas dela; "Acompanhar todas" desfaz.
4. **Filtros:** Home → Filtros → marque "Encerrada" e "Ao vivo", ordem "Mais
   tarde primeiro", um intervalo de dias → Aplicar. Feche e abra o app: o
   filtro continua (sem as datas).
5. **CSV:** Perfil → Exportar palpites (CSV) → o seletor do Android abre com
   `palpites-statspalpite-AAAA-MM-DD.csv`.
6. **Painel:** Perfil → Painel de administração.
   - Cadastros → Ligas → + → crie e apague uma liga; tente apagar um time com
     partidas (aparece o aviso de 409).
   - Resultados → uma partida encerrada → mude o placar, escreva o motivo,
     toque duas vezes → o resumo mostra palpites reapurados e pontos movidos;
     o histórico lista a correção. Repita igual: "nada foi recalculado".
   - Auditoria → filtro Admin → a correção aparece.
   - Uso → depois de navegar alguns minutos, as telas aparecem com tempo.
7. **Moderação:** entre com três contas (ana@, bia@, jp@) e, na aba Galera,
   toque em "Denunciar" num palpite com comentário do henry. Na terceira, o
   comentário some do feed; em Meus palpites o henry vê o aviso. No painel →
   Moderação, Aprovar devolve o texto.
