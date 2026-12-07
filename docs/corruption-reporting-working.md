# Corruption Reporting: Working and Implementation

## 1. Purpose

The Corruption Reporting feature lets authenticated citizens submit private corruption allegations and lets designated **Crime Branch Investigation (CBI)** officers investigate them. It supports anonymous reporting and an optional encrypted identity that can be disclosed through a simulated legal approval process.

The feature uses Nivaran's existing **Next.js frontend, Express backend, MongoDB database, JWT authentication, and officer appointment system**. Corruption reports are stored separately from ordinary grievances and never appear in the public grievance directory.

This is an academic prototype. It does not provide actual court or government integration or guarantee complete anonymity.

## 2. Roles and Access

| Role | Available actions |
|---|---|
| Citizen | Submit a report after authentication; save private tracking credentials and use them to check progress. |
| Active CBI officer | View corruption cases and evidence, update investigations, request disclosure, and access identity when their own request is approved. |
| Regular municipal officer | Cannot access corruption investigation reports, evidence, or reporter identity. |
| Municipal administrator | Appoint CBI officers and approve or reject disclosure requests. Cannot use the investigation endpoints or decrypt reporter identity. |

The backend checks the user's current account role, department, and active status. A stale JWT claiming that someone is still a CBI officer does not preserve access after their appointment changes. Sensitive corruption routes reject the existing legacy mock-token bypass.

### Appointing a CBI officer

In `/admin`, open **Officer Designation & Organization Allocation**, select **Crime Branch Investigation (CBI)** under **Assign Department / Organization**, and appoint the officer by email.

CBI is also available in the existing officer transfer dropdown, registered-user promotion dropdown, and Edit Officer department preset. The existing appointment API saves the assignment and creates the CBI department record when needed. There is no separate CBI login or user system.

## 3. Citizen Submission and Identity Protection

The navbar's **Corruption Reporting** link opens `/corruption`. The form collects:

- Report title and description.
- Category: Bribery, Misuse of Public Funds, Abuse of Power, Fraud, or Others.
- Accused department or organization and location.
- One optional evidence image: JPG, PNG, or WebP, up to 5 MB.
- Identity disclosure preference.

After JWT authentication and citizen-role validation, the server validates the fields and saves a private case. Submitted account identifiers are not trusted; conditional identity encryption uses the authenticated account instead. Database failures return an error rather than a mock submission success.

### Anonymous Reporting — default

No citizen user ID, name, email, phone, or other account identity is stored against the report. The submission audit event also has no citizen identifier. The schema rejects an encrypted identity on an anonymous report.

Investigation uses the submitted description and evidence. Anonymous reports cannot receive identity disclosure requests, and the officer interface provides no disclosure controls for them.

Authentication confirms that a citizen may submit; it does not create an account-to-report association in this mode. Citizens must still avoid identifying details in their report text and evidence.

### Court-Authorized Identity Disclosure

The server encrypts the authenticated citizen's account ID, name, email, and phone using Node.js's built-in `crypto` module:

- **AES-256-GCM** with a 32-byte environment key.
- A fresh random 12-byte initialization vector for each encryption.
- An authentication tag to detect changes to the encrypted data.
- The case ID as authenticated additional data, binding the encrypted identity to its case.

Only the encrypted identity is stored with the report. It is excluded from default database selections and normal API responses. Officers and administrators do not see the identity in their default views.

## 4. Private Evidence and Citizen Tracking

### Evidence handling

Citizen evidence is limited to images in both the frontend and backend. The backend checks file signatures, so renaming a PDF to an image filename does not make it valid evidence.

Uploads are buffered using the existing Multer dependency and stored privately in MongoDB. Original filenames are replaced with generic names such as `document.png`. A **SHA-256 hash** of the uploaded bytes is stored with the file metadata.

CBI officers download evidence through an authenticated endpoint. Before sending the file, the server recalculates its hash and rejects the download if it differs from the stored hash. File bytes are excluded from ordinary JSON responses, and corruption uploads do not use public Cloudinary URLs.

### Tracking credentials

For every successful submission, the server generates:

| Credential | Implementation |
|---|---|
| Case ID | `COR-` followed by 24 hexadecimal characters generated from 12 random bytes. |
| Private tracking token | 64 hexadecimal characters generated from 32 random bytes. Only its SHA-256 hash is stored in the database. |

The citizen receives both credentials after submission and can download a text receipt. They are kept in the current page session rather than saved in browser storage or an account-linked report list.

The tracker accepts the case ID and token in a **POST request body**, avoiding tokens in URLs. It compares the token hash using `crypto.timingSafeEqual` and returns the case title, status, reporting mode, and public progress remarks. It does not return reporter identity, evidence, detailed allegations, or internal audit events.

Tracking does not require login: possession of both credentials grants access to the limited progress view. Lost credentials cannot be recovered through the citizen's account.

## 5. Investigation Workflow

Each report automatically receives department code `CBI`. This is direct department routing; corruption reports do not use the regular grievance classifier, ward matching, or workload-based officer assignment. All active CBI officers can use the shared investigation queue.

When a CBI officer opens the existing `/officer` dashboard, it displays the corruption investigation workspace. The officer can inspect allegations and evidence, add public remarks, and advance the case through:

```text
Submitted → Under Investigation → Evidence Review → Closed
```

The backend allows the next lifecycle step or a same-status update with remarks. It rejects skipped steps and backward transitions. Closed investigations cannot be updated.

Each update adds a public progress event and a staff audit event. Mongoose optimistic concurrency prevents competing updates from silently overwriting one another.

## 6. Simulated Identity Disclosure

This workflow represents **simulated legal authorization for an academic demonstration**, not actual court authorization.

