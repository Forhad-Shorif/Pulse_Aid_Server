# 07 — Shared ও Other Collections Design

**কাজ:** Donor/Volunteer/Admin module-এ বিস্তারিতভাবে বর্ণিত collection-এর বাইরে shared infrastructure ও cross-role data-এর structure নির্ধারণ।  
**এই ফাইলের collection:** Better Auth-managed collections, `personalDetails`, `messageThreads`, `messages`, `reports`, `reportAssignments`, `paymentTransactions`, `fundings`, `notifications`, `auditLogs`, `districts`, `upazilas`।

## 1. Collection inventory

| Collection | কে manage করবে | কেন লাগবে |
|---|---|---|
| `user`, `session`, `account`, `verification` | Better Auth | Authentication/session |
| `personalDetails` | Users module | অতিরিক্ত personal details; owner-only |
| `messageThreads` | Messages module | Conversation participant ও inbox metadata |
| `messages` | Messages module | Thread-এর message content |
| `reports` | Reports module | User-submitted complaint/report |
| `reportAssignments` | Reports module | Volunteer reviewer assignment; প্রয়োজন হলে |
| `paymentTransactions` | Payments module | Gateway transaction lifecycle |
| `fundings` | Funding module | Verified contribution ledger |
| `notifications` | Notifications module | Per-user in-app notice/read state |
| `auditLogs` | Shared security layer | Admin/security action history |
| `districts`, `upazilas` | Reference data | Bangladesh location validation |

## 2. Better Auth managed collections

Better Auth adapter configured collection name/version অনুযায়ী actual schema manage করবে। Conceptual collections:

| Collection | কাজ |
|---|---|
| `user` | Auth identity, name, email, image |
| `session` | Session lifecycle/expiry |
| `account` | Credential/provider account linkage |
| `verification` | Better Auth verification flow data |

**নিয়ম:**
- এগুলো application module দিয়ে manually create/update করা হবে না।
- Password hash, credential, session token নিজের collection-এ duplicate নয়।
- Application API দিয়ে raw auth collection expose নয়।
- Actual collection naming ও adapter mapping setup phase-এ Better Auth installed version অনুযায়ী pin করবে।
- `userProfiles.userId` Better Auth user ID string reference করবে।

## 3. `personalDetails` — অতিরিক্ত ব্যক্তিগত তথ্য

Stitch-এর Add/Edit Personal Details form-এ profession, workplace/institution, date of birth, gender, emergency contact, present address, permanent address ও short bio আছে। এগুলো `userProfiles`-এ মেশানো হবে না; আলাদা owner-only collection-এ থাকবে।

```ts
interface PersonalDetails {
  _id: ObjectId;
  userId: string;
  profession: string | null;
  workplace: string | null;
  dateOfBirth: Date | null;
  gender: "male" | "female" | "other" | null;
  emergencyContact: string | null;
  presentAddress: string | null;
  permanentAddress: string | null;
  bio: string | null;
  createdAt: Date;
  updatedAt: Date;
}
```

Index: `db.personalDetails.createIndex({ userId: 1 }, { unique: true })`।

- Donor নিজের তথ্য read/update করবে। অন্য user, Volunteer বা Admin default-এ read করবে না।
- NID/Student ID field Stitch-এ optional; কোনো verified workflow/retention policy অনুমোদিত না হওয়া পর্যন্ত backend-এ raw ID collect/store করবে না।
- Profile page-এর Last Donation Date `donations` collection-এর সর্বশেষ completed record থেকে derive হবে; duplicate field store নয়।
- Privacy & Verification information page static content হতে পারে; “Request Verification” Volunteer Desk-এ `verification_request` category message খুলবে। আলাদা verification collection এখন প্রয়োজন নেই।

## 4. `messageThreads` ও `messages`

Stitch-এ Donor Messages, Volunteer Messages, Admin Messages আছে। Donor-এর message target Volunteer Desk; volunteer participant হিসেবে reply করবে; প্রয়োজন হলে Admin escalation হবে।

