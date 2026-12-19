# 03 — MongoDB Query, Operator ও Performance Guide

**Database:** MongoDB  
**Driver:** Official `mongodb` Node.js driver  
**কাজ:** কোন query/operator কখন ব্যবহার হবে, কীভাবে সহজ ও fast query লিখতে হবে।

## 1. আগে এই নিয়মগুলো

1. Query filter backend নিজে বানাবে; frontend থেকে raw MongoDB operator নেওয়া যাবে না।
2. প্রয়োজনীয় field-ই projection-এ আনবে।
3. List query-তে pagination ও maximum limit থাকবে।
4. Filter + sort অনুযায়ী index থাকবে।
5. Dashboard total-এর জন্য পুরো collection `find()` করে Node.js-এ count নয়; `countDocuments()` বা aggregation।
6. Update-এ নির্দিষ্ট field update করবে; অপ্রয়োজনীয় পুরো document replace নয়।

## 2. Common CRUD methods

| Method | কখন ব্যবহার করবে | PulseAid example |
|---|---|---|
| `findOne()` | একটি document | নিজের profile |
| `find()` | একাধিক document | নিজের request list |
| `insertOne()` | একটি document create | নতুন donation request |
| `updateOne()` | একটি document update | availability pause |
| `updateMany()` | নিয়ন্ত্রিত bulk update | এককালীন maintenance |
| `deleteOne()` | সত্যিই delete করা যায় এমন record | removable draft |
| `countDocuments()` | exact filtered count | pending request total |
| `aggregate()` | grouping/chart/report | blood-group summary |

`estimatedDocumentCount()` exact filtered dashboard count-এর বিকল্প নয়; শুধু আনুমানিক collection total দরকার হলে।

## 3. Comparison operators

ধরা যাক `status`, `bloodGroup`, `donationDate`, `amountPoisha` field আছে।

| Operator | অর্থ | Example use |
|---|---|---|
| `$eq` | সমান | `status: { $eq: "pending" }` |
| `$ne` | সমান নয় | blocked ছাড়া status filter |
| `$gt` | বড় | `donationDate: { $gt: now }` |
| `$gte` | বড় বা সমান | amount minimum |
| `$lt` | ছোট | date deadline-এর আগে |
| `$lte` | ছোট বা সমান | date range শেষ |
| `$in` | list-এর যেকোনো একটি | blood group/status filter |
| `$nin` | list-এর কোনোটিই নয় | বাদ দেওয়া status |

সাধারণ equality-তে shorthand-ই পরিষ্কার:

```ts
{ status: "pending" }
// একই অর্থ: { status: { $eq: "pending" } }
```

Date range:

```ts
{
  donationDate: {
    $gte: startOfDay,
    $lt: nextDayStart
  }
}
```

## 4. Logical operators

| Operator | কাজ | কখন দরকার |
|---|---|---|
| `$and` | সব condition true | জটিল explicit condition |
| `$or` | যেকোনো একটি true | name/email বা district/upazila alternatives |
| `$nor` | সব condition false | বিরল exclusion case |
| `$not` | condition negate | নির্দিষ্ট field condition উল্টানো |

```ts
// Dhaka অথবা Chattogram; দুটোই server allow-list থেকে আসবে
{ district: { $in: ["Dhaka", "Chattogram"] } }

// Search input name অথবা email-এ match
{
  $or: [
    { nameSearch: normalizedTerm },
    { emailSearch: normalizedTerm }
  ]
}
```

অনেক `$or` branch দিয়ে অপ্রয়োজনীয় search বানাবে না। Search-এর জন্য বাস্তব indexable field বা dedicated search strategy বেছে নেবে।

## 5. Field, array ও element operators

