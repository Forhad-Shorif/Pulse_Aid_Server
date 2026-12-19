# 08 — Backend Master Guide ও Implementation Order

**এই ফাইলই Backend-এর master index।** কোন কাজ কোথায় আছে, কোনটার আগে কোনটা হবে, কোন ধাপে কী verify করতে হবে—সব এখানে। অন্য ফাইলে বিস্তারিত থাকবে; এখানে duplicate specification নয়, শুধু সঠিক file reference ও কাজের ক্রম।

## 1. মূল Backend-এর ৮টি ফাইলের দায়িত্ব

| No. | File | এখানে কী আছে | কখন পড়বে |
|---:|---|---|---|
| 01 | `01-BACKEND-SETUP.md` | Stack, packages, env, scripts, startup, health | সবার আগে |
| 02 | `02-BACKEND-ARCHITECTURE.md` | Architecture, auth boundary, request flow, folder/file tree, module map, route map | Setup-এর পরে |
| 03 | `03-MONGODB-QUERY-GUIDE.md` | CRUD, `$eq/$gt/$in`, `$set`, `$match`, `$sort`, aggregation, indexes, performance | Collection coding-এর আগে |
| 04 | `04-DONOR-MODULE.md` | Donor/profile/request/donation/availability collections, donor APIs, dashboard, permissions | Donor feature-এর আগে |
| 05 | `05-VOLUNTEER-MODULE.md` | Volunteer dashboard, request status, camps, announcements, messages/reports flow | Volunteer feature-এর আগে |
| 06 | `06-ADMIN-MODULE.md` | Admin dashboard, user management, request moderation, analytics, audit rules | Admin feature-এর আগে |
| 07 | `07-OTHER-COLLECTIONS.md` | Better Auth collections, messages, reports, payment/funding, notification, audit, geo | Shared feature coding-এর আগে |
| 08 | `08-BACKEND-MASTER-GUIDE.md` | এই index, dependencies, sequence, acceptance checklist, commit plan | প্রতিটি ধাপে reference |

## 2. Chatbot-এর ৯টি dedicated file

| No. | File | দায়িত্ব |
|---:|---|---|
| 01 | `01-CHATBOT-ARCHITECTURE.md` | System architecture ও scope |
| 02 | `02-CHATBOT-DATA-AND-CONTRACTS.md` | DTO, validation, session data ও persistence decision |
| 03 | `03-CHATBOT-API-ROUTES.md` | Endpoint, request/response, error mapping |
| 04 | `04-CHATBOT-AI-PROVIDER-INTEGRATION.md` | Provider adapter, config ও env |
| 05 | `05-CHATBOT-PROMPT-AND-RESPONSE-RULES.md` | Prompt, bilingual response, medical content policy |
| 06 | `06-CHATBOT-SAFETY-AND-SECURITY.md` | Public endpoint security, privacy, abuse/cost controls |
| 07 | `07-CHATBOT-SERVICE-FLOW-AND-FOLDER-MAP.md` | Backend/frontend file map ও request lifecycle |
| 08 | `08-CHATBOT-ERRORS-LOGGING-AND-OPERATIONS.md` | Errors, logs, monitoring ও runbook |
| 09 | `09-CHATBOT-IMPLEMENTATION-AND-TEST-GUIDE.md` | Step order, tests ও acceptance gate |

## 3. Source of truth — একই তথ্য দুই জায়গায় নয়

| বিষয় | একমাত্র authoritative file |
|---|---|
| Setup/dependencies/environment | 01 |
| Architecture/folder structure/request flow | 02 |
| MongoDB operators/query/index performance | 03 |
| Donor collections ও donor API/dashboard | 04 |
| Volunteer dashboard/permission/workflow | 05 |
| Admin dashboard/permission/workflow | 06 |
| Shared/other collections | 07 |
| কাজের order ও completion tracking | 08 |

কোনো field, endpoint বা permission বদলালে তার authoritative file update করবে; সংশ্লিষ্ট অন্য file-এ শুধু reference/update note থাকবে।

## 4. Coding শুরু করার আগে fixed decisions

