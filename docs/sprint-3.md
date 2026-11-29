# Sprint 3 — estado de entrega

Os 38 itens do backlog (B067 a B104). Cada área tem o seu documento em
`docs/sprint-3/`, com a tabela Item × Requisito × Onde × Verificação e as
simplificações declaradas. Este arquivo é o índice e o resumo da verificação.

| Área | Itens | Documento |
|---|---|---|
| Notificações e alertas (Motor 6) | B067–B075 | [notificacoes.md](sprint-3/notificacoes.md) |
| Offline, sincronização e gamificação (Motor 7) | B076–B086 | [offline-gamificacao.md](sprint-3/offline-gamificacao.md) |
| Clima real (RF15, pedido fora da planilha) | — | [clima.md](sprint-3/clima.md) |
| Administração, personalização e entrega (Motor 8) | B087–B098 | [admin-personalizacao.md](sprint-3/admin-personalizacao.md) |
| Complementares: grupos, áudio, ao vivo, PDF, Redis | B099–B103 | [complementares.md](sprint-3/complementares.md), [carga.md](sprint-3/carga.md) |
| Folga para correções e testes finais | B104 | este arquivo |

Também novos: [arquitetura do sistema](arquitetura-sistema.md), [guia de
setup](setup.md) e o [catálogo de endpoints](../backend/docs/endpoints.md),
gerado do router por `npm run docs:endpoints`.

## Verificação

- **Backend:** 456 testes passando, eslint sem avisos.
- **App:** 131 testes passando, `tsc` e eslint sem avisos.
- **Catálogo de endpoints:** 109 endpoints, conferido com `docs:endpoints --check`.
- **Emulador Android 13 com o development build** (APK próprio, com Firebase),
  API real e Football-Data:
  - push FCM de verdade: o aparelho registrou o token e a notificação de teste
    chegou pela bandeja do Android;
  - tutorial de onboarding, nos quatro passos;
  - tema escuro, claro e do aparelho, com troca repetida sem queda;
  - Conquistas (7 de 10 pelo histórico real), Modo prática, Offline e dados,
    Grupos privados, relatório semanal, preferências e Painel de administração
    com as quatro abas;
  - clima real numa partida dos próximos dias (Belo Horizonte, 20 °C, chuva
    moderada, vindo do Open-Meteo), e o fator Clima da análise de confiança
    com valor real (100, tempo bom) no lugar do neutro;
  - alerta do motor de notificações de ponta a ponta: favoritar a partida, aproximar o
    horário, rodar o motor, receber o push "Começa em 30 min." e abrir a partida
    ao tocar nele; "Começou!" ao marcar a partida como ao vivo;
  - Não perturbe de 1 hora: o alerta vai para a caixa e é suprimido no celular;
  - palpite ao vivo por WebSocket: "Tempo real", voto registrado e placar
    atualizado em 10 s sem tocar na tela;
  - fila offline: Wi-Fi desligado, palpite guardado, "1 ação aguardando envio"
    e envio automático ao religar a rede;
  - correção de resultado pelo admin: reapuração moveu exatamente 40 pontos
    (14 + 20 + 6), o perfil e o histórico de posições refletiram, desfazer
    restaurou tudo e repetir a mesma correção não mudou nada;
  - grupos privados: convite por código, segundo membro entra e aparece no ranking do grupo;
  - áudio: gravação de 6 s com o microfone do emulador, envio, e reprodução por
    outra conta na aba Galera;
  - Modo prática: 20 pts de treino sem alterar pontos nem criar palpite real;
  - exportação CSV (BOM, `;`, acentos) e PDF semanal válido (1 página);
  - filtro avançado (Premier League + Agendada) e ligas que acompanho
    (a Home passa a mostrar só a liga marcada);
  - moderação: 3 denúncias ocultam, a fila do admin mostra, aprovar devolve;
  - relatório semanal enviado de verdade pelo Gmail (aceito pelo servidor SMTP).

## Problemas encontrados na verificação final (B104)

| # | Achado | Correção |
|---|---|---|
| 1 | O `node_modules` do backend foi parar num commit como link simbólico e, no merge, apagou as dependências | removido do índice; `node_modules` passou a ser ignorado também como link |
| 2 | Trocar o tema derrubava o app (SIGSEGV em `MountingCoordinator::pullTransaction`): o recarregamento acontecia com uma atualização de tela ainda em montagem | espera de 600 ms antes de recarregar; três trocas seguidas sem queda |
| 3 | Painel admin com a lista empurrada para o pé da tela: o ScrollView horizontal das abas ocupava o espaço livre do cabeçalho | `flexGrow: 0` na fileira de abas |
| 4 | "Só favoritas" lia uma lista local que ninguém preenchia | passou a usar as favoritas sincronizadas com o servidor (RF38) |
| 5 | `expo-asset` duplicado por causa do `expo-audio`, o que impedia o build do APK | versão do SDK 56 fixada, uma única cópia |
| 6 | Envio do áudio falhava com "Sem conexão" mesmo com a API no ar: o fetch do SDK 56 recusa o formato antigo `{uri, name, type}` no FormData (`Unsupported FormDataPart implementation`), e o `.catch` escondia a causa | o arquivo vai como `File` do `expo-file-system`, que é um Blob |
| 7 | O servidor guardava e servia o áudio com o tipo que o cliente declarava (`audio/mpeg` para um arquivo MP4), o que faz o player recusar | o tipo agora vem da assinatura do arquivo, com teste |
| 8 | O áudio tocava em loop: ao chegar ao fim o player recarrega a faixa e o autoplay do primeiro toque disparava de novo | autoplay uma vez só; no fim o botão volta a "Ouvir áudio" |
| 9 | A auditoria registrava logins e cadastros como "anônimo" | o controller informa quem entrou; teste novo |

## Limitações declaradas

- **Redis:** não estava no ar nesta máquina. O cache cai para memória, e o
  fallback é coberto por teste. O teste de carga foi medido nesse modo.
- **E-mail do relatório semanal:** enviado pelo Gmail com senha de app
  (`SMTP_USER` e `SMTP_PASS` no `backend/.env`, que não vai para o git). O
  servidor aceitou a mensagem; a entrega na caixa de entrada depende do Gmail.
  Sem `SMTP_USER`, o relatório é gravado como `.eml` em `backend/storage/outbox`.
- **Clima:** a coordenada é a da cidade do clube, não a do estádio; clubes da
  mesma cidade caem no mesmo ponto. Cinco estádios ficaram sem cidade
  encontrada e não têm previsão.
- **Desafio do dia:** escolhe uma partida do dia UTC que ainda não começou.
  Depois do último jogo do dia (21:00 em Brasília, em geral) o card some até
  o dia seguinte.
- **Palpite ao vivo (RF51) e carga (RNF02) são Demonstrativos**, como a
  planilha prevê. Os 10.000 usuários simultâneos não foram demonstrados.
- **HTTPS:** o certificado local é autoassinado. Um certificado válido exige
  um domínio no deploy.
- **Áudio:** guardado em disco no backend. O provedor do Firebase Storage está
  pronto, mas o Storage exige o plano Blaze.
