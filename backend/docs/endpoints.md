# Catálogo de endpoints

> Gerado por `npm run docs:endpoints` a partir do router do Express.
> Não edite à mão: rode o script de novo depois de mudar uma rota.

Total: **109 endpoints**. Acesso: *pública* (sem token), *opcional*
(token melhora a resposta), *autenticada* (Bearer obrigatório) ou o papel exigido.
Campos com `?` são opcionais. Detalhes de regra e exemplos ficam em `api.md`.

## /achievements

| Método | Caminho | Acesso | Entrada |
|---|---|---|---|
| GET | `/api/v1/achievements/me` | autenticada | — |

## /admin

| Método | Caminho | Acesso | Entrada |
|---|---|---|---|
| POST | `/api/v1/admin/notifications/run` | admin | — |
| GET | `/api/v1/admin/resources` | admin | — |
| GET | `/api/v1/admin/resources/:resource/schema` | admin | **params** resource: texto |
| GET | `/api/v1/admin/resources/:resource` | admin | **params** resource: texto<br>**query** q?: texto, page?: inteiro, pageSize?: inteiro |
| GET | `/api/v1/admin/resources/:resource/:id` | admin | **params** resource: texto, id: uuid |
| POST | `/api/v1/admin/resources/:resource` | admin | **params** resource: texto |
| PATCH | `/api/v1/admin/resources/:resource/:id` | admin | **params** resource: texto, id: uuid |
| DELETE | `/api/v1/admin/resources/:resource/:id` | admin | **params** resource: texto, id: uuid |
| POST | `/api/v1/admin/matches/:id/result` | admin | **params** id: uuid<br>**body** homeGoals: inteiro, awayGoals: inteiro, reason: texto |
| GET | `/api/v1/admin/matches/:id/corrections` | admin | **params** id: uuid |
| GET | `/api/v1/admin/audit` | admin | **query** userId?: uuid, username?: texto, action?: texto, from?: texto ou texto, to?: texto ou texto, limit?: inteiro, offset?: inteiro |
| GET | `/api/v1/admin/moderation` | admin | — |
| POST | `/api/v1/admin/moderation/:predictionId` | admin | **params** predictionId: uuid<br>**body** decision: `approve` \| `remove` |
| GET | `/api/v1/admin/reports/screen-time` | admin | **query** days?: inteiro |
| POST | `/api/v1/admin/sync` | admin | **query** days?: inteiro |
| POST | `/api/v1/admin/settle` | admin | — |
| POST | `/api/v1/admin/ranking/snapshot` | admin | — |
| POST | `/api/v1/admin/reports/weekly/send` | admin | **body** userId?: uuid |
| GET | `/api/v1/admin/runtime` | admin | — |

## /auth

| Método | Caminho | Acesso | Entrada |
|---|---|---|---|
| POST | `/api/v1/auth/register` | pública | **body** email: texto, username: texto, password: texto, passwordConfirmation: texto, birthDate: texto |
| POST | `/api/v1/auth/login` | pública | **body** email: texto, password: texto |
| POST | `/api/v1/auth/refresh` | pública | **body** refreshToken: texto |
| POST | `/api/v1/auth/logout` | pública | **body** refreshToken: texto |
| POST | `/api/v1/auth/forgot-password` | pública | **body** email: texto |
| POST | `/api/v1/auth/reset-password` | pública | **body** token: texto, password: texto, passwordConfirmation: texto |
| GET | `/api/v1/auth/username-available` | pública | **query** username: texto |
| GET | `/api/v1/auth/me` | autenticada | — |

## /challenges

| Método | Caminho | Acesso | Entrada |
|---|---|---|---|
| GET | `/api/v1/challenges/today` | opcional | — |

## /compare

| Método | Caminho | Acesso | Entrada |
|---|---|---|---|
| GET | `/api/v1/compare` | pública | **query** homeTeamId: uuid, awayTeamId: uuid, limit?: inteiro |

## /devices

| Método | Caminho | Acesso | Entrada |
|---|---|---|---|
| POST | `/api/v1/devices` | autenticada | **body** token: texto, provider?: `fcm` \| `expo`, platform?: `android` \| `ios` \| `web` |
| DELETE | `/api/v1/devices` | autenticada | **body** token: texto |

## /digest

| Método | Caminho | Acesso | Entrada |
|---|---|---|---|
| GET | `/api/v1/digest/daily` | opcional | **query** date?: texto, tzOffset?: inteiro |
| GET | `/api/v1/digest/previous-round` | pública | **query** days?: inteiro |

## /favorites

