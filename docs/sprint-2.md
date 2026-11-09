# Sprint 2 — estado de entrega

Os 34 itens do backlog (B033 a B066), com onde cada um foi implementado e
como foi verificado. Além deles, dois pedidos fora da planilha: a identidade
visual no estilo Cartola e a escalação dos times no campo.

## Motor 3 — Palpites e pontuação

| Item | Req. | Onde | Verificação |
|---|---|---|---|
| B033 | RF08 | `predictionService.create`, `RegistrarPalpiteScreen` | placar opcional coerente com o vencedor, também por `CHECK` no banco |
| B034 | RF09 | `settlementService`, `jobs/scheduler.js` | 2x vencedor, 5x placar exato, idempotência testada |
| B035 | RF11 | `GET /predictions/me`, `MeusPalpitesScreen` | placar final, palpite e pontos no card |
| B036 | RF41 | `cancel` + painel de confirmação | segundo toque num botão diferente; o painel se desfaz em 6 s |
| B037 | RF30 | justificativa de até 500 caracteres | visível no feed e no espectador |
| B038 | RF35 | `POST /predictions/batch`, `PalpiteMultiploScreen` | tudo ou nada; **verificado no emulador** com 2 partidas |
| B039 | RF47 | `getBudget` + trava `FOR UPDATE` | dois envios paralelos não furam o teto de 30 |

## Motor 4 — Agregação estatística

| Item | Req. | Onde | Verificação |
|---|---|---|---|
| B040 | — | `services/aggregationEngine.js` + migration de índices | dimensões e métricas em lista fechada, filtros como replacements |
| B041 | RF10 | `RankingScreen` (FlatList paginada) + apuração | ranking muda a cada partida apurada |
| B042 | RF12 | `GET /stats/me/performance` | 7 dias, dias vazios em zero |
| B043 | RF39 | `GET /stats/me/accuracy` | por liga e pelas três escolhas |
| B044 | RF59 | `analysisService.formIndex` | 0 a 100, neutro em 50 sem jogos |
| B045 | RF45 | `analysisService.trend` | direção pela inclinação, não pelo último jogo |
| B046 | RF60 | `statsService.goalsByInterval` | só conta jogo cujos eventos explicam o placar |
| B047 | RF63 | `GET /stats/leagues/compare` | home + draw + away fecha em 100 |
| B048 | RF24 | `communityService` no detalhe | barra empilhada na aba Análise |
| B049 | RF66 | `GET /stats/community` | aba Comunidade |
| B050 | RF80 | `pointsToClimb` e `pointsToLeader` | "Você é o líder" no topo |

## Motor 5b — Componentes visuais

| Item | Req. | Onde | Verificação |
|---|---|---|---|
| B051 | — | `core/ui/Timeline.tsx` | usado em B052, B053 e B054 |
| B052 | RF44 | `CompararTimesScreen` | histórico do confronto em linha do tempo |
| B053 | RF81 | `eventService.summarizeEvents`, aba Lances | gols, cartões, primeiro gol e gol da vitória |
| B054 | RF22 | `PartidaAoVivoScreen` + `pollAfterSeconds` | 15/30/60/300 s, para no apito final, pausa em segundo plano |

## Complementares — algoritmos e social

| Item | Req. | Onde | Verificação |
|---|---|---|---|
| B055 | RF18 | `analysisService.confidence` | 5 fatores, pesos somam 1 (teste) |
| B056 | RF28 | `analysisService.simulate` | 1.000 iterações, semente por partida |
| B057 | RF70 | `surpriseIndex` | zebra ≥ 70, surpresa ≥ 50 |
| B058 | RF74 | `getSegmentForecast` | suavização com peso de 5 palpites |
| B059 | RF83 | `analysisService.costBenefit` | retorno esperado por ponto do orçamento |
| B060 | RF84 | `ranking_changes`, `HistoricoRankingScreen` | registra também quem foi ultrapassado |
| B061 | RF55 | coluna `snapshot` JSONB, `ReplayPalpiteScreen` | "quando você palpitou × agora", **verificado no emulador** |
| B062 | RF13 | `follows`, `GET /feed` | feed por consulta, sem fan-out |
| B063 | RF46 | `prediction_likes`, destaque da rodada | não curte o próprio palpite |
| B064 | RF65 | `prediction_reactions` | 5 emojis, `CHECK` no banco, toque de novo desfaz |
| B065 | RF72 | `GET /matches/:id/following-predictions` | aba Galera do detalhe |
| B066 | RF42 | `tipService` com brain.js | treino só com o que cada jogo enxergava antes do apito |

