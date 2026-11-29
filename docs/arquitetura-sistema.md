# Arquitetura do sistema (RNF10)

Visão geral do StatsPalpite de ponta a ponta. O detalhe de cada lado fica em
[`backend/docs/arquitetura.md`](../backend/docs/arquitetura.md) (camadas e
motor de ingestão) e nos ADRs em [`decisions/`](decisions/).

## Componentes

```mermaid
flowchart LR
  subgraph Aparelho["Aparelho Android"]
    UI["Telas (React Native / Expo)<br/>src/app"]
    Core["core: tema, i18n, UI, cliente HTTP"]
    Mods["modules: auth, partidas, palpites,<br/>ranking, social, notificações, sync"]
    Local[("Armazenamento local<br/>AsyncStorage / SecureStore / SQLite")]
    UI --> Core
    UI --> Mods
    Mods --> Local
  end

  subgraph API["API Node.js (Express, MVC)"]
    MW["middlewares<br/>zod · JWT · papéis · auditoria · limite"]
    Ctrl["controllers"]
    Svc["services<br/>regras de negócio"]
    Jobs["jobs<br/>apuração · sincronização"]
    Ing["motor de ingestão<br/>cache + fallback (RNF11)"]
    MW --> Ctrl --> Svc
    Jobs --> Svc
    Svc --> Ing
  end

  DB[("PostgreSQL<br/>Sequelize + migrations")]
  Cache[("Redis<br/>cache (RNF02)")]
  Mail["SMTP<br/>Gmail ou Mailpit"]
  FCM["Firebase Cloud Messaging"]
  Football["Football-Data / API-Football"]
  Weather["API de clima"]

  Core -- "HTTPS / JSON<br/>/api/v1" --> MW
  Svc --> DB
  Svc --> Cache
  Svc --> Mail
  Svc --> FCM
  Ing --> Football
  Ing --> Weather
  FCM -. push .-> Mods
```

## Uma requisição, do toque ao banco

```mermaid
sequenceDiagram
  participant App
  participant MW as middlewares
  participant C as controller
  participant S as service
  participant DB as PostgreSQL

  App->>MW: POST /api/v1/predictions (Bearer)
  MW->>MW: valida o corpo (zod), autentica (JWT)
  MW->>C: req.body tipado, req.user
  C->>S: predictionService.create()
  S->>DB: transação: trava o usuário, confere orçamento, grava
  DB-->>S: palpite
  S-->>C: objeto de apresentação
  C-->>App: 201 JSON
  MW-->>DB: auditoria gravada depois da resposta (RF25)
```

## Painel de administração (Motor 8)

```mermaid
flowchart TB
  Admin["Tela PainelAdmin<br/>(só role admin)"] --> R["/admin/resources/:resource"]
  R --> CRUD["crudService.createCrud()<br/>campos e validação lidos do model"]
  CRUD --> M[("League · Team · Match · Venue · Referee · Player")]
  Admin --> Fix["/admin/matches/:id/result"]
  Fix --> RC["resultCorrectionService<br/>reapura e move só a diferença"]
  RC --> P[("predictions · users.points · ranking_changes")]
  Admin --> Aud["/admin/audit"] --> AL[("audit_logs")]
  Admin --> Mod["/admin/moderation"] --> CF[("content_flags")]
  Admin --> ST["/admin/reports/screen-time"] --> STR[("screen_time_reports<br/>sem usuário")]
```

## Regras que valem em todo o sistema

- **A regra de negócio vive no service**, e o que é invariante também vai para
  o banco (CHECK, gatilho, chave estrangeira). A API pode errar; o banco não
  deixa o erro persistir.
- **Apagar nunca leva dados de usuário em cascata.** Desde a Sprint 3, liga,
  time e partida com dependentes não podem ser apagados (`ON DELETE RESTRICT`).
- **Tudo que vem de fora passa por um adapter** (`backend/src/providers`). Trocar
  de fonte é configuração.
- **O app não guarda segredo.** O token fica no SecureStore; chaves de API e
  credenciais do Firebase ficam só no backend.