### `messageThreads`

```ts
interface MessageThread {
  _id: ObjectId;
  participantIds: string[];
  subject: string;
  category: "general_help" | "volunteer_request" | "camp" | "report_escalation" | "verification_request" | "admin_support";
  relatedResource: { type: string; id: ObjectId } | null;
  status: "open" | "closed";
  lastMessageAt: Date;
  createdAt: Date;
  updatedAt: Date;
}
```

### `messages`

```ts
interface Message {
  _id: ObjectId;
  threadId: ObjectId;
  senderUserId: string;
  body: string;
  readBy: { userId: string; readAt: Date }[];
  createdAt: Date;
}
```

Indexes:

```js
db.messageThreads.createIndex({ participantIds: 1, lastMessageAt: -1 });
db.messages.createIndex({ threadId: 1, createdAt: 1 });
```

Rules:
- Thread-এর participant ছাড়া কেউ message read/send করতে পারবে না।
- Participant membership query/service-এ check হবে।
- Message body length limit থাকবে; HTML/script raw render নয়।
- Donor direct Admin messaging নয়; Volunteer Desk routing।
- Admin moderation access explicit policy ও audit ছাড়া নয়।
- Read state per user; অন্য participant-এর read state overwrite নয়।

## 5. `reports` ও `reportAssignments`

### `reports`

```ts
interface Report {
  _id: ObjectId;
  reporterUserId: string;
  targetType: "user" | "donationRequest" | "bloodCamp" | "announcement" | "message";
  targetId: string;
  category: "misleading_information" | "abuse" | "safety" | "spam" | "other";
  details: string;
  status: "submitted" | "under_review" | "escalated" | "resolved" | "dismissed";
  assignedVolunteerId: string | null;
  createdAt: Date;
  updatedAt: Date;
  resolvedAt: Date | null;
}
```

### `reportAssignments` — প্রয়োজন হলে

```ts
interface ReportAssignment {
  _id: ObjectId;
  reportId: ObjectId;
  volunteerUserId: string;
  assignedByUserId: string;
  status: "assigned" | "completed" | "reassigned";
  assignedAt: Date;
  completedAt: Date | null;
}
```

`reportAssignments` আলাদা collection কেবল তখনই create হবে, যখন একাধিক reviewer/assignment history সত্যিই দরকার হয়। Simple MVP-তে `reports.assignedVolunteerId` রাখলেই হবে; দুই পদ্ধতি একসঙ্গে নয়।

Indexes:

```js
db.reports.createIndex({ reporterUserId: 1, createdAt: -1 });
db.reports.createIndex({ status: 1, createdAt: -1 });
db.reports.createIndex({ assignedVolunteerId: 1, status: 1, createdAt: -1 });
```

Rules:
- Reporter নিজের report ও status দেখতে পারবে।
- Volunteer assigned/authorized report review করবে।
- Admin moderation ও escalation manage করবে।
- Reporter নিজে report resolve/dismiss করতে পারবে না।
- Sensitive details public response-এ নয়।

## 6. `paymentTransactions`

```ts
interface PaymentTransaction {
  _id: ObjectId;
  userId: string;
  provider: "sslcommerz" | "stripe";
  providerTransactionId: string;
  amountPoisha: number;
  currency: "BDT";
  status: "initiated" | "pending" | "successful" | "failed" | "canceled" | "refunded";
  verifiedAt: Date | null;
  providerReference: string | null;
  createdAt: Date;
  updatedAt: Date;
}
```

Indexes:

```js
db.paymentTransactions.createIndex({ provider: 1, providerTransactionId: 1 }, { unique: true });
db.paymentTransactions.createIndex({ userId: 1, createdAt: -1 });
```

