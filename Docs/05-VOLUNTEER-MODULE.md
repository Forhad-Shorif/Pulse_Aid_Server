# 05 — Volunteer Module, Dashboard ও Data Flow

**Scope:** Volunteer dashboard, all donation requests, status workflow, blood camp, important announcements, messages এবং report verification।  
**মূল নিয়ম:** Volunteer operational কাজ করবে; user role/status management বা Admin-only ক্ষমতা পাবে না।

## 1. Volunteer dashboard-এ কী থাকবে

Stitch screen অনুযায়ী:

- Dashboard home — Admin-এর মতো welcome/stat overview: total donors, total funds, total blood requests; সঙ্গে request overview, pending-by-blood-group chart এবং Daily/Weekly/Monthly filter। Volunteer শুধু approved aggregate পাবে, payment ledger-এর individual record নয়।
- All Blood Donation Requests — সব request দেখা, status/blood group/search filter; অনুমোদিত status update only।
- Blood Camp Announcements — নিজের camp create/edit/delete/publish এবং posted/upcoming/completed view।
- Important Announcements — notice create/edit/publish এবং priority/category manage।
- Messages — Volunteer Desk inbox ও donor communication।
- Reports — donor-submitted report verify, dismiss অথবা Admin-এর কাছে পাঠানো।

## 2. Volunteer role rules

| কাজ | Volunteer |
|---|---|
| Dashboard aggregate | Yes |
| সব donation request দেখা/filter | Yes |
| Donation request status update | অনুমোদিত transition only |
| Request recipient/details edit/delete | No |
| User role/status change | No |
| নিজের blood camp create/edit | Yes |
| অন্য volunteer-এর camp edit | No; Admin moderation policy ছাড়া নয় |
| Important notice create/edit | Yes; policy অনুযায়ী |
| Messages | Assigned/authorized thread only |
| Donor reports review | Assigned queue / permitted workflow |
| Funding total | Dashboard summary only; individual payment/funding record নয় |
| Audit log access | No |

## 3. Volunteer API contract

| Method | Endpoint | Access | কাজ |
|---|---|---|---|
| GET | `/analytics/volunteer` | Volunteer JWT | Dashboard totals/chart data |
| GET | `/requests` | Volunteer JWT | সব operational request; filter/pagination |
| PATCH | `/requests/:id/status` | Volunteer JWT | অনুমোদিত status transition only |
| GET | `/blood-camps/mine` | Volunteer JWT | নিজের camp list |
| POST | `/blood-camps` | Active volunteer JWT | Camp create |
| PATCH | `/blood-camps/:id` | Owner volunteer JWT | Own camp edit |
| DELETE | `/blood-camps/:id` | Owner volunteer JWT | Own camp remove/unpublish |
| GET | `/blood-camps` | Public | Published camp list |
| GET | `/announcements/mine` | Volunteer JWT | নিজের notice list |
| POST | `/announcements` | Active volunteer JWT | Notice create |
| PATCH | `/announcements/:id` | Owner volunteer JWT | Own notice edit |
| DELETE | `/announcements/:id` | Owner volunteer JWT | Own notice remove/unpublish |
| GET | `/messages/threads` | Volunteer JWT | নিজের/assigned threads |
| POST | `/messages/threads` | Volunteer JWT | অনুমোদিত thread শুরু, যদি workflow প্রয়োজন হয় |
| GET | `/messages/threads/:id` | Participant JWT | Thread message history |
| POST | `/messages/threads/:id/messages` | Participant JWT | Reply/send |
| GET | `/reports/queue` | Volunteer JWT | Assigned/new report queue |
| PATCH | `/reports/:id/review` | Assigned volunteer JWT | Verify/dismiss/escalate |

Admin-এর জন্য আলাদা route/permission থাকবে; Volunteer endpoint দিয়ে admin action করা যাবে না।

## 4. Blood camp data

Collection: `bloodCamps`।

```ts
interface BloodCamp {
  _id: ObjectId;
  createdByUserId: string;
  title: string;
  district: string;
  venue: string; // hospital/venue + upazila/area
  priorityGroups: BloodGroup[] | "all";
  eventDate: Date;
  startTime: string;
  endTime: string;
  instructions: string | null;
  status: "draft" | "published" | "completed" | "canceled";
  createdAt: Date;
  updatedAt: Date;
}
```

