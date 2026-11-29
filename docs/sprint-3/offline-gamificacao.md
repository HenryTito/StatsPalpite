# Sprint 3 — offline, sincronização e gamificação (Motor 7)

Itens B076 a B086. Migration `20261201000200-sprint-3-offline-gamificacao.js`.

## Offline e sincronização

| Item | Req. | Onde | Verificação |
|---|---|---|---|
| B076 | RF05 | `src/modules/offline/localDb.ts`, `matchCache.ts` (expo-sqlite) | Toda partida aberta é guardada com o detalhe completo, até 100 por usuário. Sem rede, `useMatchDetail` devolve a cópia, e o detalhe e o registro de palpite abrem. |
| B077 | RF21 | `POST /sync` (`syncService`), `syncEngine.ts`, `domain/sync.ts` | Last-write-wins pelo horário da MUDANÇA no aparelho, não da chegada. Empate fica com quem já guardou. Relógio adiantado é limitado a +5 min. Exclusão vira tombstone. Testes unitários dos dois lados e 6 de integração. |
| B078 | RF52 | `actionStore.ts`, `domain/queue.ts`, `OfflineContext.tsx`, `OfflineScreen` | Palpite sem rede (ou com o servidor fora do alcance) vai para a fila e é enviado quando a rede volta. Erro de rede ou 5xx: tenta de novo e para o lote no primeiro erro de rede. 4xx (regra de negócio): sai da fila e aparece em "Recusadas", com o motivo. Desiste depois de 8 tentativas. |
| B079 | RF32 | `ConnectionBanner.tsx` + `ScreenBannerContext` no `Screen` | NetInfo: faixa "Sem conexão" em toda tela, com a contagem de pendências; tocar leva à tela Offline. Na tela Offline, sincronizar, verificar e enviar a fila ficam desativados sem rede; no registro de palpite, o botão vira "Guardar para enviar depois". |
| B080 | RF68 | `CachedNotice.tsx`, `domain/sync.isStale` | Cópia local com mais de 48 h: aviso, e o registro de palpite bloqueia o envio. O aviso da API para partidas não encerradas continua como estava. |
| B084 | RF67 | `backupService.ts`, `domain/cipher.ts`, `domain/sha256.ts` | A cada 24 h (na abertura e na volta ao primeiro plano): histórico e fila cifrados em `documents/backups`, mantendo os 3 mais recentes. Chave de 32 bytes no SecureStore. HMAC verificado antes de restaurar. Testes: cifra/decifra, arquivo adulterado e chave errada recusados, agenda e poda. |
| B085 | RF73 | `GET /sync/checksum`, `syncEngine.verifyIntegrity` | SHA-256 sobre os itens vivos em JSON canônico. App e servidor batem no mesmo vetor fixo (`2f2fd1a8…`), testado nos dois lados. Divergência dispara a sincronização forçada, em que o servidor é a referência, e confere de novo. |

A tela **Offline e dados** (Perfil → Offline e dados, ou um toque na faixa)
substitui a maquete da Sprint 1. Ela mostra a conexão, a última sincronização,
a fila, as ações recusadas, as partidas guardadas (que abrem offline) e os
botões de sincronizar, verificar a integridade, fazer backup e restaurar.

## Gamificação

| Item | Req. | Onde | Verificação |
|---|---|---|---|
| B081 | — | `services/gamification/rulesEngine.js`, `rules.js` | Condição em JSON (`fact/op/value`, `all`, `any`, `not`) gera uma recompensa (`badge` ou `points`). Regra malformada é recusada na carga. Fato ausente nunca premia. O progresso parcial vem de `gte`. 7 testes unitários. A mesma máquina serve às conquistas e ao bônus do desafio. |
| B082 | RF19 | `achievementService`, `GET /achievements/me`, `ConquistasScreen` | 10 conquistas: estreia, 10 palpites, primeiro acerto, placar exato, 3 seguidos, 100 pontos, pódio, desafiante, social e treino. Avaliadas na apuração e na abertura da tela. Conquista não se perde. A chave única `(usuário, regra, período)` impede duplicatas. |
| B083 | RF61 | `challengeService`, `GET /challenges/today`, `DesafioDoDia` na Home | Uma partida por dia UTC, sorteada pela data entre as que ainda não começaram. Acertar paga +10 pts, além do palpite, dentro da transação da apuração. O bônus entra antes do cálculo de posições, então o histórico já o inclui. A apuração repetida não paga de novo (teste). |
| B086 | RF79 | `practiceService`, `/practice/*`, `PraticaScreen` | Partidas encerradas sem o placar, em ordem que muda por usuário e dia. Apuração na hora com a regra do RF09 e aposta fixa de 10 pts de treino. Tabela própria: não mexe em pontos, ranking, orçamento nem histórico (teste). |

