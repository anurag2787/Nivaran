# Nivaran -- Civic Grievance Resolution & Public Accountability Platform

> **One platform. Every voice. Visible change.**  
> A transparent, human-centered civic grievance registration, tracking, and municipal workflow resolution system designed to connect citizens, municipal field officers, and city administrators.

---

## 🌟 Key Features & User Roles

### 1. 👥 Citizen Workspace (`/citizen`, `/citizen/report`, `/citizen/my-issues`)
- **Grievance Registration**: Report municipal issues with photo evidence and street addresses; categories are identified automatically from the complaint text.
- **GPS Location Detection**: One-click automatic coordinate detection with reverse-geocoded locality, area, and city.
- **Live Grievance Tracking**: Real-time status progression (`Submitted` → `Assigned` → `In Progress` → `Awaiting Verification` → `Resolved`).
- **Community Support**: Citizens can upvote/support reported issues in their ward to prioritize civic attention.
- **Welfare Schemes Directory (`/schemes`)**: Discover government welfare initiatives filtered by category with direct links to official ministry portals.

### 2. 👷 Field Officer Console (`/officer`)
- **Authoritative Department Jurisdiction**: Officers operate under locked jurisdictions assigned exclusively by Municipal Administrators (e.g. PWD, Solid Waste, Water & Sewage).
- **Active Task Queue**: View and manage unresolved civic complaints allotted to their specific department.
- **Evidence-Based Resolution**: Mark issues resolved by providing required remediation remarks and optional verification photos.
- **Inter-Departmental Reallocation**: If an issue falls outside their agency, officers can reallocate it to the correct department with official transfer notes.

### 3. 🛡️ Municipal Admin Console (`/admin`)
- **Officer & Agency Head Appointments**: Designate municipal officers by email or promote any registered citizen with 1 click.
- **Full Officer Details Editing**: Edit officer name, official email, contact phone, department preset, and custom organization title (e.g. *Delhi Jal Board - Central Zone*).
- **Master Grievance Ledger**: Inspect complete audit trails, override statuses, and reassign agencies.
- **Performance Breakdown**: Live resolution audit ratios across municipal agencies.

### 4. 🌓 Theme & Accessibility
- **Dark / Light Mode**: Unified theme engine with zero-flicker pre-hydration bootstrap.
- **Responsive Layout**: Tailored for both desktop control centers and mobile field reporting.

### 5. 🔀 Automated Complaint Routing
- **Hybrid Classification**: Automatically identify complaint categories and departments using weighted title/description keywords, synonyms, phrases, normalization, and conservative fuzzy matching for spelling mistakes.
- **Geographical Jurisdiction**: Match citizen GPS coordinates against configured municipal ward/zone boundaries using MongoDB geospatial queries.
- **Workload-Based Assignment**: Select an active officer in the department and jurisdiction with the fewest unresolved complaints; ties use least-recently-assigned order.
- **Administrative Review**: Preserve uncertain classifications, overlapping/missing jurisdictions, and complaints without eligible officers in the existing admin ledger.
- **Check Before Submitting**: After filling the complaint, check the suggested department, keep it or choose another, then confirm the choice to enable Submit. Editing complaint details requires another check.
- **Explainable Decisions**: Administrators can inspect heuristic scores, matched keywords, assignment reasons and audit history, then override the department or select an eligible officer.
- **No AI API Costs**: Deterministic local algorithms and existing MongoDB/Mongoose functionality; no new runtime dependencies or external AI calls.

### 6. 🔒 Corruption Reporting (`/corruption`)
- **Authenticated Citizen Reports**: Submit a title, description, corruption category, accused department/organization, location and optional private evidence. Cases stay separate from the public grievance directory.
- **Anonymous Reporting (Default)**: No citizen user ID, name, email or other account information is stored against the report. Identity disclosure is unavailable.
- **Court-Authorized Reporting**: Account identity is encrypted with AES-256-GCM and hidden from normal officer and administrator responses.
- **Crime Branch Investigation Officers**: Appoint officers to the **Crime Branch Investigation (`CBI`)** designation through the existing admin appointment form. Their existing `/officer` dashboard becomes a restricted investigation workspace.
- **Investigation & Private Tracking**: Follow `Submitted` → `Under Investigation` → `Evidence Review` → `Closed`, with public investigation remarks. Citizens use a case ID and private tracking token rather than an account-linked ledger.
- **Simulated Legal Authorization**: Investigators submit a reason and court order document. Administrators approve/reject in the existing admin dashboard; only the approved requesting investigator can access decrypted identity. Requests, decisions and identity access are audited.
- **Private Evidence & Integrity**: Citizen evidence accepts JPG, PNG and WebP images. Court orders accept documents. Uploads are stored privately in MongoDB, with SHA-256 hashes checked before authorized downloads. No new dependencies or court integration are required.