Rules:
- Frontend success URL দেখে payment successful mark নয়।
- Provider callback signature/server verification বাধ্যতামূলক।
- Callback retry হলে idempotent হবে।
- Card number, CVV, raw secret বা unnecessary provider payload store নয়।
- Amount integer poisha; client amount সরাসরি trust নয়—server checkout amount validate করবে।
- SSLCommerz/Stripe দুটো UI-তে থাকলে বাস্তবে দুটো provider integration implement ও test করতে হবে; assignment scope/সময় অনুযায়ী একটি gateway first release-এ select করা যেতে পারে।

## 7. `fundings` — verified ledger

```ts
interface Funding {
  _id: ObjectId;
  userId: string;
  paymentTransactionId: ObjectId;
  amountPoisha: number;
  currency: "BDT";
  status: "successful" | "refunded";
  createdAt: Date;
}
```

Indexes:

```js
db.fundings.createIndex({ userId: 1, createdAt: -1 });
db.fundings.createIndex({ paymentTransactionId: 1 }, { unique: true });
db.fundings.createIndex({ status: 1, createdAt: -1 });
```

- Successful verified payment-এর পর একবারই funding ledger entry হবে।
- Duplicate webhook duplicate funding তৈরি করতে পারবে না।
- Donor নিজের funding history; Admin all/summary; Volunteer শুধু dashboard-approved aggregate।
- Total funds `status: successful` এবং refund adjustment rule অনুযায়ী aggregate হবে।

## 8. `notifications`

```ts
interface Notification {
  _id: ObjectId;
  userId: string;
  type: string;
  title: string;
  body: string;
  resource: { type: string; id: ObjectId } | null;
  readAt: Date | null;
  createdAt: Date;
}
```

Index:

```js
db.notifications.createIndex({ userId: 1, readAt: 1, createdAt: -1 });
```

প্রতিটি read/update query-তে `userId = currentUserId` থাকবে। অন্য user-এর notification ID অনুমান করেও access সম্ভব হবে না।

## 9. `auditLogs`

```ts
interface AuditLog {
  _id: ObjectId;
  actorUserId: string;
  action: string;
  targetType: string;
  targetId: string;
  metadata: Record<string, unknown>;
  requestId: string;
  createdAt: Date;
}
```

Index:

```js
db.auditLogs.createIndex({ actorUserId: 1, createdAt: -1 });
db.auditLogs.createIndex({ targetType: 1, targetId: 1, createdAt: -1 });
```

Append-only; normal update/delete API থাকবে না। Password, token, secret, full payment payload বা অপ্রয়োজনীয় personal/health data metadata-তে রাখা যাবে না।

## 10. `districts` ও `upazilas`

Bangladesh geocode dataset থেকে seed করা reference data।

```ts
interface District { _id: ObjectId; name: string; slug: string; }
interface Upazila { _id: ObjectId; districtSlug: string; name: string; slug: string; }
```

- Dataset-এর source ও imported version README/seed script-এ লিখবে।
- Frontend-এর static list এবং database list—দুইটি আলাদা truth source নয়।
- District/upazila relation server validate করবে।
- Public read; maintenance script/admin-only update।

## 11. Collection relationship

```mermaid
erDiagram
  AUTH_USER ||--|| USER_PROFILE : owns
  AUTH_USER ||--|| PERSONAL_DETAILS : owns
  AUTH_USER ||--o{ MESSAGE_THREAD : participates
  MESSAGE_THREAD ||--o{ MESSAGE : contains
  AUTH_USER ||--o{ REPORT : submits
  REPORT ||--o| REPORT_ASSIGNMENT : assigned
  AUTH_USER ||--o{ PAYMENT_TRANSACTION : pays
  PAYMENT_TRANSACTION ||--o| FUNDING : creates
  AUTH_USER ||--o{ NOTIFICATION : receives
  AUTH_USER ||--o{ AUDIT_LOG : performs
  DISTRICT ||--o{ UPAZILA : contains
```

## 12. Shared collection security matrix

