# Teste de carga sintético (RNF02)

Nível **Demonstrativo**, como a planilha prevê: Redis, índices e um teste de
carga sintético com números reais, e a limitação de infraestrutura declarada.

## Ambiente medido

- Notebook de desenvolvimento: Intel Core i7-13620H (16 threads), WSL2.
- API num processo Node 24, porta 3344, banco próprio `statspalpite_load`
  (Postgres 16 local, mesma máquina), com migrations e seed da fonte local
  (8 usuários, 205 palpites).
- Gerador de carga (autocannon) na mesma máquina: disputa CPU com a API e o
  banco, então os números são um piso, não um teto.
- **Redis fora do ar** durante a medição: o cache rodou no fallback em memória.
  É o cenário de uma instância só; com várias instâncias, o Redis é o que faz
  o cache valer para todas.
- `LOAD_TEST=true` desliga só o teto geral de 120 requisições por minuto por IP
  (o teste sai de um IP só). O limite das rotas de login continua.

## HTTP — 100 conexões simultâneas, 10 s por cenário

`node scripts/load-test.js --url http://127.0.0.1:3344 --connections 100 --duration 10`

| Cenário                          | Com cache: req/s |    p50 |    p99 | Sem cache: req/s |      p50 |      p99 |
| -------------------------------- | ---------------: | -----: | -----: | ---------------: | -------: | -------: |
| `GET /health` (consulta o banco) |            7.474 |  12 ms |  28 ms |            7.446 |    12 ms |    25 ms |
| `GET /ranking?limit=50`          |       **14.263** |   6 ms |  13 ms |            2.495 |    38 ms |    67 ms |
| `GET /matches?date=hoje`         |        **6.992** |  11 ms |  22 ms |               63 | 1.531 ms | 1.978 ms |
| `GET /feed` (autenticado)        |              233 | 418 ms | 648 ms |              220 |   380 ms | 1.719 ms |
| `GET /ranking/me` (autenticado)  |            1.060 |  89 ms | 142 ms |            1.079 |    86 ms |   151 ms |

Zero erros e zero respostas fora de 2xx em todos os cenários.

"Sem cache" é a mesma API com `RESPONSE_CACHE=off`.

**Leitura:**

- O cache de resposta multiplica a vazão do ranking por 5,7 e a da lista de
  partidas por mais de 100. A lista de partidas é a rota mais cara da API:
  cada partida monta probabilidade, forma e tendência.
- As rotas autenticadas não têm cache de resposta (o corpo depende de quem
  pede). O **feed é o gargalo**: ~230 req/s, porque junta palpites, partidas,
  times, contadores sociais e áudios em várias consultas por requisição. É o
  próximo alvo: paginação menor no primeiro carregamento ou cache por usuário
  de curta duração.

## WebSocket — canal ao vivo

`node scripts/ws-load-test.js --url http://127.0.0.1:3344 --match <uuid> --sockets N`

Abre N conexões autenticadas, inscreve todas na mesma partida ao vivo, mede o
tempo até cada uma receber o estado inicial e o tempo para um palpite ao vivo
chegar a todas.

| Sockets | Todos conectados e com snapshot | Snapshot p50 | Snapshot p99 | Palpite → todos |
| ------: | ------------------------------: | -----------: | -----------: | --------------: |
|     500 |                          0,53 s |       490 ms |       498 ms |           13 ms |
|   2.000 |                          1,18 s |     1.065 ms |     1.111 ms |           26 ms |

Antes de compartilhar a leitura da partida entre quem entra junto, 2.000
sockets levavam 2,04 s (p50 1.921 ms): cada inscrição consultava o banco. O
broadcast em si é barato (26 ms para 2.000); o custo está na entrada, que ainda
faz a autenticação e a contagem do palpite ao vivo por conexão.

## Os 10.000 simultâneos do RNF02

**Não foram demonstrados**, e esta é a limitação declarada:

- Numa máquina só, gerador e API disputam a mesma CPU. Medir 10.000 usuários
  de verdade pede gerador distribuído em outras máquinas.
- O que os números permitem estimar: com o cache, uma instância serve as rotas
  públicas na casa de 7 a 14 mil requisições por segundo. 10.000 pessoas
  com o app aberto fazendo uma requisição a cada 15 a 30 s (o ritmo do
  polling) dão 300 a 700 req/s, dentro disso. O que não cabe numa instância
  é o feed e as rotas autenticadas com esse volume.
- O caminho para chegar lá: várias instâncias atrás de um balanceador, Redis
  compartilhado (o código já cai para ele quando `REDIS_URL` está no ar),
  pub/sub do Redis para o canal ao vivo e réplica de leitura do Postgres.

## Reproduzir

```bash
cd backend
export PGPASSWORD=statspalpite
psql -h 127.0.0.1 -p 5433 -U statspalpite -d postgres -c "create database statspalpite_load"
DB_PORT=5433 DB_NAME=statspalpite_load npx sequelize-cli db:migrate
DB_PORT=5433 DB_NAME=statspalpite_load FOOTBALL_PRIMARY=local FOOTBALL_SECONDARY=local node src/database/seed.js

PORT=3344 DB_PORT=5433 DB_NAME=statspalpite_load FOOTBALL_PRIMARY=local FOOTBALL_SECONDARY=local \
  LOAD_TEST=true SYNC_INTERVAL_MINUTES=0 SETTLE_INTERVAL_MINUTES=0 node src/server.js &

node scripts/load-test.js --url http://127.0.0.1:3344 --connections 100 --duration 10
# para o canal: marque uma partida como ao vivo no banco statspalpite_load e passe o id
node scripts/ws-load-test.js --url http://127.0.0.1:3344 --match <uuid> --sockets 2000
```

Para medir com Redis: suba o Redis (`backend/scripts/services-local.sh start`
ou `docker run -p 6379:6379 redis:7-alpine`) e acrescente
`REDIS_URL=redis://127.0.0.1:6379`. `GET /api/v1/admin/runtime` confirma o
modo (`redis` ou `memory`).
