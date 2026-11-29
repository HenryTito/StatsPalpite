# Sprint 3 — Motor 6: notificações e alertas

Itens B067 a B075. O motor roda no backend a cada minuto
(`NOTIFY_INTERVAL_MINUTES`). Ele compara o estado de cada partida com o da
passada anterior e entrega os alertas por push (FCM) e na caixa de notificações
do app.

## Itens

| Item | Req. | Onde | Verificação |
|---|---|---|---|
| B067 | — | `services/notificationRules.js` (regras puras), `notificationEngine.js` (passada), `notificationService.js` (entrega), `providers/push/` (FCM e registrador), `device_tokens`, `notifications` | 22 testes de regra e 18 de integração. O FCM real autenticou e recusou um token falso como inválido |
| B068 | RF07 | `kickoffRule`: a favorita virou ao vivo ou começou há menos de 15 min | unidade: avisa só quem favoritou, ignora partida antiga |
| B069 | RF20 | `reminderRule` (1 h antes) e `scoreRule` (placar mudou) | integração: lembrete por push uma vez só; gol de 1 x 0 avisa quem palpitou, no canal `gol` |
| B070 | RF29 | `scheduleRule`: horário mudou ou partida adiada/cancelada com palpite pendente | unidade: classifica em `moved`, `invalid` (antecipada para antes do palpite), `postponed` e `cancelled`; integração com a remarcação |
| B071 | RF57 | `probabilityRule` com linha de base em `match_watch_states` | unidade: 11 pontos dispara, 10 não ("acima de 10%"). A base só anda quando o aviso sai, então uma deriva lenta também acaba avisando |
| B072 | RF69 | `watched_teams`, `teamMatchRule` (24 h antes), tela de preferências | integração: observar, desobservar e aviso do jogo |
| B073 | RF82 | `notification_preferences.dnd_until`, `POST /notifications/dnd` (1h, 1d, 1w, off) | durante o não perturbe o alerta entra na caixa como `suppressed`, sem push |
| B074 | RF38 | `favorite_matches` com remoção lógica, `GET /favorites/matches?since=`, `favoritesStore.ts` | integração: o segundo aparelho recebe só o delta, inclusive remoções; unidade da mescla no app |
| B075 | RF78 | um canal Android por tipo (`channels.ts`) com som próprio (`assets/sounds/*.wav`), som ligável por tipo | o backend escolhe o canal pelo tipo e usa o canal silencioso com o som desligado (teste) |

## Endpoints

Todos exigem sessão.

| Método | Rota | Uso |
|---|---|---|
| POST / DELETE | `/devices` | registrar ou remover o token FCM do aparelho |
| GET | `/notifications?unread=&before=` | caixa e contagem de não lidas |
| POST | `/notifications/:id/read`, `/notifications/read-all` | marcar como lida |
| POST | `/notifications/test` | notificação de teste para si mesmo |
| GET / PATCH | `/notifications/preferences` | tipos e sons ligados |
| POST | `/notifications/dnd` | não perturbe: `{ "duration": "1h" \| "1d" \| "1w" \| "off" }` |
| GET / POST / DELETE | `/favorites/matches[/:matchId]` | favoritos; `?since=` devolve o que mudou |
| GET / POST / DELETE | `/watchlist/teams[/:teamId]` | times observados |
| POST | `/admin/notifications/run` | (admin) roda o motor na hora, para demonstração |

## Como o motor decide

1. **Público.** Só entram partidas com alguém interessado: quem favoritou, quem
   tem palpite pendente ou quem observa um dos times. A janela vai de 6 h atrás,
   para pegar o placar final, até 8 dias à frente.
2. **Estado anterior.** `match_watch_states` guarda horário, situação, placar e
   linha de base da probabilidade. A primeira passada só grava. As regras que
   dependem de mudança (placar, horário, probabilidade) agem a partir da
   segunda.
3. **Regras.** Funções puras devolvem alertas com uma `dedupeKey`, como
   `score:<partida>:1-0`.
4. **Entrega.** Para cada pessoa:
   - tipo desligado: nada;
   - não perturbe ativo: o alerta vai só para a caixa;
   - caso contrário: push.

   A linha entra no banco **antes** do push. O índice único
   `(user_id, dedupe_key)` recusa a repetição, então rodar o motor duas vezes,
   ou duas instâncias ao mesmo tempo, nunca notifica duas vezes.
5. **Tokens inválidos.** O token que o FCM devolve como não registrado é apagado.

## Push no app

- **Expo Go:** o Android não recebe push remoto desde o SDK 53, e o
  `expo-notifications` nem é carregado. Os alertas aparecem na caixa (Perfil →
  Notificações, com contador de não lidas), e a tela de preferências explica
  isso.
- **Development build:** é o APK do próprio StatsPalpite, com
  `google-services.json` e os sons. O app registra o token nativo do FCM
  (`getDevicePushTokenAsync`) em `POST /devices`, cria os canais de som e, ao
  tocar numa notificação, abre a partida.

  Para gerar:

  ```bash
  npx expo prebuild -p android
  cd android && JAVA_HOME=~/.jdks/jdk-17.0.20.1+1 ./gradlew assembleDebug
  # APK: android/app/build/outputs/apk/debug/app-debug.apk
  ```

  O development build carrega o JavaScript do Metro, como o Expo Go:
  `adb reverse tcp:8081 tcp:8081` e abrir o app.

  **Bloqueio conhecido.** O `expo-audio` declara `expo-asset` como peer
  dependency `*`. Como o `expo-asset` não é dependência direta do app, o npm
  instalou a versão mais recente (58.0.21) aninhada em
  `node_modules/expo-audio/`. O autolinking do SDK 56 recusa essa versão
  (`Field 'version' is required ... publication`) e o
  `gradlew assembleDebug` para em `settings.gradle`. A correção é declarar a
  versão do SDK como dependência direta e reinstalar:

  ```bash
  npx expo install expo-asset   # fixa ~56.0.x na raiz
  npm dedupe
  ```

## Simplificações e limitações

- **B067, tokens Expo:** a tabela aceita `provider: 'expo'`, mas o envio usa só
  o FCM, que é o token nativo do development build. O serviço de push da Expo
  não é usado.
- **Logout:** a troca de conta no mesmo aparelho passa o token para quem
  entrou. Sair sem entrar com outra conta deixa o token no usuário anterior até
  ele expirar ou o FCM recusá-lo, porque o DELETE de `/devices` precisaria da
  sessão que acabou de ser encerrada.
- **RF78 (Mínimo):** são 4 sons gerados por síntese (apito, gol, lembrete e
  alerta), mais um canal silencioso. No Android 8+ o som pertence ao canal e
  não pode mudar depois de criado: trocar um som exige um id de canal novo. No
  Expo Go não há som de push.
- **RF57:** a probabilidade é a mesma do detalhe da partida (forma e confronto
  direto). Ela muda quando a sincronização traz resultados novos dos dois
  times, ou seja, entre rodadas, e não durante o jogo.
- **RF07:** depende do status `live` vindo da fonte, ou do horário marcado.
  Com o Football-Data gratuito, o status ao vivo chega com o atraso da
  sincronização (30 min), e a janela de 15 min após o horário cobre esse
  atraso.
- **Frequência:** com `NOTIFY_INTERVAL_MINUTES=1`, um alerta pode chegar até
  1 minuto depois do evento, mais o atraso da fonte de dados.