| Collection | Donor | Volunteer | Admin |
|---|---|---|---|
| Better Auth collections | Own auth flow only | Own auth flow only | Raw access নয় |
| `personalDetails` | Own only | No | No by default |
| Messages | Participant | Participant/assigned | Explicit moderation scope |
| Reports | Own submit/read | Assigned review | Full moderation |
| Payments | Own safe status | No direct record access | Safe operational fields |
| Fundings | Own history | Aggregate only | All/aggregate |
| Notifications | Own only | Own only | Own only/system process |
| Audit logs | No | No | Authorized read |
| District/upazila | Read | Read | Controlled maintenance |

## 13. Shared module API contract

| Method | Endpoint | Access | কাজ |
|---|---|---|---|
| GET | `/messages/threads` | JWT | নিজের participant thread list |
| POST | `/messages/threads` | JWT | Volunteer Desk/approved target-এ thread শুরু |
| GET | `/messages/threads/:id` | Participant JWT | Thread details |
| GET | `/messages/threads/:id/messages` | Participant JWT | Paginated message history |
| POST | `/messages/threads/:id/messages` | Participant JWT | Message send |
| POST | `/reports` | JWT | Report submit |
| GET | `/reports/my` | JWT | নিজের report history |
| GET | `/reports/queue` | Assigned volunteer/Admin JWT | Review queue |
| PATCH | `/reports/:id/review` | Assigned volunteer/Admin JWT | Review/resolve/escalate |
| GET | `/notifications` | JWT | নিজের notification list |
| PATCH | `/notifications/:id/read` | Owner JWT | নিজের notification read mark |
| POST | `/payments/checkout` | Active JWT | Server-calculated amount দিয়ে checkout create |
| POST | `/payments/webhook/:provider` | Provider signature | Verify callback; user JWT নয় |
| GET | `/fundings/my` | JWT | নিজের verified funding history |
| GET | `/fundings/summary` | Admin/approved Volunteer | Aggregate only |

Webhook-এ provider signature, amount, currency, transaction reference ও idempotency check হবে। Frontend redirect success payment confirmation নয়।

## 14. Chatbot data boundary

Stitch export-এ chatbot UI আছে। Current approved behaviour অনুযায়ী transcript browser-এর sessionStorage-এ থাকবে; backend-এ `chatConversations` বা `chatMessages` collection নেই। Chatbot request stateless হবে; bounded recent history প্রতিটি request-এর সঙ্গে পাঠানো হবে এবং server untrusted context হিসেবে validate করবে। Message/prompt/response logs-এ রাখা যাবে না।

Backend implementation-এর source of truth: `01-CHATBOT-ARCHITECTURE.md` থেকে `09-CHATBOT-IMPLEMENTATION-AND-TEST-GUIDE.md`। এই module-এর জন্য provider-agnostic adapter, public rate-limited endpoint ও medical safety policy নির্ধারিত। Provider নির্বাচন আলাদা approval ছাড়া নয়।

## 15. Implemented shared collections (contact, reviews, camp interests, soft delete)

| Collection | Purpose | Key rules |
|---|---|---|
| `contactMessages` | Home-page contact form queue | Public `POST /contact-messages` (rate limited 5/10min); volunteer/admin list/review/soft delete; `status: new/reviewed`, `deletedAt/deletedByUserId` |
| `reviews` | Moderated community reviews | Public `POST /reviews` (pending, rate limited); public `GET /reviews?page=&limit=&role=` returns paginated approved only with `totalPages`/`averageRating` meta; volunteer/admin moderation via `GET /reviews/queue` + `PATCH /reviews/:id/status` (admin `/admin/reviews` routes preserved) with audit log |
| `Camp_Interests` | Donor interest in published camps | Unique `(campId, donorUserId)`; public list includes count + viewer flag; donor `POST/DELETE /blood-camps/:id/interest` idempotent |
| `Message_Threads` / `Message` | Conversation + messages | Optional `deletedAt/deletedByUserId`; own-message sender-only delete; thread delete soft-deletes thread + messages; DTO `canDelete` computed server-side |

**পরের ফাইল:** `08-BACKEND-MASTER-GUIDE.md`।
