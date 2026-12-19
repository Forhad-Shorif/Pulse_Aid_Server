# 04 — Donor Module, Collections ও Dashboard Flow

**Scope:** Donor registration/profile, donor search, own donation request, donation history, availability এবং donor dashboard।  
**এই ফাইলের authoritative collection:** `userProfiles`, `donationRequests`, `donations`, `donorAvailability`।

## 1. Donor dashboard-এ কী থাকবে

Stitch screen অনুযায়ী Donor area:

- Dashboard home — welcome, সর্বোচ্চ ৩টি recent own donation request, upcoming accepted donation; request না থাকলে recent-request table hide হবে।
- My Donation Requests — নিজের সব request, pagination, Pending/In Progress/Done/Canceled filter; recipient/location, date/time, blood group, status এবং In Progress হলে donor name/email দেখাবে।
- Create Donation Request — recipient name/location, hospital/address, blood group, date/time, message; requester name/email read-only, status server `pending` set করবে।
- My Donations — নিজের accepted donation/commitment history; All / In Progress / Done / Canceled filter।
- Blood Availability — নিজের availability publish/edit/pause/remove।
- Blood Camps — published camp দেখা।
- Important Announcements — active notice দেখা।
- Messages — Volunteer Desk-এ message/reply; direct Admin messaging নয়।
- Reports — Volunteer Verification Desk-এ report submit ও status দেখা।
- Profile / Personal Details — নিজের profile ও অতিরিক্ত ব্যক্তিগত তথ্য দেখা/edit; last donation date `donations` history থেকে derive হবে।
- Safety Guide, Blood Compatibility Guide, Privacy & Verification — Stitch-এর information pages; static content হলে আলাদা collection লাগবে না। Verification request Volunteer Desk message workflow-এ যাবে।
- Funding — নিজের contribution history এবং payment flow।

## 2. Donor data model

### A. `userProfiles` — সব application user-এর profile

এক user-এর একটি profile। Donor registration-এ role server নিজে `donor` সেট করবে। একই collection volunteer/admin profile-ও রাখবে; role অনুযায়ী field permission আলাদা।

```ts
interface UserProfile {
  _id: ObjectId;
  userId: string; // Better Auth user ID; ObjectId নয়
  role: "donor" | "volunteer" | "admin";
  status: "active" | "blocked";
  bloodGroup: "A+" | "A-" | "B+" | "B-" | "AB+" | "AB-" | "O+" | "O-";
  district: string;
  upazila: string;
  phone: string | null;
  donorSearchConsent: boolean;
  createdAt: Date;
  updatedAt: Date;
}
```

**Better Auth user document-এ থাকবে:** name, email, image এবং authentication identity। Password/account/session Better Auth পরিচালনা করবে। একই name/email/image দ্বিতীয়বার profile-এ copy করে রাখবে না; dashboard response-এ trusted user record থেকে safe fields নেবে।

**Donor search:** `donorSearchConsent` default `false`। Registered Donor search-এ active donor + consent=true profile-এর safe fields দেখাবে; phone/email default-এ ফেরত দেবে না। Availability tab আলাদা `donorAvailability` collection থেকে আসবে।

**Indexes:**

```js
db.userProfiles.createIndex({ userId: 1 }, { unique: true });
db.userProfiles.createIndex({ role: 1, status: 1, donorSearchConsent: 1, bloodGroup: 1, district: 1, upazila: 1 });
```

### B. `donationRequests` — রক্তের request

```ts
interface DonationRequest {
  _id: ObjectId;
  requesterUserId: string;
  requesterNameSnapshot: string;
  requesterEmailSnapshot: string;
  recipient: {
    name: string;
    bloodGroup: BloodGroup;
    district: string;
    upazila: string;
  };
  hospital: { name: string; address: string };
  donationDate: Date;
  message: string;
  status: "pending" | "inprogress" | "done" | "canceled";
  acceptedDonorUserId: string | null;
  createdAt: Date;
  updatedAt: Date;
  deletedAt: Date | null;
}
```

- Requester ID/name/email server authenticated user থেকে set করবে; client পাঠালেও বিশ্বাস করবে না।
- নতুন request-এর status server `pending` করবে।
- `acceptedDonorUserId` accept হলে set হবে। Request `inprogress` হলে response-এ accepted donor-এর name/email Better Auth user record থেকে safe fields হিসেবে resolve হবে; আলাদা duplicate profile copy নয়।
- Public list শুধু `status: pending` এবং `deletedAt: null` request-এর safe fields দেখাবে। Private detail-এ login লাগবে।
- Donor নিজের request-ই edit/delete করতে পারবে; status ও ownership rule service-এ enforce হবে।

**Indexes:**

```js
db.donationRequests.createIndex({ requesterUserId: 1, createdAt: -1, _id: -1 });
db.donationRequests.createIndex({ status: 1, deletedAt: 1, donationDate: 1, _id: 1 });
db.donationRequests.createIndex({ status: 1, createdAt: -1, _id: -1 });
```