| Método | Caminho | Acesso | Entrada |
|---|---|---|---|
| GET | `/api/v1/favorites/matches` | autenticada | **query** since?: data |
| GET | `/api/v1/favorites/matches/:matchId` | autenticada | **params** matchId: uuid |
| POST | `/api/v1/favorites/matches/:matchId` | autenticada | **params** matchId: uuid |
| DELETE | `/api/v1/favorites/matches/:matchId` | autenticada | **params** matchId: uuid |

## /feed

| Método | Caminho | Acesso | Entrada |
|---|---|---|---|
| GET | `/api/v1/feed` | autenticada | **query** limit?: inteiro, before?: data |

## /groups

| Método | Caminho | Acesso | Entrada |
|---|---|---|---|
| GET | `/api/v1/groups` | autenticada | — |
| POST | `/api/v1/groups` | autenticada | **body** name: texto |
| POST | `/api/v1/groups/join` | autenticada | **body** code: texto |
| GET | `/api/v1/groups/:id` | autenticada | **params** id: uuid |
| POST | `/api/v1/groups/:id/leave` | autenticada | **params** id: uuid |
| POST | `/api/v1/groups/:id/invite-code` | autenticada | **params** id: uuid |
| DELETE | `/api/v1/groups/:id/members/:userId` | autenticada | **params** id: uuid, userId: uuid |

## /health

| Método | Caminho | Acesso | Entrada |
|---|---|---|---|
| GET | `/api/v1/health` | pública | — |

## /leagues

| Método | Caminho | Acesso | Entrada |
|---|---|---|---|
| GET | `/api/v1/leagues` | pública | — |

## /matches

| Método | Caminho | Acesso | Entrada |
|---|---|---|---|
| GET | `/api/v1/matches` | pública | **query** date?: texto, from?: texto, to?: texto, statuses?: lista de `scheduled` \| `live` \| `finished` \| `postponed` \| `cancelled`, leagueIds?: lista de uuid, ids?: lista de uuid, order?: `kickoff_asc` \| `kickoff_desc`, leagueId?: uuid, teamId?: uuid, status?: `scheduled` \| `live` \| `finished` \| `postponed` \| `cancelled`, tzOffset?: inteiro, limit?: inteiro, offset?: inteiro |
| GET | `/api/v1/matches/:id` | pública | **params** id: uuid |
| GET | `/api/v1/matches/:id/analysis` | pública | **params** id: uuid |
| GET | `/api/v1/matches/:id/timeline` | pública | **params** id: uuid |
| GET | `/api/v1/matches/:id/lineups` | pública | **params** id: uuid |
| GET | `/api/v1/matches/:id/goal-intervals` | pública | **params** id: uuid |
| GET | `/api/v1/matches/:id/following-predictions` | autenticada | **params** id: uuid |
| GET | `/api/v1/matches/:id/live-picks` | autenticada | **params** id: uuid |
| POST | `/api/v1/matches/:id/live-picks` | autenticada | **params** id: uuid |

## /notifications

| Método | Caminho | Acesso | Entrada |
|---|---|---|---|
| GET | `/api/v1/notifications` | autenticada | **query** limit?: inteiro, before?: data, unread?: `true` \| `false` \| `1` \| `0` |
| POST | `/api/v1/notifications/read-all` | autenticada | — |
| POST | `/api/v1/notifications/test` | autenticada | — |
| POST | `/api/v1/notifications/:id/read` | autenticada | **params** id: uuid |
| GET | `/api/v1/notifications/preferences` | autenticada | — |
| PATCH | `/api/v1/notifications/preferences` | autenticada | **body** types?: objeto, sounds?: objeto |
| POST | `/api/v1/notifications/dnd` | autenticada | **body** duration: `1h` \| `1d` \| `1w` \| `off` |

## /practice

| Método | Caminho | Acesso | Entrada |
|---|---|---|---|
| GET | `/api/v1/practice/matches` | autenticada | **query** limit?: inteiro |
| POST | `/api/v1/practice/predictions` | autenticada | **body** matchId: uuid, choice: `home` \| `draw` \| `away`, predictedScore?: objeto (pode ser nulo) |
| GET | `/api/v1/practice/me` | autenticada | — |

## /predictions

