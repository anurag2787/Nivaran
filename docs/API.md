# Nivaran API Documentation & Contract (Phase 1)

This document specifies the standard REST API structure, response envelopes, error formats, and core endpoints for Nivaran.

---

## 1. Response Standard

All API endpoints MUST conform to standard envelope formatting.

### Success Response Envelope
```json
{
  "success": true,
  "message": "Human readable message",
  "data": {}
}
```

### Error Response Envelope
```json
{
  "success": false,
  "message": "Error description message",
  "errors": [
    {
      "field": "email",
      "message": "Valid email is required"
    }
  ]
}
```

---

## 2. Standard HTTP Status Codes

- `200 OK`: Successful fetch, update, or general operation.
- `201 Created`: Resource successfully created (issue reported, registered, etc.).
- `400 Bad Request`: Validation failure or malformed payload.
- `401 Unauthorized`: Authentication token missing or invalid.
- `403 Forbidden`: User does not have permission (e.g. citizen accessing officer routes).
- `404 Not Found`: Requested resource does not exist.
- `500 Internal Server Error`: Unexpected server error.

---

## 3. Core API Endpoints

### 3.1 Health & Base
- `GET /api/v1/health`
  - Returns backend health status and DB connection state.

### 3.2 Authentication (`/api/v1/auth`)
- `POST /api/v1/auth/register`
  - Body: `{ name, email, password, role?: "citizen" | "officer" | "admin", phone?, departmentId? }`
  - Response: User details + JWT token
- `POST /api/v1/auth/login`
  - Body: `{ email, password }`
  - Response: User details + JWT token
- `GET /api/v1/auth/me`
  - Headers: `Authorization: Bearer <token>`
  - Response: Current authenticated user profile

### 3.3 Civic Issues (`/api/v1/issues`)
- `GET /api/v1/issues`
  - Query params: `page`, `limit`, `status`, `category`, `search`, `departmentId`
  - Returns: Paginated list of issues
- `GET /api/v1/issues/:id`
  - Returns: Single issue with full details, timeline, and support count
- `POST /api/v1/issues`
  - Role: `citizen`
  - Body: `{ title, description, location: { address, area, city, pincode, coordinates? }, images?: string[], departmentCode?: string | null, departmentConfirmed?: boolean }`
  - Returns: Created issue
- `PATCH /api/v1/issues/:id/status`
  - Role: `officer`, `admin`
  - Body: `{ status: IssueStatus, remarks?: string, evidenceUrl?: string }`
  - Returns: Updated issue with new timeline entry
- `POST /api/v1/issues/:id/support`
  - Role: `citizen`
  - Toggles/adds citizen upvote/support for the issue

### 3.4 Public Stats & Schemes
- `GET /api/v1/stats/overview`
  - Returns: `{ totalIssues, resolvedIssues, inProgressIssues, averageResolutionDays }`
- `GET /api/v1/schemes`
  - Returns: List of government schemes with category, eligibility, and apply link

### 3.5 Hybrid Routing Extensions