- [ ] Repository আলাদা: `pulsaid-server`।
- [ ] Express 5 + TypeScript + MongoDB native driver; Mongoose নয়।
- [ ] Better Auth backend Express-এ একবারই configure হবে; Next.js শুধু client।
- [ ] Exactly 3 roles: `admin`, `volunteer`, `donor`।
- [ ] Better Auth user ID string; domain `_id` ObjectId।
- [ ] `userProfiles` role/status-এর application source of truth।
- [ ] Public registration-এ role input নেই; server donor assign করবে।
- [ ] Blocked account protected write করতে পারবে না।
- [ ] Public donor search consent-safe; default result নয়।
- [ ] Donation request accept atomic হবে।
- [ ] Payment provider verification ছাড়া funding success নয়।
- [ ] Chatbot-এর UI Stitch-এ approved; backend AI provider final করার আগে provider/privacy/cost review আবশ্যক।
- [ ] Chatbot transcript current scope-এ sessionStorage-only; backend transcript collection নেই।

## 5. Exact implementation order

প্রতিটি step শেষ না হলে পরের dependent step শুরু করবে না।

| Step | কী কাজ | আগে যা লাগবে | Complete হলে কী verify হবে |
|---:|---|---|---|
| 01 | Repository, npm, TypeScript, scripts, env | File 01 | clean install/build/typecheck |
| 02 | Express app/server, health, error response | Step 01 + File 02 | live/ready, 404, error envelope |
| 03 | Logger, request ID, CORS, Helmet, rate limit | Step 02 | middleware/security tests |
| 04 | MongoClient, collections accessor, connection lifecycle | Step 01 + File 02 | connect/close/readiness |
| 05 | All agreed collection types, validators, indexes | File 03–07 | repeatable index/validator script |
| 06 | Better Auth + MongoDB adapter | Step 04 | register/login/session/logout |
| 07 | JWT issue/verify + current profile role/status lookup | Step 06 | valid/invalid/expired/blocked token tests |
| 08 | Shared Zod validation, pagination, error mapping | Steps 02–07 | invalid input and response tests |
| 09 | User profile + donor registration/profile | File 04 | donor profile ownership tests |
| 10 | Donor search + availability | Steps 05, 07–09 | consent/location search tests |
| 11 | Donation request CRUD + state rules | Steps 05, 07–09 | own-scope CRUD + state tests |
| 12 | Donation accept/history | Step 11 | concurrent accept test |
| 13 | Volunteer dashboard, request status, camps/notices | Files 05, 07 | role/action/ownership tests |
| 14 | Messages + reports | File 07 | participant/reviewer access tests |
| 15 | Admin users/requests/moderation | File 06 | role/status/last-admin/audit tests |
| 16 | Payment + funding | File 07 + selected gateway | verified callback/idempotency tests |
| 17 | Notifications + analytics | Files 05–07 | user scope + aggregate correctness |
| 18 | Chatbot AI module | Core API/auth/security stable + chatbot docs 01–09 + provider/clinical review | bilingual API, safety, cost & privacy tests |
| 19 | Integration, deployment hardening, README | সব module | full acceptance checklist |

## 6. প্রতিটি feature implement করার একই mini-flow

1. সংশ্লিষ্ট module document পড়বে।
2. Role/permission ও business rule confirm করবে।
3. Collection schema ও index confirm করবে।
4. Zod validation লিখবে।
5. Repository query লিখবে—owner scope, projection, pagination সহ।
6. Service business logic/state transition লিখবে।
7. Controller ও route connect করবে।
8. Unit, integration, permission ও failure test লিখবে।
9. README/API notes update করবে।
10. কাজ complete হলে meaningful commit করবে।

## 7. Backend folder creation order

একবারে সব folder/file খালি তৈরি করবে না। কাজ অনুযায়ী তৈরি করবে:

1. Root config: `app.ts`, `server.ts`, `config/`, `db/`, `middleware/`, `routes/`।
2. Shared types/errors/utils।
3. `users/`, `uploads/` ও `donors/`।
4. `donation-requests/`, `donations/`, `availability/`।
5. `blood-camps/`, `announcements/`।
6. `messages/`, `reports/`।
7. `fundings/`, `payments/`, `notifications/`, `analytics/`।
8. Core modules stable হলে `chatbot/` — dedicated ৯টি chatbot doc অনুসারে।
9. Tests ও scripts প্রতিটি ধাপের সঙ্গে তৈরি হবে।

