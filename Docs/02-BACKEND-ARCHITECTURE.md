# 02 — Complete Backend Architecture, Flow ও Structure

**Project:** PulseAid  
**কাজ:** পুরো backend কীভাবে চলবে, কোন layer কী করবে, request কোথা দিয়ে যাবে, কোন module কার দায়িত্বে থাকবে—এক জায়গায় বোঝানো।

## 1. Architecture এক নজরে

PulseAid হবে একটি **Modular Monolith**। একটিই Express application ও একটিই MongoDB database থাকবে; feature অনুযায়ী code module-এ ভাগ থাকবে। এখন microservice, event bus বা আলাদা server প্রয়োজন নেই।

```mermaid
flowchart TB
  FE[Next.js Frontend] -->|Better Auth client| AUTH[Express + Better Auth]
  FE -->|Bearer JWT| API[Express /api/v1]
  AUTH --> DB[(MongoDB)]
  API --> MW[Auth + Role + Validation]
  MW --> MOD[Feature Modules]
  MOD --> REPO[Repositories]
  REPO --> DB
  MOD --> EXT[ImageBB / Payment Gateway]
```

### Auth-এর একটিই authority

- Better Auth শুধু Express backend-এ configure ও mount হবে।
- Next.js-এ Better Auth client থাকবে; সেখানে দ্বিতীয় Better Auth server/config থাকবে না।
- Better Auth registration, password verification, session এবং JWT issuance পরিচালনা করবে।
- `/api/v1/*` protected route-এ frontend Better Auth-issued JWT পাঠাবে।
- Express JWT signature/issuer/audience/expiry যাচাই করবে।
- API current role/status `userProfiles` থেকে যাচাই করবে; browser বা stale JWT role claim বিশ্বাস করবে না।
- Better Auth-এর internal `user/session/account/verification` collection-এ application CRUD endpoint থাকবে না।

> Frontend/backend আলাদা domain-এ deploy হলে cookie, CORS, trusted origin এবং JWT retrieval configuration একসঙ্গে test করতে হবে। Better Auth-এর version-specific setup coding phase-এ official docs থেকে স্থির হবে।

## 2. Request flow

```mermaid
flowchart TD
  A[HTTP Request] --> B[Request ID + Helmet + CORS]
  B --> C[Rate limit]
  C --> D[Route match]
  D --> E{Protected route?}
  E -->|Yes| F[Verify Better Auth JWT]
  E -->|No| H[Zod validation]
  F --> G[Load current role/status]
  G --> I[Role + ownership policy]
  I --> H
  H --> J[Controller]
  J --> K[Service: business rules]
  K --> L[(MongoDB collections)]
  L --> K
  K --> J
  J --> N[Standard response]
  D -->|Error| O[Central error handler]
  F -->|Error| O
  I -->|Error| O
  H -->|Error| O
  K -->|Error| O
```

**Layer-এর নিয়ম:**

| Layer | কী করবে | কী করবে না |
|---|---|---|
| Route | URL, HTTP method, middleware order | Business logic বা DB query |
| Middleware | JWT, role, account status, validation, rate limit | Feature workflow |
| Controller | Request পড়বে, service call, response পাঠাবে | Mongo query বা business rule |
| Service | Permission, workflow, state transition, orchestration | Express request/response |
| DB | MongoClient, collection access, indexes | Feature rules |

## 3. Backend folder → file structure

