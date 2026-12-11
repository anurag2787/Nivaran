# Deadline Escalation: Working and Implementation

## 1. Purpose

Every unresolved grievance has a resolution deadline based on its **category** and **priority**. A background scheduler checks for overdue complaints. If a complaint is still unresolved when its deadline passes, it is escalated one step up the authority chain:

```
Assigned officer (L0) → Department supervisor (L1) → Department head (L2) → Municipal administrator (L3)
```

Each escalation gives the new authority a fresh response window, records a history entry, adds a public timeline event and sends in-app notifications. Administrators configure deadlines, the chain and the people at each level.

## 2. Deadlines and Priority

- New complaints start at **L0** with `dueAt = submission time + deadline[category][priority]`.
- Every complaint has a `priority` of `low`, `medium` (default), `high` or `critical`. Citizens cannot choose it. An administrator changes it from the complaint modal (`PATCH /api/v1/issues/:id/priority`).
- While a complaint is still at L0, a priority change recalculates its deadline from the original submission time. That can make it overdue at once. After an escalation, the priority is still recorded, but the current authority keeps its response window.
- Deadline changes in the policy apply to complaints filed afterwards. Existing deadlines are not rewritten.

Default deadlines (hours), editable in **Admin → Deadline Escalations**:

| Category | Critical | High | Medium | Low |
|---|---|---|---|---|
| roads | 24 | 72 | 120 | 168 |
| sanitation | 12 | 24 | 48 | 72 |
| water | 12 | 24 | 48 | 96 |
| electricity | 6 | 24 | 48 | 72 |
| education | 48 | 96 | 168 | 240 |
| other | 24 | 72 | 120 | 168 |

Default response windows after escalation: supervisor 48 h, department head 48 h, municipal administrator 72 h.

## 3. Which Complaints Are Checked

| Status | Escalates? | Reason |
|---|---|---|
| `submitted`, `assigned`, `in_progress`, `reopened` | Yes | Still the authority's responsibility |
| `awaiting_verification` | No (paused) | Waiting for the citizen, not the authority |
| `resolved`, `rejected` | No | Closed |

A reopened complaint whose deadline has already passed is escalated on the next check. A complaint at L3 is never escalated further. It stays on the dashboard's overdue list until it is resolved.

## 4. Authorities and the Hierarchy

| Level | Who | Configured in |
|---|---|---|
| L0 Assigned officer | The complaint's current `assignedOfficer` | Existing routing/assignment |
| L1 Department supervisor | `Department.supervisorId` | Admin → Deadline Escalations → Department escalation authorities |
| L2 Department head | `Department.headOfficerId` (existing field) | Same table |
| L3 Municipal administrator | `EscalationPolicy.municipalAdministratorId`, or **all active administrators** when unset | Escalation policy → Accountable administrator |

- Supervisors and heads must be **active officers of the same department** or administrators. This is checked when the setting is saved and again at escalation time. An officer who has been transferred or deactivated is skipped.
- An administrator can **disable** L1 or L2. L0 and L3 are required.
- If a level is disabled or has no active appointee, the complaint skips to the next level. The skip and its reason are recorded in the history (e.g. "Department supervisor skipped (no active appointee configured)").
- After escalation, the new L1/L2 authority can see the complaint in their officer queue (`assignedTo=me`), update its status and transfer it, alongside the assigned officer. The assigned officer is not removed.

## 5. Scheduler

- **Long-running server** (`npm start` / `npm run dev`): `server.js` starts an in-process timer (`services/escalation/scheduler.js`). It checks every `ESCALATION_CHECK_INTERVAL_MINUTES` (default 15) and runs once as soon as MongoDB connects.
- **Serverless (Vercel)**: timers don't survive between requests. Set `CRON_SECRET` and have a cron job call `GET /api/v1/escalations/cron` with `Authorization: Bearer <CRON_SECRET>`. Vercel Cron sends that header automatically when `CRON_SECRET` is set in the project. Note that Hobby plans only allow daily cron jobs.
- **Manually**: administrators can click **Run escalation check now**, or call `POST /api/v1/escalations/run`.
- Each run processes up to `ESCALATION_BATCH_SIZE` (default 100) of the most overdue complaints. Each complaint moves at most one step per run.
- Set `ESCALATION_SCHEDULER=off` to disable the in-process timer, for example when a development server uses a shared database. Note that `dotenv` values in `backend/.env` take precedence over shell variables in this project.

### First run on an existing database

Complaints filed before this feature have no deadline. On its first run the scheduler gives every open complaint a deadline measured from its **original submission time**, so long-open complaints are overdue immediately and escalate on that same run. When no supervisors or heads are configured, they go straight to the municipal administrator. To roll out gradually, configure department authorities first, and consider disabling escalation in the policy until the backlog has been reviewed.

## 6. Preventing Duplicate Escalations