## 8. Minimum test gates

- Authentication: register/login/logout/session/JWT expiry।
- Authorization: 3 roles, blocked status, ownership, field allow-list।
- Privacy: public donor search, private request detail, messages।
- Database: unique index, pagination, projection, query plan।
- Concurrency: one request accepted once; payment callback idempotent।
- Workflow: pending → inprogress → done/canceled; invalid transition rejected।
- Admin: role update, block/unblock, last active admin protection, audit record।
- Payment: invalid signature, replay, timeout, failed provider response।

## 9. Assignment commit plan

Assignment অনুযায়ী minimum **12 meaningful server commits** রাখতে হবে। নিচের sequence practical; empty বা artificial commit নয়।

1. `chore(server): initialize Express TypeScript project`
2. `chore(server): configure environment and scripts`
3. `feat(server): add MongoDB connection and collection access`
4. `feat(server): add database indexes and validators`
5. `feat(auth): integrate Better Auth with MongoDB`
6. `feat(auth): add JWT verification and user context`
7. `feat(auth): enforce role and account status permissions`
8. `feat(users): add profile and account management`
9. `feat(donors): add donor search and availability`
10. `feat(requests): add donation request lifecycle`
11. `feat(donations): add donor commitment and history`
12. `feat(volunteer): add dashboard, camps and announcements`
13. `feat(admin): add user and request management`
14. `feat(messages): add participant messaging and reports`
15. `feat(payments): add verified funding flow`
16. `feat(server): add notifications and analytics`
17. `feat(chatbot): add bilingual AI assistant API and safety controls`
18. `test(server): add API and security coverage`
19. `chore(server): prepare production deployment and README`

## 10. Backend final completion checklist

### Setup/quality
- [ ] README: project name, purpose, live API URL, key features, packages, setup instructions।
- [ ] `.env.example` keys only; no real secrets।
- [ ] Build, typecheck, lint, tests pass।
- [ ] Production CORS, health, graceful shutdown correct।

### Features/security
- [ ] Better Auth only auth authority; no custom parallel auth।
- [ ] Exactly three roles enforced server-side।
- [ ] Donor search, requests, availability and donation history complete।
- [ ] Volunteer dashboard, request status, camps, announcements, messages/reports complete।
- [ ] Admin dashboard, user/request management and moderation complete।
- [ ] Funding/payment verified server-side।
- [ ] All collections indexed according to real query patterns।
- [ ] No private donor, message, auth or payment data leak।
- [ ] At least 12 meaningful server commits।

### Deployment
- [ ] Production MongoDB URI and secrets configured securely।
- [ ] Frontend origin/CORS/Better Auth trusted origin match।
- [ ] HTTPS and JWT verification work after deploy।
- [ ] No CORS/404/504 on deployed API routes।
- [ ] Health/live and health/ready work।

## 11. Frontend শুরু করার gate

Backend-এর core API contract ও auth flow stable না হওয়া পর্যন্ত frontend API integration শুরু করবে না। তবে Stitch design অনুযায়ী frontend static UI আলাদা branch-এ তৈরি করা যেতে পারে—API response contract ready হওয়ার পরে data connect করবে। Frontend documentation হবে আলাদা ২৬টি file; backend-এর folder বা commit history-এর সঙ্গে মেশানো হবে না।

**শেষ নিয়ম:** কাজের সময় কোনো বিষয় অস্পষ্ট হলে আগে এই Master Guide-এর source-of-truth table দেখবে; একই নিয়ম একাধিক file-এ খুঁজে আলাদা সিদ্ধান্ত নেবে না।


## 9. Simplicity gate (সব module-এর জন্য)

- Existing project middleware, logger, validation ও error envelope reuse করবে।
- নতুন collection/queue/cache/worker/provider abstraction শুধু approved requirement থাকলে।
- প্রয়োজন ছাড়া interface, class, factory, repository বা extra config নয়।
- Function এক কাজ করবে; ছোট function শুধু readability বা reuse বাড়ালে।
- একই data/permission/state rule একাধিক জায়গায় copy নয়; authoritative backend rule এক জায়গায়।
- Implementation শেষে unused file, dead code, duplicate state ও unnecessary dependency বাদ দিতে হবে।