| Operator | কাজ | PulseAid use |
|---|---|---|
| `$exists` | field আছে কি না | optional field আছে কি না |
| `$type` | BSON type match | data audit/validation |
| `$elemMatch` | একই array element-এ একাধিক শর্ত | embedded array filter লাগলে |
| `$all` | array-তে সব value আছে | একাধিক tag match |
| `$size` | array size | ছোট fixed array check; বড় list query নয় |

Array-এর ভেতর একই object-এর একাধিক condition থাকলে `$elemMatch` ব্যবহার করবে; আলাদা dotted condition ভুল করে ভিন্ন element match করতে পারে। PulseAid-এর প্রধান collection design-এ বড় unbounded array রাখা হবে না।

## 6. Update operators

| Operator | কাজ | Example |
|---|---|---|
| `$set` | field set/update | status `inprogress` |
| `$unset` | field remove | optional temporary field সরানো |
| `$inc` | numeric value increment | counter |
| `$min` / `$max` | min/max অনুযায়ী set | bounded metric |
| `$push` | array-তে add | সীমিত embedded item |
| `$addToSet` | duplicate ছাড়া add | ছোট unique tags |
| `$pull` | matching array item remove | embedded item remove |
| `$currentDate` | server-side current date | updatedAt |

সাধারণ update:

```ts
await collection.updateOne(
  { _id: requestId, requesterUserId: currentUserId, status: "pending" },
  {
    $set: { "recipient.name": recipientName },
    $currentDate: { updatedAt: true }
  }
);
```

**গুরুত্বপূর্ণ:** Filter-এ owner ও current status একসঙ্গে দিলে অন্য user-এর record update হবে না এবং পুরোনো state থেকে ভুল transition হবে না।

## 7. Sorting ও pagination

### Cursor sort

```ts
const rows = await collection
  .find(filter, { projection })
  .sort({ createdAt: -1, _id: -1 })
  .limit(20)
  .toArray();
```

- `1` = ascending, `-1` = descending।
- একই timestamp হলে `_id` tie-breaker result order স্থির রাখে।
- `limit` সর্বোচ্চ 100; UI অনুযায়ী সাধারণত 10–20।
- বড়/পরিবর্তনশীল list-এ cursor pagination ভালো।
- ছোট admin table-এ bounded offset pagination গ্রহণযোগ্য।

### Cursor filter example

শেষ দেখা document-এর `createdAt` ও `_id` দিয়ে পরের page:

```ts
{
  $or: [
    { createdAt: { $lt: cursorCreatedAt } },
    { createdAt: cursorCreatedAt, _id: { $lt: cursorId } }
  ]
}
```

Cursor client input থেকে validate হবে; arbitrary filter বা sort key গ্রহণ করা যাবে না।

## 8. Aggregation pipeline stages

| Stage | কাজ | Dashboard use |
|---|---|---|
| `$match` | আগে filter | pending/active records |
| `$sort` | order | newest first |
| `$project` | দরকারি field রাখা/নতুন field তৈরি | response shape |
| `$group` | group ও sum/count | blood group / status totals |
| `$count` | matching document count | simple total |
| `$lookup` | collection join | প্রয়োজন হলে related record |
| `$unwind` | array item আলাদা row | array report দরকার হলে |
| `$skip` / `$limit` | bounded page | admin report |

### Example: request status count

```ts
const result = await donationRequests.aggregate([
  { $match: { createdAt: { $gte: monthStart, $lt: nextMonthStart } } },
  { $group: { _id: "$status", total: { $sum: 1 } } },
  { $project: { _id: 0, status: "$_id", total: 1 } },
  { $sort: { status: 1 } }
]).toArray();
```

### Example: blood-group totals

```ts
const result = await userProfiles.aggregate([
  { $match: { role: "donor", status: "active", donorSearchConsent: true } },
  { $group: { _id: "$bloodGroup", total: { $sum: 1 } } },
  { $project: { _id: 0, bloodGroup: "$_id", total: 1 } },
  { $sort: { bloodGroup: 1 } }
]).toArray();
```

### Stage order