## Fora da planilha

**Identidade visual (Cartola).** Laranja como acento, superfícies grafite,
verde para acerto, cabeçalho laranja nas telas raiz e aba ativa marcada como
na barra do Cartola. São três tons de laranja por contraste, como registra o
ADR-003: `#FF6B00` com texto branco dá só 2,9:1.

**Escalação.** Aba Escalação no detalhe da partida: gramado listrado,
jogadores em círculos brancos com o escudo do time, papel (GOL, ZAG, LAT,
MEI, ATA), técnico no canto e 7 formações. A escalação é **provável**: o
plano gratuito do Football-Data não publica a oficial. Por isso ela é
montada a partir do elenco real, sem lesionados e suspensos, e a tela diz
isso.

## Verificação no Android

Emulador Android 13 (Pixel 3a, 1080×2220), Expo Go 56, API real com
Football-Data. Percorridos: login, Home com dica do dia, detalhe com
Escalação (4-3-3 e 3-5-2, os dois times), Análise, registro de palpite com
placar tocado na simulação, Meus palpites com cancelamento em duas etapas,
replay, ranking, feed com curtida e reação, estatísticas (Minhas e Ligas),
histórico de posições e palpite múltiplo.

## Problemas encontrados e corrigidos

1. **Catálogo de fallback misturado com o real.** Um timeout de 8 s no
   Football-Data fez o fallback do RNF11 gravar o catálogo local inteiro ao
   lado do real. Agora o lote de fallback só entra num banco vazio ou da
   mesma fonte (`SYNC_SOURCE_MISMATCH`). O banco de desenvolvimento foi limpo.
2. **0 x 0 sem eventos tratado como jogo explicado.** Zero gols batem com zero
   eventos, e os gols por intervalo mostravam barras zeradas em vez do aviso
   de que a fonte não publica minutos. Visto no emulador.
3. **Seed com escolhas enviesadas, em duas etapas.** Primeiro, todo palpite
   saía como mandante. A primeira correção ainda deixava cada usuário sempre
   com a mesma opção: com o filtro `(u + m) % 3 == 0`, qualquer combinação
   linear dos índices é constante por usuário. A divisão inteira resolveu.
4. **Orçamento aparecia estourado (150 de 30).** O seed criava os palpites
   com a data de agora. Agora eles ficam datados no passado.
5. **Dica do dia vazia na Data FIFA.** A janela fixa de 48 h não achava jogo.
   Agora as 48 h começam no próximo jogo marcado.
6. **"Fazer palpite" em partida já palpitada.** O botão vira "Você já
   palpitou · ver meus palpites".
7. **Replay sem tendência e desfalques atuais.** As duas colunas agora usam a
   mesma montagem.
8. **Plurais.** "1 palpites" e "1 jogos" passaram a usar a pluralização do
   i18n.

## Teste de ponta a ponta (regressão da Sprint 1)

Percorrido no emulador, tela por tela, lendo a árvore de elementos com o
uiautomator para achar o que não era clicável ou estava coberto. Telas da
Sprint 1 conferidas: login, cadastro, esqueci a senha, Home, busca, filtros,
resumo do dia, boletim da rodada, detalhe, comparar times, compartilhar,
partida ao vivo, perfil, idioma e sair. Telas da Sprint 2 conferidas: todas.

A partida ao vivo foi testada marcando por alguns minutos um jogo futuro como
ao vivo no banco de desenvolvimento. O polling passou de 30 s para 15 s no
minuto 80, os lances e o placar apareceram sem nenhum toque, e a atualização
parou quando o jogo encerrou. A partida foi restaurada em seguida.