1. A CBI officer opens a court-authorized report and submits a disclosure reason plus a court order document. The interface accepts PDF, PNG, or JPEG documents up to 5 MB.
2. A separate disclosure request stores the requesting officer, reason, private court document, and `pending` status. Each officer may submit one request per case.
3. The administrator opens `/admin` → **Identity Disclosure Approvals**, reviews the reason and document, and records approval or rejection with decision remarks. A requester cannot approve their own request.
4. A pending request can receive one decision. Rejected requests cannot reveal identity; decided requests cannot be changed through this workflow.
5. After approval, only that request's officer can explicitly access the decrypted identity, provided they are still an active CBI officer. Approval does not grant identity access to other officers or administrators.
6. The server records successful identity access in the audit trail before returning personal information.

Anonymous reports are rejected by the backend at both the disclosure-request and identity-access stages, regardless of interface controls.

Audit actions include `report_submitted`, `investigation_updated`, `disclosure_requested`, `disclosure_approved`, `disclosure_rejected`, and `identity_accessed`. Report audit events and disclosure audit events are combined in the investigation view.

## 7. Main Implementation Files

| File | Responsibility |
|---|---|
| `frontend/app/corruption/page.tsx` | Citizen reporting form, reporting-mode selection, tracking receipt, and private tracker. |
| `frontend/components/corruption/InvestigationDashboard.tsx` | CBI investigation queue, case details, updates, disclosure requests, and authorized identity access. |
| `frontend/components/corruption/DisclosureApprovals.tsx` | Administrator's simulated approval and rejection interface. |
| `frontend/components/corruption/ReportProgress.tsx` | Shared progress display and audit trail. |
| `frontend/services/corruption.ts` | API requests and authenticated private downloads. |
| `frontend/types/corruption.ts` | Frontend report, disclosure, status, and tracking types. |
| `frontend/app/admin/page.tsx`, `frontend/types/index.ts` | CBI appointment, transfer, promotion, and officer editing options. |
| `backend/src/models/CorruptionReport.js` | Separate report and disclosure-request schemas, private file fields, validation, and indexes. |
| `backend/src/controllers/corruptionController.js` | Submission, tracking, investigation updates, disclosure decisions, and private downloads. |
| `backend/src/services/corruptionSecurity.js` | Encryption/decryption, hashes, file signatures, permissions, lifecycle validation, and response allowlists. |
| `backend/src/middleware/corruptionMiddleware.js` | Investigation authorization, upload limits, and rate limiting. |
| `backend/src/routes/corruptionRoutes.js` | Feature routes and their access checks. |
| `backend/src/config/corruption.js` | CBI department code, categories, and investigation statuses. |

The existing authentication middleware, officer appointment controller, route index, navbar, and grievance-routing catalog were extended. CBI is excluded from the regular public grievance department catalog.

### Main API endpoints

All paths below are relative to `/api/v1/corruption`.

| Method and path | Purpose and access |
|---|---|
| `POST /` | Authenticated citizen submission; optional multipart `evidence` image. |
| `POST /track` | Limited progress lookup using a case ID and private tracking token. |
| `GET /` and `GET /:caseId` | CBI investigation queue and case details. |
| `PATCH /:caseId` | CBI status/remarks update. |
| `GET /:caseId/evidence` | CBI-only, integrity-checked evidence download. |
| `POST /:caseId/disclosures` | CBI disclosure request with `reason` and multipart `courtOrder`. |
| `GET /disclosures` | Administrator's disclosure approval queue. |
| `PATCH /disclosures/:requestId` | Administrator approval or rejection with remarks. |
| `GET /disclosures/:requestId/court-order` | Private document download for an administrator or the requesting CBI officer. |
| `POST /disclosures/:requestId/identity` | Audited identity access for the approved requesting CBI officer. |

Corruption responses use `Cache-Control: no-store`. Application request logging is skipped for corruption routes, and feature error handling avoids logging private request bodies or exposing encrypted identity and file contents.

## 8. Setup, Testing, and Limitations

The existing MongoDB connection and `JWT_SECRET` must be configured. Court-authorized reporting additionally requires the following in `backend/.env`:

```env
CORRUPTION_IDENTITY_KEY=<exactly_64_hexadecimal_characters>
```

Generate a key once using:

```bash
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

A normal password or short secret is not a valid key. Keep the generated key private and stable; changing or losing it prevents decryption of existing identities. Anonymous submissions do not require this identity-encryption key. `npm run dev` in `backend/` watches source files and `.env` changes; production configuration changes require the backend to reload them.

Run backend tests with `cd backend && npm test`. The corruption unit tests cover encryption, tampering, anonymous storage, identity permissions, tracking, file validation, and rate limiting. Database/API tests additionally cover persistence, investigation updates, disclosure decisions, evidence downloads, and CBI appointments. Integration tests require an explicit `MONGODB_TEST_URL` and create/remove their own temporary database on that test server.

The prototype has these practical limits:

- Free text, evidence content, embedded metadata, timestamps, and infrastructure logs can reveal a reporter. Complete anonymity is not guaranteed.
- Only the conditional account identity is encrypted by this feature. Report text, evidence, and court documents are private database records but are not encrypted by this application feature.
- The server key holder and database operators remain trusted. File hashing detects differences from the stored hash; it does not establish authenticity or stop someone with database access from replacing both bytes and hash.
- Rate limits are in-memory and per process: 5 submissions per account, 20 tracking attempts per IP, 10 disclosure requests per officer, 10 identity accesses per officer, and 120 authenticated feature API calls per account, each per 15 minutes. They reset on restart and are not shared across server instances.
- Court order verification, malware scanning, metadata removal, key rotation, tamper-proof audits, appeals, and multi-authority approvals are outside this basic implementation.