## Endpoints novos

| Método | Rota | Auth | Uso |
|---|---|---|---|
| GET | `/achievements/me` | sim | catálogo, desbloqueadas e progresso |
| GET | `/challenges/today` | opcional | desafio do dia e o palpite do usuário nele |
| GET | `/practice/matches?limit=` | sim | partidas para praticar, sem placar |
| POST | `/practice/predictions` | sim | `{matchId, choice, predictedScore?}` → resultado na hora |
| GET | `/practice/me` | sim | placar da prática |
| POST | `/sync` | sim | `{since, items[]}` → `{serverTime, applied, conflicts, changes}` |
| GET | `/sync/checksum?namespace=` | sim | checksum do namespace |

## Simplificações (nível Mínimo)

- **RF67, cifra:** o Expo Go não tem AES nativo. A cifra é SHA-256 em modo
  contador com HMAC-SHA-256 (encrypt-then-MAC), e as chaves de cifra e de MAC
  derivam da chave-mestra. É uma construção padrão, mas não é AES-GCM; num
  build com módulo nativo, a troca fica em `domain/cipher.ts`. A restauração
  devolve o histórico, mas não a fila, para não reenviar palpites em dobro.
- **RF73:** a integridade cobre o histórico de partidas, que é o que
  sincroniza. O checksum é por namespace, não por item.
- **RF21:** o que sincroniza entre aparelhos é o histórico de partidas
  consultadas: título, liga e horário. O detalhe completo fica só no aparelho
  em que foi aberto, e nos outros aparece como "vista em outro aparelho".
- **RF79:** aposta fixa e sem placar de prática no ranking. Cada partida pode
  ser praticada uma vez.
- **RF61:** o dia é o dia UTC, o mesmo do orçamento (RF47). O desafio é
  criado na primeira consulta do dia; se ela vier depois do último jogo, o
  dia fica sem desafio.

## Como verificar no emulador

1. **Banco:** `npx sequelize-cli db:migrate` no backend e reiniciar a API.
2. **Conquistas:** Perfil → Conquistas. O henry, que já tem palpites, abre
   com várias desbloqueadas (estreia, 10 palpites, primeiro acerto, centurião, pódio).
3. **Desafio do dia:** card com borda laranja no topo da Home, se houver jogo
   ainda não iniciado no dia UTC. Tocar abre a partida; depois de palpitar, o
   card mostra "Desafio aceito".
4. **Modo prática:** Perfil → Modo prática. Escolher um vencedor e
   "Ver resultado" mostram o acerto e o placar final. O placar de treino
   sobe, mas os pontos do Perfil e do ranking não mudam.
5. **Offline:**
   - Abra uma partida e depois desligue a rede
     (`adb shell svc wifi disable && adb shell svc data disable`, ou o
     modo avião).
   - A faixa "Sem conexão" aparece. Reabra a partida: ela carrega com o aviso
     "Mostrando a versão salva…".
   - Em "Fazer palpite", o botão vira "Guardar para enviar depois" e o
     palpite cai na tela Offline.
   - Religue a rede: a faixa mostra "Enviando…" e o palpite aparece em Meus
     palpites.
6. **Integridade e backup:** na tela Offline, use "Verificar integridade"
   (resultado esperado: "Tudo certo") e "Fazer backup agora" (o arquivo
   aparece na contagem). "Restaurar o mais recente" devolve a partida que
   tiver sido removida do histórico.
7. **Clima:** veja docs/sprint-3/clima.md. Depois de uma sincronização com o
   Football-Data, o detalhe de um jogo nos próximos 16 dias mostra o cartão
   de clima.