Stitch form অনুযায়ী title, district, priority blood group, hospital/venue/upazila, date, start/end time, donor instructions থাকবে। Capacity/registration system design-এ নেই; user explicitly চাইলে পরে add হবে।

Indexes:

```js
db.bloodCamps.createIndex({ status: 1, eventDate: 1 });
db.bloodCamps.createIndex({ createdByUserId: 1, createdAt: -1 });
```

নিয়ম:
- Volunteer নিজের camp create/edit করবে।
- Public list-এ `published` camp only।
- Past event-এর state schedule/job না থাকলেও query/display-এ date অনুযায়ী completed দেখানো যায়; persistent status update প্রয়োজন হলে controlled update হবে।
- District ও date validate হবে; start time end time-এর আগে হবে।

## 5. Important announcement data

Collection: `announcements`।

```ts
interface Announcement {
  _id: ObjectId;
  createdByUserId: string;
  title: string;
  category: "emergency_alert" | "safety_guideline" | "hospital_notice" | "general_update";
  priority: "high" | "normal";
  body: string;
  audience: "all" | "donor" | "volunteer";
  status: "draft" | "published" | "archived";
  publishAt: Date;
  expiresAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}
```

Stitch form-এ title, category, priority ও details আছে। Audience এবং publish/expiry control backend policy-র জন্য; UI-তে না থাকলে default `all` এবং immediate publish হবে।

Indexes:

```js
db.announcements.createIndex({ status: 1, audience: 1, publishAt: -1 });
db.announcements.createIndex({ createdByUserId: 1, createdAt: -1 });
```

## 6. Donation request status workflow

Request-এর canonical status `donationRequests.status`:

```mermaid
stateDiagram-v2
  [*] --> pending
  pending --> inprogress: Donor accepts
  pending --> canceled: Owner/Admin cancels
  inprogress --> done: Authorized completion
  inprogress --> canceled: Authorized cancellation
  done --> [*]
  canceled --> [*]
```

Volunteer status change করার আগে service check করবে:
- authenticated role `volunteer`;
- account `active`;
- allowed transition;
- request current state expected state;
- update atomic conditional query দিয়ে।

Volunteer request-এর recipient, requester, hospital, date বা blood group edit/delete করতে পারবে না।

## 7. Dashboard query flow

```mermaid
flowchart TD
  A[Volunteer dashboard] --> B[Verify JWT + current role/status]
  B --> C[GET /analytics/volunteer]
  C --> D[Request totals + status counts]
  C --> E[Blood group breakdown]
  C --> F[Period trend: daily/weekly/monthly]
  G[All requests] --> H[Bounded filtered query]
  I[Camps / Notices] --> J[createdByUserId = current volunteer]
  K[Reports] --> L[assigned reviewer scope]
  M[Messages] --> N[participant scope]
```

Dashboard chart data aggregate pipeline-এ তৈরি হবে। Volunteer dashboard-এ assignment অনুযায়ী Admin-এর একই তিনটি high-level KPI থাকবে; role অনুযায়ী শুধু safe aggregate response দেওয়া হবে। Client পুরো collection download করে chart count করবে না। Daily/Weekly/Monthly filter-এর date range server validate করবে।

## 8. Security ও validation

- `createdByUserId` server auth context থেকে set হবে।
- Volunteer নিজের camp/notice ছাড়া edit/delete করতে পারবে না।
- Donor report review করতে volunteer assigned/authorized হতে হবে।
- Donor direct Admin message করতে পারবে না; donor UI Volunteer Desk target করবে।
- Volunteer কোনো user-কে admin/volunteer promote বা block করতে পারবে না।
- Message body ও report details length-limited, validated এবং output escaped হবে।
- Report attachment feature Stitch screen-এ নেই; file upload workflow অনুমান করে যোগ করা হবে না।

## 9. Volunteer module test checklist

- [ ] Donor JWT দিয়ে volunteer route access করলে 403।
- [ ] Blocked volunteer write করতে পারে না।
- [ ] Volunteer সব request দেখতে পারে, কিন্তু request content edit/delete পারে না।
- [ ] Invalid status transition reject হয়।
- [ ] Camp/notice অন্য volunteer edit করতে পারে না।
- [ ] Public API draft/archived camp/notice দেখায় না।
- [ ] Report review assignment scope মানে।
- [ ] Messages participant-only।
- [ ] Chart date range ও aggregation bounded।

**পরের ফাইল:** `06-ADMIN-MODULE.md`।