- `POST /api/v1/issues` now requires a valid Bearer token. Reporter identity comes from the authenticated account. Any `category` field from older clients is ignored on creation. Citizens check the suggested department first and can confirm an alternative using `departmentCode` plus `departmentConfirmed: true`; a null code explicitly requests administrative review. Unknown, inactive, empty or unconfirmed selections return `400`. Older API clients that omit these fields still receive automatic classification. A confident text classification persists the selected department’s primary handled category even if later jurisdiction/assignment checks require review. Uncertain or interrupted classifications retain `other`. The detected/confirmed category and real department identity are saved before transactional officer assignment, so assignment failures preserve that information. A routing failure preserves the complaint for administrative review; a failed database save returns `503` instead of a temporary mock success. Empty/invalid required fields return `400`; invalid GPS values are omitted from the stored coordinates and trigger review.
- `GET /api/v1/issues?assignedTo=me` requires an officer and returns that officer's assigned issues plus eligible legacy department issues. `routingState=pending|manual_review|assigned` filters the admin ledger and requires an administrator.
- Public/citizen/officer issue responses expose `routing: { state }` only. Authenticated administrators receive the full routing object and internal routing snapshots in the timeline. Auth headers are optional for public reads.
- `PATCH /api/v1/issues/:id/assign` (also `PUT`) requires an administrator or the currently assigned active officer. Body: `{ departmentCode, remarks, officerId?, jurisdictionCode? }`. Existing `departmentName`/`officerName` fields may still be sent, but authoritative names/IDs are loaded from the database. An administrator can supply `officerId` to select an active officer belonging to the destination department and detected jurisdiction; otherwise workload-based selection runs. An administrator may explicitly supply a configured `jurisdictionCode` after manually verifying the address; this overrides missing/incorrect GPS or overlapping boundary matches and is recorded in the audit explanation. Officers can transfer their own complaints but cannot select officers. Remarks are mandatory. Unknown departments/ineligible selected officers return `400` without altering the previous assignment. Successful transfers with no available officer enter administrative review and clear the previous officer.
- Status/evidence mutations require authentication. Active officers can modify their own routed issues and their eligible legacy department issues. Citizens can verify/reopen their own complaints awaiting verification. Administrators retain status override access. Status changes, manual assignments and transfers record the acting user's ID.
- `GET /api/v1/auth/officers`, `GET /api/v1/auth/users` and `POST /api/v1/auth/assign-officer` now require administrator access. Officer appointment/edit accepts `isActive?: boolean` and `jurisdictionCodes?: string[]` in addition to existing fields. Codes are validated against the configured department. A department change clears previous jurisdiction codes unless replacements are supplied. Responses include a normalized `id` and omit password hashes.
- `PATCH /api/v1/auth/profile` accepts personal profile fields only; users cannot change their own department, jurisdiction or availability. Current persisted roles/availability are checked on authenticated operations for database accounts, rather than trusting outdated JWT appointments.

- `POST /api/v1/issues/preview-routing` requires authentication and `{ title, description, location: { address, ... } }`. Returns `{ department: { code, name, category } | null, departments: [{ code, name, category }], requiresReview, message }`. This endpoint creates no complaint, department or officer assignment. Low-confidence results return no suggested department; the citizen can choose one or request review. No internal scores/keywords are exposed.
- The routing catalog combines the application's existing department presets with persisted configuration. Persisted names/dictionaries take precedence and inactive departments are excluded. On first registration for a missing preset, only the real department record is initialized; geographical coverage and officer eligibility still require administrative setup.

Administrator routing response fields:

```javascript
{
  state: "assigned", // pending | assigned | manual_review
  method: "hybrid", // hybrid | citizen_override | manual_override | department_transfer
  requestedDepartmentCode: String, // department confirmed during registration
  detectedDepartmentCode: String, // confident original suggestion, when available
  classificationScore: Number,
  confidence: Number, // configurable heuristic, never a probability
  margin: Number,
  matchedKeywords: [{ term, text, field, fuzzy, score }],
  scores: [{ departmentId, code, category, score, textScore, categoryAgreement, matches }],
  jurisdiction: { code, name },
  assignedAt: Date,
  explanation: String,
  reviewReason: String // present when review is required
}
```

Configuration and real-boundary setup are documented in [README.md](../README.md#-automated-routing-setup--workflow).

### 3.6 Deadline Escalation

- Issue responses include `priority` (`low | medium | high | critical`, default `medium`) and an `escalation` object: `{ level, levelKey, startedAt, deadlineHours, dueAt, lastEscalatedAt, currentAuthority, history[] }`. Administrators, the assigned officer and the current escalation authority receive authority names/IDs. Other readers receive levels, labels, reasons and times only.
- `PATCH /api/v1/issues/:id/priority` (admin): `{ priority, remarks? }`. Recomputes the officer deadline while the complaint is at level 0; returns `409` if it was escalated concurrently.
- `GET /api/v1/issues?assignedTo=me` also returns complaints currently escalated to the signed-in officer (as supervisor or department head), who may then update their status.
- `/api/v1/escalations/*` (admin: `overview`, `policy`, `departments/:code`, `run`; `cron` with `CRON_SECRET`) and `/api/v1/notifications` (authenticated). Request and response details are in [deadline-escalation.md](./deadline-escalation.md#api-endpoints).