সাধারণভাবে selective `$match` শুরুতে, তারপর দরকারি `$project`, `$group`, `$sort`। তবে sort/group order business output ও index support অনুযায়ী ঠিক হবে; অন্ধভাবে একই order copy নয়। `$lookup` কেবল সত্যিকারের join প্রয়োজন হলে।

## 9. PulseAid query → index map

| Feature/query | Filter + sort | Candidate index |
|---|---|---|
| Donor search | `role + status + donorSearchConsent + bloodGroup + district + upazila` | `{ role:1, status:1, donorSearchConsent:1, bloodGroup:1, district:1, upazila:1 }` |
| Active availability | active + contact consent + donor/location | `{ status:1, consentToShowContact:1, bloodGroup:1, district:1, upazila:1, createdAt:-1 }` |
| Donor own requests | `requesterUserId`, newest first | `{ requesterUserId:1, createdAt:-1, _id:-1 }` |
| Public request list | `status=pending + deletedAt=null`, date order | `{ status:1, deletedAt:1, donationDate:1, _id:1 }` |
| Admin/volunteer queue | status filter, newest first | `{ status:1, createdAt:-1, _id:-1 }` |
| Donor history | `donorUserId`, newest first | `{ donorUserId:1, createdAt:-1, _id:-1 }` |
| Camp listing | published + startDate | `{ status:1, startDate:1 }` |
| Announcements | published + publishAt | `{ status:1, publishAt:-1 }` |
| Messages | threadId + createdAt | `{ threadId:1, createdAt:1 }` |
| Thread inbox | participant + lastMessageAt | `{ participantIds:1, lastMessageAt:-1 }` |
| Reports queue | status + assigned reviewer | `{ status:1, assignedVolunteerId:1, createdAt:-1 }` |
| Funding history | userId + createdAt | `{ userId:1, createdAt:-1 }` |
| Payment callback | provider + transaction ID | unique `{ provider:1, providerTransactionId:1 }` |

Index হলো query pattern অনুযায়ী candidate; actual data ও `explain("executionStats")` দেখে final করবে। প্রতিটি field-এ index দেবে না।

## 10. Performance rules

- `projection` দিয়ে password/auth secret/private field বাদ দেবে।
- Filter ও sort একই query-তে ব্যবহার হলে compound index order পরীক্ষা করবে। Equality field সাধারণত sort/range-এর আগে রাখবে; actual workload দিয়ে যাচাই করবে।
- `explain("executionStats")` দিয়ে `COLLSCAN`, examined docs এবং execution time দেখবে।
- unbounded `toArray()` নয়; সব list limit করবে।
- user-supplied arbitrary regex, raw `$where`, raw pipeline বা raw sort key নিষিদ্ধ।
- Dashboard-এ দরকারি aggregate/count; সব document Node.js-এ এনে হিসাব নয়।
- `$lookup` দিয়ে প্রতিটি response join না করে প্রয়োজনীয় display snapshot বা সীমিত service query বেছে নেবে।
- Transaction শুধু multi-document atomicity সত্যিই দরকার হলে; deployment transaction support করে কি না যাচাই করবে।
- State transition conditional `updateOne()` দিয়ে atomic করবে।
- Index write cost বাড়ায়; query না থাকলে index নয়।

## 11. Coding review checklist

- [ ] Filter validated input দিয়ে server তৈরি করেছে।
- [ ] Owner/role scope query filter-এ আছে।
- [ ] Private field projection-এ বাদ।
- [ ] Sort stable, page bounded।
- [ ] Supporting index আছে এবং explain দিয়ে যাচাই করা।
- [ ] Update specific field-এ সীমাবদ্ধ।
- [ ] Concurrent action-এ duplicate বা race condition নেই।

**পরের ফাইল:** `04-DONOR-MODULE.md`-এ donor-facing collection ও query বাস্তবে কোথায় লাগবে তা দেখানো হয়েছে।