```text
pulsaid-server/
├── src/
│   ├── app.ts
│   ├── server.ts
│   ├── config/
│   │   ├── env.ts
│   │   ├── auth.ts
│   │   └── index.ts
│   ├── db/
│   │   ├── collections.ts
│   │   ├── indexes.ts
│   │   └── connect.ts
│   ├── middleware/
│   │   ├── authenticate.ts
│   │   ├── authorize.ts
│   │   ├── validate.ts
│   │   ├── rate-limit.ts
│   │   └── error-handler.ts
│   ├── modules/
│   │   ├── users/
│   │   ├── uploads/
│   │   ├── donors/
│   │   ├── donation-requests/
│   │   │   ├── donation-request.routes.ts
│   │   │   ├── donation-request.controller.ts
│   │   │   ├── donation-request.service.ts
│   │   │   ├── donation-request.validation.ts
│   │   │   └── donation-request.types.ts
│   │   ├── donations/
│   │   ├── availability/
│   │   ├── blood-camps/
│   │   ├── announcements/
│   │   ├── messages/
│   │   ├── reports/
│   │   ├── fundings/
│   │   ├── payments/
│   │   ├── notifications/
│   │   ├── analytics/
│   │   └── chatbot/
│   ├── routes/
│   │   └── index.ts
│   ├── lib/
│   │   ├── errors/
│   │   └── http/
│   ├── types/
│   │   ├── express.d.ts
│   │   └── index.ts
│   └── utils/
│       ├── async-handler.ts
│       ├── pagination.ts
│       └── date-time.ts
├── tests/
│   ├── unit/
│   ├── integration/
│   └── fixtures/
├── scripts/
│   ├── create-admin.ts
│   ├── seed-reference-data.ts
│   └── ensure-indexes.ts
├── .env.example
├── .env
├── .gitignore
├── package.json
├── package-lock.json
├── tsconfig.json
└── README.md
```

কোনো module-এর কাজ শুরু না হলে তার folder আগেভাগে তৈরি করার প্রয়োজন নেই। Chatbot-এর dedicated specification এখন `01–09-CHATBOT-*.md` ফাইলে; core modules stable হওয়ার পর implementation হবে।

## 4. Feature module-এর ভিতরের structure

প্রয়োজন হলে এই pattern ব্যবহার করবে; ছোট module-এ অপ্রয়োজনীয় file তৈরি করবে না।

```text
modules/donation-requests/
├── donation-request.routes.ts
├── donation-request.controller.ts
├── donation-request.service.ts
├── donation-request.validation.ts
└── donation-request.types.ts
```

| File | দায়িত্ব |
|---|---|
| `*.routes.ts` | endpoint ও middleware sequence |
| `*.controller.ts` | HTTP input/output |
| `*.service.ts` | business rule ও permission |
| `*.validation.ts` | Zod schema |
| `*.types.ts` | module-এর type/interface |

## 5. Module ownership map

| Module | প্রধান দায়িত্ব | Dashboard/consumer |
|---|---|---|
| `users` | profile, role, account status | Donor, Volunteer, Admin |
| `uploads` | avatar upload validation ও ImageBB integration | Registration/Profile |
| `donors` | donor search ও safe profile projection | Public, Donor |
| `donation-requests` | request create/list/edit/status | Donor, Volunteer, Admin |
| `donations` | donor commitment ও donation history | Donor, Volunteer, Admin |
| `availability` | donor opt-in availability post | Donor, Public search |
| `blood-camps` | camp create/manage/publish | Volunteer, Donor, Admin moderation |
| `announcements` | important notice publish/manage | Volunteer, Donor, Admin moderation |
| `messages` | participant-based inbox/thread | তিন role, permission অনুযায়ী |
| `reports` | report submit/review/moderate | Donor, Volunteer, Admin |
| `fundings` | verified funding ledger ও summary | Donor, Volunteer summary, Admin |
| `payments` | gateway checkout/webhook verification | Donor/User, Admin oversight |
| `notifications` | user-scoped notification | তিন role |
| `analytics` | dashboard KPI/chart aggregation | Volunteer, Admin |

## 6. API route map

সব application API `/api/v1` দিয়ে শুরু হবে। Better Auth তার নিজস্ব configured auth base path-এ থাকবে; সেটি নিচের feature routes-এর অংশ নয়।

```text
/api/v1
├── /users
├── /uploads/avatar
├── /donors/search
├── /requests
├── /donations
├── /availability
├── /blood-camps
├── /announcements
├── /messages
├── /reports
├── /fundings
├── /payments
├── /notifications
└── /analytics
```

