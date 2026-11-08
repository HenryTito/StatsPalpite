# Regras de negócio e onde elas são garantidas

Validar na API é a primeira linha de defesa, não a única. Um script de
manutenção, um seed ou um bug numa sprint futura escrevem direto na tabela e
passam por cima dela. Por isso as invariantes que não podem ser violadas
estão **no banco**, e a suíte `tests/integration/businessRules.test.js` as
exercita escrevendo pelo caminho mais bruto possível — o model, sem passar
por serviço nenhum.

## Palpites

| Regra | Requisito | Onde é garantida |
|---|---|---|
| Um palpite por usuário por partida | implícito no RF08 | índice único `predictions_user_match_unique` |
| Aposta de 1 a 10 pontos | RF08 | `CHECK predictions_stake_range` |
| Sem palpite depois do apito inicial | RF41 | gatilho `predictions_kickoff_guard` |
| Sem palpite em partida ao vivo ou encerrada | RF41 | mesmo gatilho, pela situação da partida |
| Palpite perdido não credita pontos | RF09 | `CHECK predictions_status_consistency` |
| Palpite ganho credita acima de zero | RF09 | mesmo CHECK |
| Palpite pendente não tem pontos nem data de apuração | RF09 | mesmo CHECK |
| Placar palpitado não é negativo | — | `CHECK predictions_predicted_goals_non_negative` |
| Placar palpitado concorda com o vencedor | RF09 | `CHECK predictions_score_matches_choice` |
| Placar palpitado vem em par | RF09 | `CHECK predictions_score_pair` |
| Orçamento diário de 30 pontos | RF47 | serviço, com a linha do usuário travada (`FOR UPDATE`) |
| Palpite múltiplo com até 10 partidas, tudo ou nada | RF35 | serviço, numa transação |
| Reação só com os 5 emojis permitidos | RF65 | `CHECK prediction_reactions_allowed` |
| Ninguém segue a si mesmo | RF13 | `CHECK follows_not_self` |

**Por que o gatilho confere duas coisas.** O horário de início sozinho não
basta: uma partida marcada como ao vivo pela fonte, com horário ainda no
futuro por desencontro de relógio, passaria por uma checagem apenas de
tempo. O gatilho recusa o palpite pendente se a partida já começou **ou** se
a situação dela não é `scheduled` nem `postponed`.

**Condição de corrida.** Duas requisições simultâneas do mesmo usuário na
mesma partida: o índice único resolve no banco, uma vence e a outra recebe
409. Há um teste que dispara as duas em paralelo e confere que sobrou uma.

## Pontuação e ranking

| Regra | Requisito | Onde é garantida |
|---|---|---|
| Pontuação do usuário nunca fica negativa | — | `CHECK users_points_non_negative` |
| Pontuação do perfil é a soma dos palpites apurados | RF09, RF10 | derivada no seed e verificada por teste |
| Posição no ranking começa em 1 | RF10 | `CHECK ranking_snapshots_valid` |
| Um retrato de ranking por usuário por dia | RF71 | índice único `ranking_snapshots_user_day_unique` |

**Sobre a pontuação derivada.** O seed não fixa números escolhidos a dedo. Um
usuário com 1204 pontos no perfil cujos palpites somam 44 é uma incoerência
que qualquer consulta revela, e o ranking deixa de significar alguma coisa. A
pontuação é calculada a partir dos palpites apurados, que é exatamente o que
a apuração da Sprint 2 fará a cada partida encerrada.

## Partidas

| Regra | Onde é garantida |
|---|---|
| Placar não é negativo | `CHECK matches_goals_non_negative` |
| Minuto entre 0 e 130 | `CHECK matches_minute_range` |
| Um time não joga contra si mesmo | `CHECK matches_distinct_teams` |
| Partida ao vivo já começou | gerador de dados + teste de coerência |
| Partida agendada não tem placar | gerador de dados + teste de coerência |
| Partida encerrada tem placar | teste de coerência |

## Conta

| Regra | Requisito | Onde é garantida |
|---|---|---|
| Idade mínima de 18 anos | RF31 | serviço, com a data calculada no servidor em UTC |
| E-mail único | RF01 | índice único |
| Nome de usuário único | RF34 | índice único |
| Nome de usuário sem termo bloqueado | RF34 | serviço, com lista e regex |
| Link de redefinição vale 15 minutos | RF02 | serviço, com `expiresAt` conferido na troca |
| Link de redefinição serve uma vez só | RF02 | `usedAt` marcado na troca |

## Apuração (Sprint 2)

| Regra | Requisito | Onde é garantida |
|---|---|---|
| Vencedor certo paga 2x a aposta | RF09 | `settlementService.scorePrediction` |
| Placar exato paga 5x, sem somar os 2x | RF09 | mesma função, com teste |
| Apurar duas vezes não credita duas vezes | RF09 | só palpites `pending`, linhas travadas na transação |
| Partida cancelada cancela os palpites | — | `settleMatch` |
| Mudança de posição fica registrada, inclusive de quem foi ultrapassado | RF84 | `ranking_changes`, gravada na mesma transação |

**Por que o orçamento trava a linha do usuário.** O teto é uma soma por dia,
que um `CHECK` não expressa. Sem trava, dois palpites simultâneos de 20
pontos leem "gasto 0" ao mesmo tempo e passam juntos por um teto de 30. O
teste dispara os dois em paralelo e confere que a soma não passa de 30.

**Por que 5x e não 7x.** O documento fala em "2x vencedor, 5x placar exato"
como faixas. Somar faria o palpite com placar valer sempre mais do que o
próprio multiplicador anunciado na tela.
