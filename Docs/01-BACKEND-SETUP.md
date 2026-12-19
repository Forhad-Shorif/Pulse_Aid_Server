# 01 — Backend Setup Guide

**Project:** PulseAid  
**কাজ:** Backend repository তৈরি, dependency install, environment configure এবং server চালু করা।  
**এই ফাইলের বাইরে:** কোনো business feature এখন implement করা হবে না।

## 1. স্থির সিদ্ধান্ত

| বিষয় | সিদ্ধান্ত |
|---|---|
| Runtime | Node.js LTS |
| Language | TypeScript — strict mode |
| Server | Express 5 |
| Database | MongoDB — official `mongodb` driver |
| Authentication | Better Auth — একমাত্র auth authority |
| API security | Better Auth JWT plugin + Express token verification |
| Validation | Zod |
| Logging | Pino + pino-http |
| Security | Helmet, CORS allow-list, rate limit |
| Testing | Vitest + Supertest |
| Package manager | npm |
| Architecture | Modular monolith, REST API `/api/v1` |

**ব্যবহার হবে না:** Mongoose, দ্বিতীয় auth library, custom password/JWT system, অপ্রয়োজনীয় microservice।

## 2. শুরু করার আগে

- [ ] আলাদা GitHub repository তৈরি: `pulsaid-server`।
- [ ] Node.js LTS ও npm install করা।
- [ ] MongoDB database এবং কম privilege-যুক্ত application DB user তৈরি করা।
- [ ] Development ও production environment আলাদা রাখা।
- [ ] Better Auth secret এবং frontend origin প্রস্তুত রাখা।
- [ ] ImageBB/payment credentials কেবল সংশ্লিষ্ট integration শুরু হলে যোগ করা।

কোনো `.env`, password, private key, payment secret বা real user data Git-এ commit করা যাবে না।

## 3. Project initialize

```bash
mkdir pulsaid-server
cd pulsaid-server
git init
npm init -y
```

`package.json`-এ ESM (`"type": "module"`) রাখবে। TypeScript strict mode চালু থাকবে।

## 4. Package install

Runtime dependencies:

```bash
npm install express mongodb better-auth zod dotenv cors helmet express-rate-limit pino pino-http jose
```

Development dependencies:

```bash
npm install -D typescript tsx @types/node @types/express @types/cors vitest supertest @types/supertest eslint typescript-eslint prettier
```

| Package | কাজ |
|---|---|
| `express` | HTTP server ও routing |
| `mongodb` | MongoDB-এর official Node.js driver |
| `better-auth` | Registration, login, session, logout ও JWT issuance |
| `jose` | JWT/JWKS verification |
| `zod` | Environment ও API input validation |
| `dotenv` | Local `.env` load |
| `cors` | নির্দিষ্ট frontend origin allow করা |
| `helmet` | Secure HTTP headers |
| `express-rate-limit` | Abuse ও brute-force সীমিত করা |
| `pino`, `pino-http` | Structured logging |
| `vitest`, `supertest` | Unit ও API integration test |

Provider SDK (ImageBB/payment/AI) শুরুতেই install নয়। যে integration implement হবে, তখন তার official package/version যাচাই করে যোগ করবে।

## 5. Environment file

`.env.example`-এ key থাকবে, value থাকবে না।

```dotenv
NODE_ENV=
PORT=
CLIENT_ORIGIN=
API_BASE_URL=

MONGODB_URI=
MONGODB_DB_NAME=

BETTER_AUTH_SECRET=
BETTER_AUTH_URL=
BETTER_AUTH_TRUSTED_ORIGINS=

JWT_ISSUER=
JWT_AUDIENCE=

IMAGEBB_API_KEY=

PAYMENT_PROVIDER=
PAYMENT_STORE_ID=
PAYMENT_STORE_PASSWORD=
PAYMENT_SUCCESS_URL=
PAYMENT_FAIL_URL=
PAYMENT_CANCEL_URL=
PAYMENT_IPN_URL=

LOG_LEVEL=

# AI chatbot (provider selection/configuration is approved separately)
CHATBOT_ENABLED=
CHATBOT_PROVIDER=
CHATBOT_API_KEY=
CHATBOT_MODEL=
CHATBOT_API_BASE_URL=
CHATBOT_TIMEOUT_MS=
CHATBOT_MAX_OUTPUT_TOKENS=
CHATBOT_MAX_INPUT_CHARS=
CHATBOT_RATE_LIMIT_WINDOW_MS=
CHATBOT_RATE_LIMIT_MAX=
```

নিয়ম:
- Required key Zod দিয়ে startup-এ validate হবে; ভুল config হলে server start হবে না।
- Secret কখনো `NEXT_PUBLIC_` বা অন্য frontend-exposed variable-এ রাখা যাবে না।
- Better Auth signing secret/private key শুধু server-side থাকবে।
- JWT verification-এর public/JWKS configuration issuer ও audience-এর সঙ্গে মিলতে হবে।
- Production secret hosting provider-এর secret manager-এ থাকবে।
- `.env.example`-এ কোনো real value নয়।

## 6. Server startup flow

```mermaid
flowchart TD
  A[Process start] --> B[Load environment]
  B --> C[Zod config validation]
  C --> D[Create MongoClient]
  D --> E[Verify database connection]
  E --> F[Create Express app]
  F --> G[Mount Better Auth handler]
  G --> H[Mount /api/v1 routes]
  H --> I[Not-found + error handler]
  I --> J[Listen on PORT]
```

`app.ts` শুধু Express app তৈরি করবে; `server.ts` dependency connect, listener এবং graceful shutdown পরিচালনা করবে।

## 7. Health endpoints

| Endpoint | কাজ |
|---|---|
| `GET /health/live` | Process চলছে কি না; DB query নয় |
| `GET /health/ready` | MongoDB connection ও প্রয়োজনীয় dependency ready কি না |

Health response-এ secret, connection string, stack trace বা personal data থাকবে না।

## 8. Required npm scripts

| Script | কাজ |
|---|---|
| `dev` | TypeScript watch server |
| `build` | TypeScript compile |
| `start` | Compiled production server |
| `typecheck` | `tsc --noEmit` |
| `lint` | ESLint |
| `format` | Prettier |
| `test` | Vitest |
| `test:coverage` | Coverage report |

## 9. Setup শেষ হওয়ার শর্ত

- [ ] `npm ci` সফল।
- [ ] Typecheck, lint ও build সফল।
- [ ] Valid env দিয়ে server চালু হয়।
- [ ] Invalid env দিলে startup বন্ধ হয়।
- [ ] MongoDB connect/disconnect ও graceful shutdown কাজ করে।
- [ ] Live/ready health endpoint আলাদা আচরণ করে।
- [ ] `.env` Git ignore-এ আছে।
- [ ] Mongoose বা duplicate auth dependency নেই।

**পরের ফাইল:** Setup complete হলে `02-BACKEND-ARCHITECTURE.md` অনুসারে architecture ও source structure তৈরি করবে।

> Better Auth-এর adapter, Express handler এবং JWT plugin-এর exact configuration coding শুরু করার সময় installed version-এর official documentation অনুযায়ী lock করবে; পুরোনো tutorial থেকে config copy করবে না।


## Dependency discipline

প্রতিটি dependency-এর নির্দিষ্ট ব্যবহার থাকতে হবে। Chatbot provider SDK কেবল provider approval-এর পরে install হবে। Redis, queue, streaming, extra validation/logging framework বা দ্বিতীয় AI SDK initial release-এ যোগ নয়।
