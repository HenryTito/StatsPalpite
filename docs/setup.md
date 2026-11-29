# Guia de setup do zero (RNF10)

Do clone ao app rodando no emulador, com API, banco e serviços de apoio.
Testado em Linux/WSL2. Comandos a partir da raiz do repositório.

## 1. Requisitos

| Ferramenta | Versão | Para quê |
|---|---|---|
| Node.js | 22+ (`.nvmrc`) | app e API |
| PostgreSQL | 16 | banco (pode ser o script local, sem sudo) |
| Android Studio | SDK 35 + emulador | rodar o app |
| Expo Go | 56 | rodar sem compilar (no emulador ou no celular) |
| openssl | qualquer | certificado HTTPS de desenvolvimento (opcional) |
| Docker | opcional | alternativa para Postgres, Redis e Mailpit |

## 2. Banco de dados

Sem sudo (extrai o Postgres 16 no diretório do usuário):

```bash
DB_PORT=5433 backend/scripts/postgres-local.sh start
```

Com Docker: `cd backend && docker compose up -d` (também na porta 5433).

## 3. Redis e e-mail de teste (opcionais)

```bash
backend/scripts/services-local.sh start   # Redis 6379, Mailpit 1025/8025
```

Ou com Docker:

```bash
docker run -d -p 6379:6379 redis:7-alpine
docker run -d -p 1025:1025 -p 8025:8025 axllent/mailpit
```

Sem Redis a API usa cache em memória. A caixa do Mailpit abre em
http://localhost:8025.

## 4. API

```bash
cd backend
npm install
cp .env.example .env        # revise JWT_SECRET e DB_PORT=5433
npm run db:migrate
npm run db:seed             # catálogo + 8 usuários (senha Palpite123)
npm run dev                 # http://localhost:3333/api/v1/health
```

Variáveis mais usadas (lista completa em `backend/docs/ambiente.md`):

| Variável | Exemplo | Efeito |
|---|---|---|
| `FOOTBALL_PRIMARY` | `football-data` | fonte real de partidas |
| `FOOTBALL_DATA_KEY` | sua chave | chave gratuita do football-data.org |
| `SMTP_HOST` `SMTP_USER` `SMTP_PASS` | `smtp.gmail.com`, conta, senha de app | e-mail real; vazio imprime no log |
| `FIREBASE_SERVICE_ACCOUNT` | `secrets/firebase-service-account.json` | push pelo FCM |
| `REDIS_URL` | `redis://127.0.0.1:6379` | cache compartilhado |
| `HTTPS_KEY_FILE` `HTTPS_CERT_FILE` | `secrets/dev-key.pem` | API também em HTTPS (porta 3443) |

Segredos (`backend/.env`, `backend/secrets/`, `google-services.json`) são
ignorados pelo git.

### HTTPS em desenvolvimento

```bash
cd backend && npm run cert:dev
# copie as três linhas impressas para o .env e reinicie a API
curl -k https://localhost:3443/api/v1/health -I   # traz Strict-Transport-Security
```

O certificado é autoassinado; o emulador continua usando HTTP na 3333. Em
produção o TLS válido vem do provedor (veja `docs/sprint-3/admin-personalizacao.md`).

## 5. App

```bash
npm install
npx expo start --clear
```

No emulador (Android Studio → Device Manager → iniciar um Pixel):

```bash
adb reverse tcp:8081 tcp:8081   # Metro
adb reverse tcp:3333 tcp:3333   # API
adb shell am start -a android.intent.action.VIEW -d exp://127.0.0.1:8081
```

Entre com `henry@statspalpite.app` / `Palpite123` (admin). No primeiro acesso
o tutorial aparece; ele pode ser revisto em Perfil.

O endereço da API vem de `EXPO_PUBLIC_API_URL`, quando definida. Sem ela, o
app usa o host que serviu o bundle na porta 3333 e, no emulador, cai em
`10.0.2.2:3333` (veja `src/core/api/config.ts`).

## 6. Verificação

```bash
cd backend && npm test && npm run lint
cd .. && npm test && npm run type-check && npm run lint
cd backend && npm run docs:endpoints   # regenera docs/endpoints.md
```

## Problemas comuns

- **O app mostra código velho depois de uma edição**: reinicie o Metro com
  `npx expo start --clear`.
- **`psql` fica parado pedindo senha**: o Postgres não está no ar; rode o passo 2.
- **Docker instalado mas `docker` não responde no WSL**: ative a integração em
  Docker Desktop → Settings → Resources → WSL integration, ou use os scripts locais.
- **Testes do backend falhando em massa**: rode com `npm test` (usa
  `--runInBand`; as suítes recriam o mesmo banco de teste).