প্রতিটি endpoint-এর role ও method `04`, `05`, `06`, `07` নম্বর ফাইলে থাকবে। একই endpoint একাধিক ফাইলে আলাদা করে সংজ্ঞায়িত করা হবে না।

## 7. Data relationship overview

```mermaid
erDiagram
  AUTH_USER ||--|| USER_PROFILE : profile
  AUTH_USER ||--o{ DONATION_REQUEST : creates
  AUTH_USER ||--o{ DONOR_AVAILABILITY : posts
  AUTH_USER ||--o{ DONATION : commits
  DONATION_REQUEST ||--o{ DONATION : has
  AUTH_USER ||--o{ BLOOD_CAMP : creates
  AUTH_USER ||--o{ ANNOUNCEMENT : creates
  MESSAGE_THREAD ||--o{ MESSAGE : contains
  PAYMENT_TRANSACTION ||--o| FUNDING : settles
  AUTH_USER ||--o{ NOTIFICATION : receives
  AUTH_USER ||--o{ REPORT : submits
```

## 8. Shared data and ID rules

- Better Auth user ID: `string` হিসেবে application collection-এ রাখা হবে (`userId`, `requesterUserId`, `donorUserId`)।
- Application document `_id`: MongoDB `ObjectId`।
- Application document-এর reference field-এ domain `_id` হলে `ObjectId` ব্যবহার হবে (`requestId`, `threadId`)।
- User ID-কে `ObjectId` বানানো যাবে না, যদি Better Auth ID string হয়।
- Date/time BSON `Date` হিসেবে UTC-তে থাকবে; Bangladesh display `Asia/Dhaka`।
- Money integer poisha-তে থাকবে; যেমন ৳500 = `50000` poisha।
- Role ঠিক তিনটি: `admin`, `volunteer`, `donor`।

## 9. Error response standard

Success ও error response একই envelope convention অনুসরণ করবে।

```json
{
  "success": true,
  "message": "Request completed",
  "data": {},
  "meta": null
}
```

```json
{
  "success": false,
  "message": "You are not allowed to perform this action",
  "error": { "code": "FORBIDDEN" }
}
```

| HTTP | ব্যবহার |
|---|---|
| 400 | Invalid input |
| 401 | Missing/invalid authentication |
| 403 | Role/action permission নেই বা account blocked |
| 404 | Resource পাওয়া যায়নি বা owner scope-এর বাইরে |
| 409 | Duplicate/conflict/state transition conflict |
| 422 | Valid format হলেও business rule fail |
| 429 | Rate limit exceeded |
| 500 | Unexpected server error |

Production response-এ stack trace বা database error detail যাবে না।

## 10. Implementation boundaries

- Cross-module কাজ service interface দিয়ে হবে; অন্য module-এর repository সরাসরি import নয়।
- Query filter server তৈরি করবে; client raw MongoDB filter পাঠাতে পারবে না।
- Public donor search-এ explicit availability/contact consent ছাড়া private phone/email ফেরত যাবে না।
- Payment success কেবল verified provider callback/server verification-এর পর।
- Donation request accept হবে atomic update দিয়ে, যাতে একই request একাধিক donor একসঙ্গে accept করতে না পারে।
- Admin role/status পরিবর্তন audit হবে; last admin self-lockout ঠেকাতে হবে।

**পরের ফাইল:** `03-MONGODB-QUERY-GUIDE.md` থেকে query ও index pattern বুঝে collection implement করবে।


## 9. Keep backend implementation simple

- Module-এ route, controller, service ও validation আলাদা রাখবে যেখানে দায়িত্ব বাস্তবে আলাদা; অকারণে repository/factory/manager layer নয়।
- একবার ব্যবহার হওয়া ছোট logic-এর জন্য নতুন abstraction/file নয়।
- Chatbot-এর জন্য নতুন MongoDB collection, queue, Redis, WebSocket বা transcript persistence নেই।
- Request validation route boundary-তে; business/safety decision service-এ; controller শুধু HTTP input/output handle করবে।
- Error handling existing global middleware অনুসরণ করবে; chatbot-specific duplicate error framework নয়।



