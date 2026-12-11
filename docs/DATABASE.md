# Nivaran Database Schema Definitions (Phase 1)

This document specifies the MongoDB collections and Mongoose document models for Nivaran.

---

## 1. Users Collection (`users`)

```javascript
{
  _id: ObjectId,
  name: { type: String, required: true },
  email: { type: String, required: true, unique: true },
  password: { type: String, required: true }, // Hashed
  role: { 
    type: String, 
    enum: ["citizen", "officer", "admin"], 
    default: "citizen" 
  },
  phone: { type: String },
  departmentId: { type: ObjectId, ref: "Department" }, // Only applicable if officer
  createdAt: Date,
  updatedAt: Date
}
```

---

## 2. Issues Collection (`issues`)

```javascript
{
  _id: ObjectId,
  title: { type: String, required: true },
  description: { type: String, required: true },
  category: { 
    type: String, 
    enum: ["roads", "sanitation", "water", "electricity", "education", "other"],
    required: true 
  },
  status: { 
    type: String, 
    enum: [
      "submitted", 
      "assigned", 
      "in_progress", 
      "awaiting_verification", 
      "resolved", 
      "rejected", 
      "reopened"
    ],
    default: "submitted"
  },
  location: {
    address: { type: String, required: true },
    area: { type: String, required: true },
    city: { type: String, required: true },
    pincode: { type: String },
    coordinates: {
      lat: Number,
      lng: Number
    }
  },
  reporterId: { type: ObjectId, ref: "User", required: true },
  assignedDepartmentId: { type: ObjectId, ref: "Department" },
  assignedOfficerId: { type: ObjectId, ref: "User" },
  images: [{ type: String }], // Cloudinary URLs
  resolutionImages: [{ type: String }],
  supportCount: { type: Number, default: 0 },
  supporters: [{ type: ObjectId, ref: "User" }],
  timeline: [
    {
      status: { type: String, required: true },
      remarks: { type: String },
      updatedBy: { type: ObjectId, ref: "User" },
      timestamp: { type: Date, default: Date.now }
    }
  ],
  createdAt: Date,
  updatedAt: Date
}
```

---

## 3. Departments Collection (`departments`)

```javascript
{
  _id: ObjectId,
  name: { type: String, required: true }, // e.g. "Public Works Department", "Water Board"
  code: { type: String, required: true, unique: true }, // "PWD", "DJB", etc.
  description: { type: String },
  categoriesHandled: [{ type: String }], // e.g. ["roads"], ["water"]
  headOfficerId: { type: ObjectId, ref: "User" },
  createdAt: Date,
  updatedAt: Date
}
```

---

## 4. Schemes Collection (`schemes`)

```javascript
{
  _id: ObjectId,
  title: { type: String, required: true },
  ministry: { type: String, required: true },
  category: { type: String, required: true },
  description: { type: String, required: true },
  eligibility: [{ type: String }],
  benefits: [{ type: String }],
  applyUrl: { type: String },
  isActive: { type: Boolean, default: true },
  createdAt: Date,
  updatedAt: Date
}
```

---

## 5. Hybrid Routing Schema Extensions

These extend the existing collections. Older complaints do not acquire routing metadata or automatic assignments during migration.

| Collection | Added fields | Purpose |
|---|---|---|
| `departments` | `isActive` (default `true`), `routingKeywords: [{term, weight}]`, `jurisdictions: [{code, name, boundary}]`, `routingRevision` | Active candidates, optional dictionary overrides, authoritative coverage and transactional coordination |
| `users` | `isActive` (default `true`), `jurisdictionCodes: string[]`, `lastAssignedAt: Date` | Officer availability, explicitly appointed coverage and assignment tie-breaking |
| `issues` | Optional `routing` subdocument | Routing state/method (including `citizen_override`), confirmed `requestedDepartmentCode`, original `detectedDepartmentCode`, weighted score, confidence heuristic, margin, keyword matches, competing scores, detected jurisdiction, assignment timestamp, explanation and review reason |
| `issues.timeline` | Optional `action`, `routing` snapshot | Automatic assignments, manual overrides and transfers retain their original decision, department and officer even after later changes |

`boundary` is GeoJSON `Polygon` or `MultiPolygon` in `[longitude, latitude]` order. Mongoose validates closed coordinate rings, valid coordinate ranges and unique jurisdiction codes within a department. MongoDB's `2dsphere` index validates indexed geometry. The responsible department is classified first; `$geoIntersects` then identifies a single jurisdiction within its coverage. Multiple matches require review. No ward geometry is generated from address strings.

The existing `assignedDepartment`, `assignedDepartmentId`, `assignedOfficer`, and `assignedOfficerId` fields are populated with actual database identities. Unresolved workload counts include legacy embedded officer IDs and exclude `resolved`/`rejected` issues. Optional legacy department IDs are accepted, but conflicting department IDs are excluded from officer eligibility.

Indexes: `departments.jurisdictions.boundary` (`2dsphere`), compound user eligibility fields (`role`, `departmentCode`, `jurisdictionCodes`, `isActive`), issue officer/status, and routing-state/creation-time. Deploy indexes before enabling traffic on an existing production database; no existing complaint records need rewriting.

Assignment transactions increment the destination department's `routingRevision` before selecting an officer. Concurrent routes retry on write conflicts with a fresh workload snapshot; selected-officer availability updates and issue/audit writes commit together. Requires a replica set/Atlas. The initial complaint saves its detected/confirmed category and department separately so a routing transaction failure can be recorded as `manual_review` without discarding the submission. If a follow-up database write also fails, the persisted `pending` record remains in the admin review queue.

---

## 6. Deadline Escalation Schema Extensions

| Collection | Added fields | Purpose |
|---|---|---|
| `issues` | `priority` (default `medium`); optional `escalation: { level, levelKey, startedAt, deadlineHours, dueAt, lastEscalatedAt, currentAuthority, history[] }` | Current deadline and accountable authority; append-only escalation history (`fromLevel`, `toLevel`, `previousAuthority`, `currentAuthority`, `reason`, `missedDueAt`, `nextDueAt`, `skippedLevels`, `trigger`, `escalatedAt`) |
| `issues.timeline` | `action: "escalation" \| "priority_change"` events | Public audit entries (no official names) |
| `departments` | `supervisorId` (ref `User`); existing `headOfficerId` is now used as the department head | Escalation levels 1 and 2 |
| `escalationpolicies` (new) | `key: "default"`, `enabled`, `deadlines: [{category, priority, hours}]`, `levels: [{key, enabled, responseHours}]`, `municipalAdministratorId`, `updatedBy` | Administrator configuration; missing values fall back to `backend/src/config/escalation.js` |
| `notifications` (new) | `recipientId`, `type`, `title`, `message`, `issueId`, `data`, `readAt`, unique sparse `dedupeKey` | In-app notifications, delivered once per person per escalation level |

Indexes: issues `{ status, escalation.dueAt }` (scheduler scan) and `{ escalation.currentAuthority.userId, status }`; notifications `{ recipientId, createdAt }`, `{ recipientId, readAt }` and unique `dedupeKey`.

Existing complaints are not migrated by a script. The scheduler gives open complaints without `escalation.dueAt` a deadline measured from their original `createdAt`, so long-open complaints escalate on the first run (see [deadline-escalation.md](./deadline-escalation.md#first-run-on-an-existing-database)).