### C. `donations` — donor commitment/history

একটি donation document একটি donor-এর একটি request-এ commitment বোঝায়। Request record ও donation history আলাদা রাখা হবে।

```ts
interface Donation {
  _id: ObjectId;
  requestId: ObjectId;
  donorUserId: string;
  requestOwnerUserId: string;
  status: "inprogress" | "done" | "canceled";
  acceptedAt: Date;
  completedAt: Date | null;
  canceledAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}
```

Indexes:

```js
db.donations.createIndex({ donorUserId: 1, createdAt: -1, _id: -1 });
db.donations.createIndex({ requestId: 1, donorUserId: 1 }, { unique: true });
db.donations.createIndex({ requestOwnerUserId: 1, status: 1, createdAt: -1 });
```

এক request-এ এক সময়ে একজন active donor-ই accept করবে। `donationRequests`-এ `{ _id, status: "pending" }` filter দিয়ে atomic update; update success না হলে donation insert হবে না। দুই document একসঙ্গে atomic রাখা প্রয়োজন হলে transaction ব্যবহার করবে এবং deployment transaction support করবে কি না নিশ্চিত করবে।

### D. `donorAvailability` — donor-এর voluntary availability post

Stitch-এর availability form fields: blood group, available time, district, upazila, specific area/landmark, phone/WhatsApp, direct email, short note। এগুলো public search-এ default-এ প্রকাশ হবে না; donor-এর explicit consent লাগবে।

```ts
interface DonorAvailability {
  _id: ObjectId;
  donorUserId: string;
  bloodGroup: BloodGroup;
  availableText: string;
  district: string;
  upazila: string;
  area: string | null;
  contactPhone: string | null;
  contactEmail: string | null;
  note: string | null;
  status: "active" | "paused";
  consentToShowContact: boolean;
  createdAt: Date;
  updatedAt: Date;
}
```

- Availability post donor নিজে create/edit/pause/delete করবে।
- `status: active`, donor account `active`, `consentToShowContact=true`—সব শর্ত না মিললে contactসহ availability result নয়।
- Stitch-এ availability time free-text; expiry duration নির্ধারিত নেই। Donor নিজে pause/remove করবে; অঘোষিত expiry rule যোগ করবে না।
- Contact details কেবল consent অনুযায়ী safe projection-এ যাবে।

Indexes:

```js
db.donorAvailability.createIndex({ donorUserId: 1, createdAt: -1 });
db.donorAvailability.createIndex({ status: 1, consentToShowContact: 1, bloodGroup: 1, district: 1, upazila: 1, createdAt: -1 });
```

## 3. Donor API contract

সব route `/api/v1`-এর অধীনে। `JWT` = Better Auth-issued valid bearer token।

| Method | Endpoint | Access | কাজ |
|---|---|---|---|
| GET | `/donors/search` | Public | Blood group/district/upazila দিয়ে consent-safe search; submit ছাড়া result নয় |
| GET | `/analytics/donor` | Donor JWT | Dashboard: recent সর্বোচ্চ ৩টি own request + upcoming accepted donation |
| POST | `/uploads/avatar` | Active JWT | ImageBB-তে avatar upload; API key server-side |
| GET | `/users/me` | JWT | নিজের profile |
| PATCH | `/users/me` | JWT | নিজের allowed profile field update; email নয় |
| GET | `/users/me/personal-details` | JWT | নিজের অতিরিক্ত ব্যক্তিগত তথ্য |
| PATCH | `/users/me/personal-details` | JWT | নিজের অতিরিক্ত ব্যক্তিগত তথ্য update |
| GET | `/requests` | Public | Pending request list only |
| GET | `/requests/:id` | JWT | Private request detail |
| GET | `/requests/my` | Donor JWT | নিজের request + filter + pagination |
| POST | `/requests` | Active donor JWT | নতুন pending request |
| PATCH | `/requests/:id` | Owner donor JWT | Allowed field edit |
| DELETE | `/requests/:id` | Owner donor JWT | Policy অনুযায়ী cancel/soft delete |
| POST | `/requests/:id/accept` | Active donor JWT | Request accept ও donation commitment |
| GET | `/donations/my` | Donor JWT | নিজের donation history |
| PATCH | `/donations/:id/cancel` | Owner donor JWT | Policy অনুযায়ী commitment cancel |
| GET | `/availability/my` | Donor JWT | নিজের availability list |
| POST | `/availability` | Active donor JWT | Availability post |
| PATCH | `/availability/:id` | Owner donor JWT | Edit/pause |
| DELETE | `/availability/:id` | Owner donor JWT | Remove own post |
| GET | `/blood-camps` | Public | Published camp list |
| GET | `/announcements` | JWT | Active audience-matched notice |
| GET | `/messages/threads` | JWT | নিজের thread list |
| POST | `/messages/threads` | JWT | Volunteer Desk-এ নতুন thread/message শুরু |
| POST | `/messages/threads/:id/messages` | Participant JWT | Volunteer Desk-এ message/reply |
| POST | `/reports` | JWT | Volunteer Desk-এ report submit |
| GET | `/reports/my` | JWT | নিজের submitted reports |
| GET | `/fundings/my` | JWT | নিজের funding history |
| POST | `/payments/checkout` | Active JWT | Payment checkout শুরু |