| Método | Caminho | Acesso | Entrada |
|---|---|---|---|
| GET | `/api/v1/predictions/me/export.csv` | autenticada | — |
| POST | `/api/v1/predictions/:id/flags` | autenticada | **params** id: uuid<br>**body** reason: `spam` \| `offensive` \| `other` |
| POST | `/api/v1/predictions` | autenticada | **body** matchId: uuid, choice: `home` \| `draw` \| `away`, stake: inteiro, predictedScore?: objeto, justification?: texto |
| POST | `/api/v1/predictions/batch` | autenticada | **body** items: lista de objeto |
| GET | `/api/v1/predictions/me` | autenticada | **query** status?: `pending` \| `settled` |
| GET | `/api/v1/predictions/budget` | autenticada | — |
| GET | `/api/v1/predictions/highlight` | opcional | — |
| POST | `/api/v1/predictions/:id/cancel` | autenticada | **params** id: uuid |
| GET | `/api/v1/predictions/:id/replay` | autenticada | **params** id: uuid |
| POST | `/api/v1/predictions/:id/like` | autenticada | **params** id: uuid |
| DELETE | `/api/v1/predictions/:id/like` | autenticada | **params** id: uuid |
| POST | `/api/v1/predictions/:id/reactions` | autenticada | **params** id: uuid |
| POST | `/api/v1/predictions/:id/audio` | autenticada | **params** id: uuid |
| GET | `/api/v1/predictions/:id/audio` | autenticada | **params** id: uuid |
| DELETE | `/api/v1/predictions/:id/audio` | autenticada | **params** id: uuid |

## /ranking

| Método | Caminho | Acesso | Entrada |
|---|---|---|---|
| GET | `/api/v1/ranking` | pública | **query** limit?: inteiro, offset?: inteiro |
| GET | `/api/v1/ranking/me` | autenticada | — |
| GET | `/api/v1/ranking/me/changes` | autenticada | **query** limit?: inteiro |
| GET | `/api/v1/ranking/me/history` | autenticada | **query** days?: inteiro |

## /reports

| Método | Caminho | Acesso | Entrada |
|---|---|---|---|
| GET | `/api/v1/reports/weekly/preference` | autenticada | — |
| PUT | `/api/v1/reports/weekly/preference` | autenticada | **body** enabled: booleano |
| GET | `/api/v1/reports/weekly/preview` | autenticada | — |

## /search

| Método | Caminho | Acesso | Entrada |
|---|---|---|---|
| GET | `/api/v1/search` | pública | **query** q: texto, limit?: inteiro, types?: texto |
| GET | `/api/v1/search/players` | pública | **query** q: texto, limit?: inteiro |

## /stats

| Método | Caminho | Acesso | Entrada |
|---|---|---|---|
| GET | `/api/v1/stats/me/performance` | autenticada | **query** days?: inteiro |
| GET | `/api/v1/stats/me/accuracy` | autenticada | — |
| GET | `/api/v1/stats/me/forecast` | autenticada | — |
| GET | `/api/v1/stats/community` | pública | — |
| GET | `/api/v1/stats/leagues/compare` | pública | **query** a: uuid, b: uuid |

## /sync

| Método | Caminho | Acesso | Entrada |
|---|---|---|---|
| POST | `/api/v1/sync` | autenticada | **body** since?: texto (pode ser nulo), items?: lista de objeto |
| GET | `/api/v1/sync/checksum` | autenticada | **query** namespace: texto |

## /telemetry

| Método | Caminho | Acesso | Entrada |
|---|---|---|---|
| POST | `/api/v1/telemetry/screen-time` | pública | **body** day: texto, entries: lista de objeto |

## /tips

| Método | Caminho | Acesso | Entrada |
|---|---|---|---|
| GET | `/api/v1/tips/today` | pública | — |

## /users

| Método | Caminho | Acesso | Entrada |
|---|---|---|---|
| PATCH | `/api/v1/users/me/preferences` | autenticada | **body** followedLeagueIds: lista de uuid (pode ser nulo) |
| GET | `/api/v1/users/search` | autenticada | **query** q: texto |
| GET | `/api/v1/users/:id` | autenticada | **params** id: uuid |
| POST | `/api/v1/users/:id/follow` | autenticada | **params** id: uuid |
| DELETE | `/api/v1/users/:id/follow` | autenticada | **params** id: uuid |

## /venues

| Método | Caminho | Acesso | Entrada |
|---|---|---|---|
| GET | `/api/v1/venues` | pública | — |

## /watchlist

| Método | Caminho | Acesso | Entrada |
|---|---|---|---|
| GET | `/api/v1/watchlist/teams` | autenticada | — |
| POST | `/api/v1/watchlist/teams/:teamId` | autenticada | **params** teamId: uuid |
| DELETE | `/api/v1/watchlist/teams/:teamId` | autenticada | **params** teamId: uuid |