---

## 🛠️ Technology Stack

| Layer | Technologies |
|---|---|
| **Frontend** | Next.js 16 (App Router, Turbopack), React 19, TypeScript, Tailwind CSS |
| **Backend** | Node.js, Express.js |
| **Database** | MongoDB with Mongoose |
| **Authentication** | JWT (JSON Web Tokens) & bcryptjs |
| **Icons & Media** | Lucide React, Unsplash |
| **Deployment** | Vercel (Configured for both Frontend and Backend) |

---

## 📁 Project Structure

```
Nivaran/
├── frontend/                     # Next.js 16 Web Application
│   ├── app/
│   │   ├── (public)/             # Landing page (/)
│   │   ├── admin/                # Administrator console
│   │   ├── citizen/              # Citizen workspace & reporting form
│   │   │   ├── my-issues/        # Citizen personal grievances ledger
│   │   │   └── report/           # Dedicated issue submission page
│   │   ├── officer/              # Field officer taskboard & resolution
│   │   ├── issues/               # Master public issues directory
│   │   │   └── [id]/             # Detailed issue view with timeline
│   │   ├── schemes/              # Government schemes directory
│   │   │   └── [id]/             # Detailed scheme overview
│   │   ├── login/                # Authentication login screen
│   │   ├── register/             # Citizen signup screen
│   │   ├── profile/              # User profile & organization credentials
│   │   └── transparency/         # City-wide civic transparency audit
│   ├── components/
│   │   ├── forms/                # IssueReportForm with GPS locator
│   │   ├── issues/               # IssueCard, IssueDetailModal
│   │   ├── layout/               # Navbar, Footer
│   │   ├── theme/                # ThemeProvider, ThemeToggle
│   │   └── ui/                   # Badges, Buttons, Cards, Inputs
│   ├── services/                 # Unified API client & fallback datasets
│   └── types/                    # Shared TypeScript interfaces & types
├── backend/                      # Express.js REST API
│   ├── src/
│   │   ├── config/               # Database connection (MongoDB Mongoose)
│   │   ├── controllers/          # authController, issueController, statsController
│   │   ├── middleware/           # authMiddleware, errorHandler
│   │   ├── models/               # User, Issue, Department, Scheme schemas
│   │   ├── routes/               # authRoutes, issueRoutes, statsRoutes, schemeRoutes
│   │   └── utils/                # Standardized response envelopes
│   ├── server.js                 # Server entry point with CORS & routes
│   └── vercel.json               # Serverless deployment configuration
├── docs/                         # Architecture & API specifications
│   ├── API.md                    # REST endpoint documentation
│   ├── DATABASE.md               # MongoDB schemas & data models
│   └── STATUS-FLOW.md            # Grievance lifecycle state machine
└── README.md
```

---

## ⚡ Prerequisites

Make sure you have the following installed on your machine:

- **Node.js**: **>= 20.9.0** *(Required for Next.js 16)*
- **npm**: **>= 10.0.0**
- **MongoDB**: MongoDB Atlas URI or local MongoDB instance running on port 27017

> **Tip (Using NVM on Linux/macOS)**:
> ```bash
> nvm use 20   # Switch to Node 20 if multiple versions are installed
> ```

---

## 🚀 Getting Started (Step-by-Step)

### 1. Clone the Repository

```bash
git clone https://github.com/anurag2787/Nivaran.git
cd Nivaran
```

---

### 2. Configure Environment Variables

#### Backend Environment (`backend/.env`)
Create a `.env` file in the `backend/` directory:

```bash
cd backend
cp .example.env .env
```

Edit `backend/.env` with your values:
```env
PORT=5000
NODE_ENV=development
MONGODB_URL=mongodb+srv://<username>:<password>@<cluster>.mongodb.net/nivaran?retryWrites=true&w=majority
JWT_SECRET=your_secure_jwt_secret_key_here
CLIENT_URL=http://localhost:3000
CORRUPTION_IDENTITY_KEY=<64_hex_characters_generated_from_32_random_bytes>
```

