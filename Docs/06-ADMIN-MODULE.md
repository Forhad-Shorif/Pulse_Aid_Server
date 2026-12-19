# 06 — Admin Module, Dashboard ও Management Flow

**Scope:** Admin dashboard, users management, donation request management, reports moderation, message oversight এবং platform analytics।

## 1. Admin dashboard-এ কী থাকবে

Stitch screen অনুযায়ী:
- Dashboard home — request overview, daily/weekly/monthly chart, pending by blood group, urgent pending triage।
- All Users — All/Active/Blocked filter, role filter, name/email search, pagination, block/unblock, role update।
- All Blood Donation Requests — All/Pending/In Progress/Done/Canceled filter, blood group/search, view/manage/delete confirmation।
- Messages — volunteer role upgrade request, camp/funding-related communication ও admin inbox।
- Reports — report moderation queue এবং review action।

Admin dashboard-এ assignment-এর required KPI: total donors, total funds, total blood requests। Stitch-এর chart/triage view-ও থাকবে।

## 2. Admin permissions

| কাজ | Admin |
|---|---|
| Platform dashboard/analytics | Yes |
| সব user list/search/filter | Yes |
| User block/unblock | Yes |
| Donor → Volunteer/Admin role change | Yes, guarded |
| নিজের/অন্যের profile management | Policy অনুযায়ী |
| সব donation request list/manage | Yes |
| Request remove/cancel | Yes, audited |
| Camp/announcement moderation | Yes |
| Reports moderation | Yes |
| Funding/payment operational view | Safe metadata/aggregate |
| Audit logs read | Yes, authorized |
| Better Auth password/session raw data | No direct access |

## 3. Admin API contract

| Method | Endpoint | Access | কাজ |
|---|---|---|---|
| GET | `/analytics/admin` | Admin JWT | KPI ও chart aggregate |
| GET | `/admin/users` | Admin JWT | Paginated users + filters |
| PATCH | `/admin/users/:userId/status` | Admin JWT | Block/unblock |
| PATCH | `/admin/users/:userId/role` | Admin JWT | Role update |
| GET | `/admin/requests` | Admin JWT | All requests + filters |
| PATCH | `/admin/requests/:id` | Admin JWT | Allowed administrative update |
| DELETE | `/admin/requests/:id` | Admin JWT | Audited soft delete/remove |
| GET | `/reports/queue` | Admin JWT | Moderation queue |
| PATCH | `/reports/:id/review` | Admin JWT | Resolve/assign/escalate |
| PATCH | `/admin/blood-camps/:id/status` | Admin JWT | Camp publish/unpublish/moderation |
| PATCH | `/admin/announcements/:id/status` | Admin JWT | Notice publish/archive/moderation |
| GET | `/admin/messages` | Admin JWT | Admin-directed/admin-managed threads only |
| GET | `/admin/payments` | Admin JWT | Safe payment operational data |
| GET | `/admin/audit-logs` | Admin JWT | Paginated audit log |

Admin route-এ শুধু UI hide করলেই হবে না; server middleware ও service-level policy বাধ্যতামূলক।

## 4. User management data

User authentication identity Better Auth `user` collection-এ থাকবে; application role/status `userProfiles`-এ থাকবে। Admin list তৈরি করতে safe projection-এ Better Auth user থেকে `name/email/image` এবং profile থেকে `role/status/bloodGroup/location` আনা হবে।

Role enum:

```ts
type AppRole = "admin" | "volunteer" | "donor";
type AccountStatus = "active" | "blocked";
```

Rules:
- Public registration সবসময় donor তৈরি করবে।
- Admin promotion কেবল admin action বা প্রথম admin bootstrap script দিয়ে।
- Self-demotion/self-block এবং শেষ active admin remove/block করা যাবে না।
- Role/status change-এর পর পরবর্তী protected request-এ DB থেকে current state recheck হবে; stale token দিয়ে পুরোনো privilege চলবে না।
- Admin action `auditLogs`-এ append হবে।
- Better Auth password/account/session collection admin dashboard-এ raw দেখানো হবে না।

## 5. Admin dashboard query design

### KPI

| KPI | Source | Query approach |
|---|---|---|
| Total donors | `userProfiles` | `countDocuments({ role: "donor" })` |
| Total funds | `fundings` | successful ledger entries-এর `aggregate + $sum` |
| Total blood requests | `donationRequests` | `countDocuments()` |
| Pending by blood group | `donationRequests` | `$match(status=pending)` + `$group` |
| Daily/weekly/monthly trend | `donationRequests` | bounded date `$match` + `$group` |
| Urgent pending triage | `donationRequests` | pending + donationDate range, sort + limit |

Chart data server aggregate করবে; সব request frontend-এ পাঠিয়ে count নয়। Funding total শুধু verified successful ledger entries থেকে হবে।

## 6. Admin user list flow

```mermaid
flowchart TD
  A[Admin opens All Users] --> B[JWT + current admin role check]
  B --> C[Validate filters/search/page]
  C --> D[Query userProfiles + safe user identity fields]
  D --> E[Return paginated safe DTO]
  E --> F{Action}
  F -->|Block/Unblock| G[Update profile status + audit]
  F -->|Change role| H[Validate role + guard last admin + audit]
```

Filter allow-list: `status`, `role`, search term, page/cursor, limit। Client arbitrary field/sort path দিতে পারবে না।

## 7. Request management flow

- Admin all request status filter ও blood group filter করতে পারবে।
- Search recipient, district, upazila বা approved search field-এ হবে।
- Request delete action soft-delete/cancel করবে; history/audit হারাবে না।
- Admin edit হলে changed fields audit metadata-তে থাকবে; personal details অপ্রয়োজনীয়ভাবে log নয়।
- Done/canceled state থেকে reopen দরকার হলে আলাদা audited action ছাড়া করা যাবে না।

## 8. Reports, messages ও moderation

- Admin report queue manage করবে; report reviewer/assignment `07-OTHER-COLLECTIONS.md`-এর schema অনুসারে।
- Admin message screen admin-directed বা moderation-authorized thread দেখাবে; সব private message automatic access নয়।
- Donor-এর direct Admin messaging design-এ disabled; Donor → Volunteer Desk → প্রয়োজন হলে Admin escalation।
- Volunteer role upgrade request admin inbox-এ এলে যাচাই করে role update করবে।
- Camp/announcement moderation প্রয়োজন হলে status/owner/audit check করবে।

## 9. Admin security rules

- Role change ও block/unblock-এর আগে target user ID এবং requested role/status validate।
- Admin নিজেকে block/demote করতে পারবে না, যদি তাতে শেষ admin lockout হয়।
- Last active admin block/demote/delete নিষিদ্ধ।
- Admin route-এ rate limit ও audit trail থাকবে।
- Payment secrets, card data, auth password/session secret কোনো admin API response-এ নয়।
- Audit log append-only; normal update/delete endpoint থাকবে না।

## 10. Admin module test checklist

- [ ] Donor/Volunteer admin endpoints access করতে পারে না।
- [ ] Admin user list safe projection ব্যবহার করে।
- [ ] Role enum-এর বাইরে value reject।
- [ ] Last admin lockout prevention কাজ করে।
- [ ] Blocked user protected action করতে পারে না।
- [ ] Role/status change audit হয়।
- [ ] KPI total authoritative collection থেকে আসে।
- [ ] Funding total শুধু verified success থেকে আসে।
- [ ] Request destructive action soft/audited।
- [ ] Private message access participant/moderation policy মানে।

**পরের ফাইল:** `07-OTHER-COLLECTIONS.md`।