| # | Achado | Origem | Correção |
|---|---|---|---|
| 1 | Botão flutuante do Expo Go cobria busca, notificações e compartilhar | ambiente (Expo Go) | desligado no menu do Expo Go; não existe no app final |
| 2 | Data de nascimento vinha preenchida com 2001-04-12: quem não mexesse era cadastrado como adulto, contornando o RF31 | **Sprint 1** | campo vazio, seletor nativo e obrigatório |
| 3 | "Hoje" usava o dia UTC: depois das 21h em Brasília mostrava os jogos de amanhã, na Home e no resumo do dia | **Sprint 1** | `tzOffset` em `/matches` e `/digest/daily` |
| 4 | Tocar num time na busca abria a comparação com um lado só ("Selecione dois times") | **Sprint 1** | time e liga viram filtro da Home |
| 5 | "Esqueci a senha" com e-mail vazio mostrava "nome@email.com" como aviso, e a confirmação saía em vermelho | **Sprint 1** | mensagem própria e confirmação em verde |
| 6 | Textos fixos em português no app em inglês: erro e vazio padrão, "Voltar", "posições em N dias", umidade, árbitro, boletim | **Sprint 1** e 2 | movidos para o i18n |
| 7 | Mapa de estádios inalcançável com a fonte real, que não informa estádios | **Sprint 1** | atalho no Perfil e aviso de fonte |
| 8 | Aviso de dados velhos (RF68) em partidas encerradas | **Sprint 1** | só vale para partida não encerrada; o RF68 ganhou teste |
| 9 | Dia sem jogos escondia a Home inteira (dica, palpite múltiplo, atualizar) | Sprint 2 | aviso dentro da lista e próximos jogos |
| 10 | Dica do dia oscilava entre 58% e 96% a cada reinício | Sprint 2 | treino do brain.js com semente |
| 11 | "Replay" não dizia o que era | Sprint 2 | "Rever análise" / "Antes × depois do palpite" |
| 12 | Nome da partida em Meus palpites parecia clicável e não era | Sprint 2 | abre o detalhe |
| 13 | Percentual com ponto numa linha e vírgula na outra | Sprint 2 | formatação do idioma |
| 14 | **Toques indo para a tela de baixo**: o detalhe aparecia, mas os cliques caíam na Home (aba Escalação "não clicava", partida errada abrindo) | **Sprint 1** (React Navigation 6 com react-native-screens 4 na Nova Arquitetura) | React Navigation 7, verificado com roteiro repetido 8 vezes |
| 15 | Jogador nos resultados da busca não fazia nada ao toque | **Sprint 1** | abre a aba Jogadores com time e números |
| 16 | Linhas do ranking pareciam clicáveis e não eram | Sprint 2 | abrem o perfil público |
| 17 | Busca de pessoas não abria com o teclado | Sprint 2 | foco automático |
| 18 | Em Meus palpites, só o nome da partida respondia: o resto do card (placar final, seu palpite) não fazia nada, e nos apurados sem replay era o único ponto tocável | Sprint 2 | o card inteiro abre o detalhe; rever e cancelar continuam com o próprio toque, e o card não navega com a confirmação de cancelamento aberta |
| 19 | Histórico de posições vazio para todos: o seed grava os palpites já apurados e só a apuração registra mudanças de posição | Sprint 2 | o seed refaz as apurações em ordem com a regra do `settlementService`; a pontuação final bate com a de cada usuário |

Depois da troca de versão, um rastreador automático passou por 20 telas:
tocou em cada elemento clicável e comparou a árvore de acessibilidade e os
pixels da tela antes e depois. Os únicos toques sem efeito foram em opções
que já estavam selecionadas, o que é esperado.

Escudos dos times (Football-Data) passaram a aparecer nos cards da Home e no
cabeçalho do detalhe da partida, além da escalação e da dica do dia.

Ficam como estavam, por serem maquetes de itens da Sprint 3: a tela offline
(RF52) e o painel admin (RF14), ambos com dados de exemplo e sem entrada no
app.

## Limitações declaradas

- **Eventos de partida dependem da fonte.** O Football-Data gratuito não
  publica gols, cartões nem escalação. Com a fonte real, a linha do tempo,
  o resumo e os gols por intervalo mostram o aviso de fonte. Com a fonte
  local ou a API-Football, aparecem preenchidos. Os testes usam a fonte local.
- **Dia do orçamento em UTC.** O orçamento renova à meia-noite UTC (21:00 em
  Brasília), o mesmo recorte de dia usado em toda a API.
- **Dica do dia é nível Demonstrativo**, como a planilha prevê: rede pequena,
  conjunto reduzido e sem validação cruzada. A resposta declara isso no
  campo `model`.
- **Jobs em timer simples.** Funciona com uma instância só. Com mais de uma,
  vira um worker separado. A apuração é idempotente, então uma execução
  sobreposta não credita nada duas vezes.