Generate the corruption identity key once with `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`. Keep it in backend environment variables, never in frontend code or version control. Keep the same key to decrypt existing identities. Anonymous submissions do not need this encryption key; court-authorized submissions fail safely if it is absent or invalid. A configured `JWT_SECRET` is required for all authenticated corruption endpoints; legacy unsigned mock tokens are rejected.

#### Frontend Environment (`frontend/.env.local`)
Create a `.env.local` file in the `frontend/` directory:

```bash
cd ../frontend
cp .example.env .env.local
```

Edit `frontend/.env.local`:
```env
NEXT_PUBLIC_API_URL=http://localhost:5000/api/v1
```

---

### 3. Install Dependencies & Run the Project

You will need **two terminal tabs/windows**:

#### Terminal 1 -- Start the Backend Server:
```bash
cd backend
npm install
npm start
# Or for auto-reloading: npm run dev
```
> Server runs at: **`http://localhost:5000`**  
> Health check: **`http://localhost:5000/api/v1/health`**

#### Terminal 2 -- Start the Frontend Application:
```bash
cd frontend
npm install
npm run dev
```
> Web Application opens at: **`http://localhost:3000`**

---

## 🔀 Automated Routing Setup & Workflow

### 1. Configure Real Department Boundaries

Routing uses the existing `departments` collection. Text classification also uses the application’s existing department presets, so an empty collection does not turn every complaint into Civic Amenities. Previewing is read-only; the first submitted complaint for a missing preset creates that department record with no invented ward boundaries or officers. Configure active departments with their existing codes (`PWD`, `DJB`, `LMC`, `MVVNL`, `EDU`, `CIVIC`) and `categoriesHandled`. Each department needs a `jurisdictions` array containing `{ code, name, boundary }` for each authoritative ward or zone. `boundary` must be a valid GeoJSON `Polygon` or `MultiPolygon` with closed rings in **[longitude, latitude]** order. Use verified municipal boundaries; no ward data is generated or seeded automatically.

For example, in `mongosh`, after loading your municipality's real GeoJSON FeatureCollection into `municipalBoundaries`:

```javascript
// Map these property names to the fields in your verified municipal dataset.
const waterWards = municipalBoundaries.features.map((feature) => ({
  code: feature.properties.ward_code,
  name: feature.properties.ward_name,
  boundary: feature.geometry,
}));
db.departments.updateOne(
  { code: "DJB" },
  { $set: { name: "Jal Sansthan (Water & Sewage)", categoriesHandled: ["water"], isActive: true, jurisdictions: waterWards } },
  { upsert: true }
);
db.departments.createIndex({ "jurisdictions.boundary": "2dsphere" });
```

Configure each department's own coverage separately. In the existing admin **Edit Officer** dialog, set the officer's jurisdiction codes and active availability. Codes must exist in that officer's department. Existing officers without jurisdiction codes remain available for legacy complaint workflows, but receive no new automatic assignments until configured. Changing department clears old jurisdiction codes unless valid replacement codes are supplied.

### 2. Configure Classification & Database Support