- Each escalation is one atomic `findOneAndUpdate`. It only matches if the complaint still has the **same status, level and deadline** that were read. A second worker (another server instance, the cron endpoint, a manual run), a resolution or a priority change in between turns the update into a no-op.
- History, the timeline event and the new deadline are written in that same update, so they can't diverge.
- An in-process flag stops overlapping runs on one server.
- Notifications carry a unique `dedupeKey` (`escalation:<issue>:<level>:<recipient>`), so a notification is delivered at most once per person per level.

## 7. Notifications

In-app only (no email or SMS integration exists in the project). Each escalation notifies:

| Recipient | Message |
|---|---|
| New authority (or all administrators at L3 when none is configured) | The complaint is now escalated to you; act by the new deadline |
| Previous authority (the assigned officer at L0) | The complaint was escalated past you |
| Citizen reporter | Your complaint was escalated to the <level> |

The bell icon in the navbar polls `GET /api/v1/notifications` every minute. If saving a notification fails, it is logged and the escalation is not undone.

## 8. History and Visibility

Each history entry stores `fromLevel`, `toLevel`, `previousAuthority` and `currentAuthority` (level, label, user ID, name), `reason`, `missedDueAt`, `nextDueAt`, `skippedLevels`, `trigger` (`scheduler` or `manual_run`) and `escalatedAt`.

- **Administrators and the complaint's managers** (assigned officer, current escalation authority) see the full history.
- **Citizens and the public** see levels, roles, reasons and times, but not officials' names or IDs. The public timeline shows "Resolution deadline missed. Escalated to the <level>."

## 9. Dashboards

- **Admin → ⏰ Deadline Escalations**: overdue / due-in-24 h / escalated / at-administrator counts, open complaints per level, the overdue list (click a row to manage the complaint), recent escalations, the policy editor and the department authority table.
- **Admin → Master Grievances Ledger**: a Priority / Deadline column.
- **Officer taskboard**: an Overdue stat card and tab, deadline strips on each card, and complaints escalated to the signed-in officer.
- **Complaint modal and public complaint page**: deadline, escalation level stepper and history. Administrators can also change the priority here.

## 10. Main Implementation Files

| File | Responsibility |
|---|---|
| `backend/src/config/escalation.js` | Levels, priorities, default deadlines, excluded statuses, scheduler settings |
| `backend/src/models/EscalationPolicy.js` | Administrator-managed policy (single `key: "default"` document) |
| `backend/src/models/Notification.js` | In-app notifications |
| `backend/src/models/Issue.js`, `Department.js` | `priority`, `escalation` subdocument; `supervisorId` |
| `backend/src/services/escalation/policy.js` | Policy defaults/merging, validation, deadline calculation |
| `backend/src/services/escalation/index.js` | Authority resolution, atomic escalation, backfill, run status |
| `backend/src/services/escalation/scheduler.js` | In-process timer |
| `backend/src/controllers/escalationController.js` | Policy, department authorities, overview, manual and cron runs |
| `backend/src/controllers/notificationController.js` | List / mark notifications read |
| `frontend/components/escalation/*` | Dashboard, settings, complaint panel, badges |
| `frontend/components/layout/NotificationBell.tsx` | Navbar notifications |

### API endpoints

| Method & path | Access | Purpose |
|---|---|---|
| `GET /api/v1/escalations/overview` | Admin | Dashboard counts, overdue list, recent escalations, scheduler status |
| `GET /api/v1/escalations/policy` | Admin | Policy, department authorities, eligible staff |
| `PUT /api/v1/escalations/policy` | Admin | `{ enabled?, deadlines?: {category: {priority: hours}}, levels?: [{key, enabled?, responseHours?}], municipalAdministratorId? }`. Whole hours, 1–8760 |
| `PUT /api/v1/escalations/departments/:code` | Admin | `{ supervisorId?, headOfficerId? }` (`null` clears) |
| `POST /api/v1/escalations/run` | Admin | Run a check now |
| `GET /api/v1/escalations/cron` | `Authorization: Bearer <CRON_SECRET>` | Scheduled run for serverless hosts |
| `PATCH /api/v1/issues/:id/priority` | Admin | `{ priority, remarks? }`. Returns `409` if the complaint was escalated meanwhile |
| `GET /api/v1/notifications` | Authenticated | `?unread=true&limit=30`. Returns `{ notifications, unreadCount }` |
| `PATCH /api/v1/notifications/:id/read`, `PATCH /api/v1/notifications/read-all` | Authenticated | Mark one or all of your own notifications as read |

## 11. Testing

```bash
cd backend
npm test                                   # unit tests (escalation.test.js) always run
MONGODB_TEST_URL="mongodb://127.0.0.1:27017/?directConnection=true" npm test   # + integration tests
```

`test/escalation.integration.test.js` uses its own temporary database. It covers the full chain, concurrent workers, resolution races, excluded statuses, skipped levels, legacy backfill, policy/authority validation, priority recalculation, visibility, notifications and the cron secret. Like the routing tests, it needs a replica set.