Donor search result থেকে Stitch-এর Download PDF action frontend-এ current filtered result থেকেই তৈরি হবে; PDF-তে কেবল API-তে অনুমোদিত fields থাকবে।

Exact request/response DTO implement করার আগে Zod schema-তে lock হবে; raw MongoDB document response নয়।

## 4. Donor dashboard data flow

```mermaid
flowchart TD
  A[Donor opens dashboard] --> B[JWT verify]
  B --> C[Load current profile + status]
  C --> D[GET dashboard summary]
  D --> E[Recent own requests]
  D --> F[Next accepted donation]
  G[My Requests page] --> H[requesterUserId = current user]
  I[My Donations page] --> J[donorUserId = current user]
  K[Availability page] --> L[donorUserId = current user]
  M[Messages / Reports] --> N[participant/reporter scope]
```

Dashboard query-তে current user ID backend auth context থেকে আসবে; query parameter-এ userId দিয়ে অন্যের data চাওয়া যাবে না।

## 5. Donor permissions

| কাজ | Donor |
|---|---|
| নিজের profile read/update | Yes; email/auth fields নয় |
| Public donor search | Yes; registered donor consent + live availability consent অনুযায়ী safe result |
| নিজের request create | Active account only |
| নিজের request list/detail | Yes |
| অন্যের private request | No; 404 response |
| নিজের request edit/delete | Allowed status/ownership rule অনুযায়ী |
| Request accept | Active donor; pending request only |
| Own donation history | Yes |
| Own availability post | Yes |
| Blood camps/notices read | Published/active records only |
| Message Volunteer Desk | Yes |
| Direct Admin message | Stitch design অনুযায়ী নয় |
| Report submit/read own | Yes |
| Own funding history | Yes |
| User role/status change | No |

## 6. Registration ও profile setup flow

1. Registration form-এ name, email, avatar, blood group, district, upazila, password ও confirm password থাকবে।
2. Confirm password শুধু client-side match validation; password Better Auth handle করবে।
3. Avatar ImageBB-তে upload হবে; server upload endpoint file type/size/signature validate করে ImageBB API key ব্যবহার করবে।
4. Better Auth user create হওয়ার পর server-side lifecycle hook/profile service idempotentভাবে `userProfiles` create করবে: role=`donor`, status=`active`, donorSearchConsent=`false`।
5. Email verification/password reset/social login assignment-এর জন্য required নয়; অপ্রয়োজনীয় auth flow add করবে না।
6. Profile edit-এ email/password change এই endpoint-এর scope নয়; name/image/location/blood group allowed fields update হবে।

## 7. Validation ও workflow

- Blood group fixed enum: `A+`, `A-`, `B+`, `B-`, `AB+`, `AB-`, `O+`, `O-`।
- District/upazila source: approved Bangladesh geocode dataset; duplicate manually maintained list নয়।
- New registration role always `donor`; status `active` default।
- Blocked user protected write করতে পারবে না।
- Search result default-এ দেখাবে না; valid filter submit হলে search হবে। Registered Donors tab consent-enabled profile দেখাবে; Live Availability tab active availability post দেখাবে। Registered Donor search-এ `donorSearchConsent=true`; Live Availability search-এ `status=active`, `donor account active`, `consentToShowContact=true` check হবে।
- Request accept-এর সময় current status `pending` না হলে conflict response।
- Avatar upload-এ MIME type, file size ও actual file signature validate হবে; ImageBB API key backend-only।
- Date UTC BSON `Date`; Bangladesh local input safely convert হবে।
- অতিরিক্ত personal details `personalDetails` collection-এ owner-only থাকবে; Volunteer/Admin default-এ পড়তে পারবে না।
- Name/email snapshot শুধু request history-তে প্রয়োজনীয় display-এর জন্য; auth identity Better Auth-এ canonical।

## 8. Donor module test checklist

- [ ] Registration-এ donor role server set করে।
- [ ] Duplicate profile তৈরি হয় না।
- [ ] Blocked donor request/availability create করতে পারে না।
- [ ] অন্য donor-এর request edit/delete/read করতে পারে না।
- [ ] Public API private requester/contact data leak করে না।
- [ ] Search-এ active account + explicit consent filter বাধ্যতামূলক।
- [ ] একই request concurrent দুই donor accept করতে পারে না।
- [ ] My request/donation query শুধু current user-এর।
- [ ] Pagination ও filter index-backed।

**পরের ফাইল:** `05-VOLUNTEER-MODULE.md`।