- Edit `backend/src/config/routing.js` for default department dictionaries and scoring weights. A department's optional `routingKeywords: [{ term, weight }]` replaces its default dictionary when non-empty; `categoriesHandled` overrides its preset categories when non-empty.
- Title matches have weight **1.5**, description matches **1**, and fuzzy matches retain **70%** of the keyword weight. New submissions infer the category from complaint text and show the detected department before submission. Citizens can keep that department or explicitly choose another; the confirmed department’s primary category is saved with the complaint. Uncertain cases retain `other` for administrative review. Existing stored category hints remain supported for legacy routing and can add **2** points when they agree. Repeated copies of a keyword in the same field do not increase its score. Phrases take precedence over overlapping single words.
- Fuzzy matching permits one edit or adjacent transposition only for words of at least five characters with the same initial letter. Unrelated/short words and broad substring matches are excluded.
- At least **4** points of text evidence are required. Confidence combines capped text strength and separation from the next department. Their weights (50% and 35%) are normalized when no category hint is available. Legacy category hints can contribute the remaining 15%. This is a policy heuristic, **not a statistically validated probability**.
- Set `ROUTING_CONFIDENCE_THRESHOLD` (default `0.65`) and `ROUTING_MINIMUM_MARGIN` (default `0.2`) in the backend environment. Values must be between 0 and 1.
- Use MongoDB Atlas or a local **replica set** for transactional assignment. A standalone MongoDB instance still saves complaints, but automatic routing falls back to administrative review. Transactions coordinate competing submissions across Vercel instances; no background worker or process-local assignment lock is required. See [MongoDB transaction concurrency guidance](https://www.mongodb.com/docs/manual/core/transactions-production-consideration/) and [GeoJSON intersection rules](https://www.mongodb.com/docs/manual/reference/operator/query/geointersects/).
- New submissions require authentication and a successful database save. Database/network failures are reported to the form; temporary local data is no longer presented as a successfully filed complaint. Existing demo issue fixtures remain viewable; automatic routing and reassignment use persisted complaints and configured departments.

### 3. Example Complaint Lifecycle

A citizen reports **“Water is leaking from a broken pipeline near my house”**:

1. Fill in the complaint details and click **Check department**. The server normalizes the title/description and matches `water`, `leak` and `pipeline` without saving a complaint.
2. Score every active configured department using the complaint text and infer the **Water** category when the classification passes the confidence checks.
3. Show **DJB / Water & Sewage** as the suggestion. The citizen can select another active department or administrative review, then confirm the choice and click **Submit**. The server validates the choice and saves its category and department before officer assignment begins.
4. Intersect the citizen's GPS point with DJB's configured ward boundaries.
5. Find active DJB officers appointed to that ward, count their unresolved complaints, and choose the lowest workload (then the oldest assignment).
6. Atomically save department, officer, assignment time, status `assigned`, and an explanatory audit event.
7. Citizens see the assigned department/status. Administrators see the detailed decision and can override it with a mandatory remark. If GPS cannot identify the ward, they can explicitly supply a manually verified code from the department’s configured jurisdictions. Transfers clear the previous officer and run jurisdiction/workload checks for the destination department.

Insufficient/ambiguous text, missing/invalid coordinates, absent/overlapping/out-of-area boundaries, unavailable officers, or routing failures leave the saved complaint awaiting administrative review. The admin ledger's **Routing queue** filter includes both review and interrupted pending complaints. Retrying a routing operation for an already processed complaint does not duplicate its assignment.

### 4. Routing Tests

```bash
cd backend
npm test

# Include database/API/concurrency integration tests on a separate replica-set server:
MONGODB_TEST_URL='mongodb://127.0.0.1:27018/?replicaSet=rs0&directConnection=true' npm test
```

The integration suite creates a unique temporary database on the explicitly configured test server and removes only that database afterward. Without `MONGODB_TEST_URL`, database integration tests are skipped. Unit tests require no database. No libraries or paid services were added for routing or testing.

---

## 🔒 Corruption Reporting Setup & Demonstration

1. Start the existing MongoDB, backend and frontend services. Configure `JWT_SECRET` and `CORRUPTION_IDENTITY_KEY` as described above. Reports and disclosure requests require successful database saves; this feature has no offline/mock success fallback.
2. In `/admin` → **Officer Designation & Organization Allocation**, choose **Crime Branch Investigation (CBI)** in **Assign Department / Organization** and appoint the officer. The same CBI option is available in the officer roster's transfer dropdown, the registered-user promotion dropdown and the Edit Officer department preset. This creates the department record when needed. No geographical jurisdiction codes are required for corruption investigations. CBI is excluded from regular grievance department routing.
3. Sign in as a citizen and open **Corruption Reporting** in the navbar. Submit in **Anonymous Reporting** mode (default) or select **Court-Authorized Identity Disclosure**. Optional evidence accepts one JPG, PNG or WebP image up to **5 MB**; PDFs and other documents are rejected by the backend. Original filenames are replaced with generic names to avoid retaining names in filenames; embedded file metadata is not stripped.
4. Save the displayed case ID and private tracking token, or download the receipt. The plaintext token is shown in the submission session only; the database stores its SHA-256 hash. Credentials are not saved in browser storage or associated with the citizen's account. Lost credentials cannot be recovered through the account. Anyone possessing both can view the case title, status and public progress remarks using `/corruption`.
5. Sign in as the appointed investigator and use `/officer` to inspect reports/evidence, advance the lifecycle and add public remarks. Status steps must proceed in order; remarks can also be added without changing status. Closed reports cannot be updated. Ordinary municipal officers and administrators cannot use the investigation endpoints.
6. For a court-authorized report, submit a disclosure reason and demonstration court order document (PDF, PNG or JPEG, up to 5 MB). Each officer can submit **one request per case**. Anonymous reports cannot receive disclosure requests.
7. In `/admin` → **Identity Disclosure Approvals**, review the request and document, then record approval or rejection with remarks. This is explicitly a **simulated legal authorization mechanism**, not a real court process. Administrators do not receive decrypted identity. Decisions are final for that request.
8. The approved requesting officer can explicitly access the identity in the investigation view. Other officers cannot use that approval. Current role, designation and active status are checked against the existing account on each request. Submission, investigation updates, disclosure requests, decisions and successful identity access appear in the audit trail; citizen submission audit events contain no account identifier.

### Academic Prototype Limitations

- This implementation does **not guarantee complete anonymity** and is not connected to any government agency or court. Free text, evidence content, embedded document metadata, timestamps and infrastructure/network logs can identify a reporter. Avoid personal details in report content and public remarks. Application request logging is disabled for corruption routes; infrastructure logging must be configured separately.
- Identity encryption protects the account identity field at rest. Reports, evidence and court documents are stored as private MongoDB records, not encrypted by this feature. Database operators and anyone with the server encryption key remain trusted. Deploy with HTTPS and suitable database access controls.
- Encryption key rotation, legal verification, malware scanning, redaction, account-linked recovery and multi-authority approval are outside this basic demonstration. A lost/replaced encryption key makes previously encrypted identities unreadable.
- Rate limits are basic per-process, in-memory limits: 5 submissions, 20 tracking attempts, 10 disclosure requests/identity accesses and 120 authenticated corruption API calls per 15 minutes. They reset on restart and are not shared across serverless instances. Only hashed identifiers are kept in the temporary limiter buckets.
- Evidence hashes detect changes against the stored hash; they do not prove authenticity or prevent a database operator from replacing both file and hash. There is no tamper-proof audit infrastructure.
- Existing named demo accounts use the project's existing demonstration authentication. Use real registered accounts and an administrator-appointed officer for a meaningful demonstration; never deploy the prototype as a real whistleblower service without a broader security and operational review.

---

## 🔑 Pre-Configured Demo Accounts

For fast review and testing without manual registration, Nivaran includes pre-seeded demo accounts. You can also click the **"Quick Demo Accounts"** shortcut buttons directly on the `/login` page:

| Role | Email | Password | Permissions & Dashboard |
|---|---|---|---|
| **Citizen** | `citizen@example.com` | `password123` | Report issues, track personal grievances, view resolution progress (`/citizen`) |
| **Field Officer** | `officer@example.com` | `password123` | Department-locked taskboard, resolve issues with evidence, reallocate departments (`/officer`) |
| **Administrator** | `admin@example.com` | `password123` | Appoint officers, edit officer organization credentials, master audit ledger (`/admin`) |

---

## 🌐 API Endpoints Reference

All backend API routes are prefixed with `/api/v1`:

### Authentication & Officers (`/api/v1/auth`)
- `POST /auth/register` -- Register a new citizen account
- `POST /auth/login` -- Login and receive JWT bearer token
- `GET /auth/me` -- Retrieve current authenticated user profile
- `GET /auth/officers` -- List all active appointed municipal officers
- `GET /auth/users` -- List registered users directory (Admin access)
- `POST /auth/assign-officer` -- Appoint or update officer details & department jurisdiction

### Grievances & Issues (`/api/v1/issues`)
- `GET /issues` -- Fetch issues with optional filtering (`status`, `category`, `search`, `sortBy`)
- `GET /issues/mine` -- Fetch grievances filed by the logged-in citizen
- `GET /issues/:id` -- Get detailed issue data with timeline events
- `POST /issues` -- Submit a new grievance
- `PATCH /issues/:id/status` -- Update issue status with remarks and evidence
- `PATCH /issues/:id/assign` -- Reallocate issue to another municipal department
- `POST /issues/:id/support` -- Toggle citizen support/upvote on an issue

### Welfare Schemes (`/api/v1/schemes`)
- `GET /schemes` -- List welfare schemes with category filtering
- `GET /schemes/:id` -- Get scheme details and application eligibility

### Private Corruption Reports (`/api/v1/corruption`)
- `POST /corruption` -- Citizen-only multipart submission (`evidence` is optional); returns case ID and private tracking token once
- `POST /corruption/track` -- Track using `{ caseId, trackingToken }` in the request body; no token in URLs
- `GET /corruption?page=1` -- CBI officers only; paginated private investigation queue
- `GET /corruption/:caseId` -- CBI officers only; report details, disclosure requests and audit events
- `PATCH /corruption/:caseId` -- CBI officers only; `{ status, remarks }` investigation updates
- `GET /corruption/:caseId/evidence` -- CBI officers only; private download with SHA-256 integrity verification
- `POST /corruption/:caseId/disclosures` -- CBI officers only; multipart `reason` and required `courtOrder`
- `GET /corruption/disclosures?page=1` -- Admin-only paginated simulated authorization queue
- `PATCH /corruption/disclosures/:requestId` -- Admin-only `{ status: "approved" | "rejected", remarks }` decision
- `GET /corruption/disclosures/:requestId/court-order` -- Administrator or currently authorized requesting investigator only
- `POST /corruption/disclosures/:requestId/identity` -- Approved requesting CBI officer only; audited identity access

All corruption responses use `Cache-Control: no-store`. Files are returned through authenticated endpoints rather than public Cloudinary URLs. Tests run with the existing `cd backend && npm test` command; database integration tests require an explicit `MONGODB_TEST_URL` and use a temporary database.

### Platform Statistics (`/api/v1/stats`)
- `GET /stats/overview` -- Aggregated counts (Total, Resolved, Pending, Active Citizens)

---

## 🚢 Deployment Guide

### Deploying Frontend to Vercel
1. Import the repository in [Vercel](https://vercel.app).
2. Set **Root Directory** to `frontend`.
3. Framework Preset: **Next.js**.
4. Add Environment Variable:
   - `NEXT_PUBLIC_API_URL`: Your deployed backend URL (e.g. `https://your-backend.vercel.app/api/v1`).
5. Click **Deploy**.

### Deploying Backend to Vercel
1. Import the repository in Vercel as a new project.
2. Set **Root Directory** to `backend`.
3. The included `backend/vercel.json` automatically configures the `@vercel/node` serverless runtime.
4. Add Environment Variables:
   - `MONGODB_URL`: Your MongoDB Atlas connection string.
   - `JWT_SECRET`: A secure random string for JWT signing.
   - `CLIENT_URL`: Your deployed frontend URL (e.g. `https://your-frontend.vercel.app`).
   - `CORRUPTION_IDENTITY_KEY`: A stable private key of 64 hexadecimal characters (32 random bytes), required for encrypted corruption identities.
5. Click **Deploy**.

---

## 🛠️ Common Troubleshooting

### 1. `You are using Node.js 18.x. For Next.js, Node.js version ">=20.9.0" is required.`
- **Fix**: Next.js 16 requires Node 20+. Use NVM to switch:
  ```bash
  nvm install 20
  nvm use 20
  ```

### 2. Issues filed by citizen don't show up in "My Tracked Grievances"
- **Fix**: Make sure you are logged in (e.g. using `citizen@example.com` or your citizen account). Issues are linked directly to your authenticated user profile and reflected in real-time across both `/citizen` and `/citizen/my-issues`.

### 3. MongoDB connection error (`MongooseServerSelectionError`)
- **Fix**: Verify your MongoDB Atlas Network Access rules. Go to **MongoDB Atlas → Network Access → Add IP Address** and allow access from your current IP (or `0.0.0.0/0` for development).

### 4. `Endpoint POST /api/v1/corruption not found`
- **Fix**: Restart the backend after adding the corruption routes: run `npm run dev` in `backend/` to reload route changes automatically. Confirm `frontend/.env.local` points to that backend (`NEXT_PUBLIC_API_URL=http://localhost:5000/api/v1` for local development); restart Next.js after changing this value. A deployed backend must also include the new routes.

### 5. Identity encryption is unavailable even though the key is in `.env`
- **Fix**: `CORRUPTION_IDENTITY_KEY` must be exactly **64 hexadecimal characters**, representing 32 random bytes; a regular password or short secret is invalid. Generate it using the command in the environment setup section. Restart the backend after configuration changes; `npm run dev` watches `backend/.env` as well as the source files. Keep a working encryption key stable so previously encrypted identities remain readable.

---

## 📄 License

This project is licensed under the ISC License.
