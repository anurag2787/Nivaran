# Nivaran Civic Issue Status Lifecycle (Phase 1)

This document standardizes the status transitions, permissions, and rules across Nivaran.

---

## 1. Status Flow Diagram

```
[submitted] ──────► [assigned] ──────► [in_progress] ──────► [awaiting_verification] ──────► [resolved]
      │                                                                  │
      ▼                                                                  ▼
  [rejected]                                                        [reopened] ──────► [in_progress]
```

---

## 2. Status Definitions

1. **`submitted`**: Initial state when a citizen files a new report.
2. **`assigned`**: Hybrid routing or an administrator assigns the issue to a verified department and eligible officer.
3. **`in_progress`**: Field officer begins work, orders materials, or initiates remediation.
4. **`awaiting_verification`**: Officer submits resolution details & photo proof; citizen is prompted to confirm.
5. **`resolved`**: Citizen confirms resolution, or automatically marked resolved after validation period.
6. **`rejected`**: Admin marks as duplicate, out-of-scope, or invalid (mandatory remark required).
7. **`reopened`**: Citizen reports that the grievance was not resolved or problem persisted.

---

## 3. Permitted Transitions by Role

| Current Status | Target Status | Allowed Role | Notes |
| :--- | :--- | :--- | :--- |
| `submitted` | `assigned` | `admin` | Assigns department and optionally an officer |
| `submitted` | `rejected` | `admin` | Must provide reason |
| `assigned` | `in_progress` | `officer`, `admin` | Work commenced |
| `in_progress` | `awaiting_verification` | `officer`, `admin` | Requires resolution notes/proof |
| `awaiting_verification` | `resolved` | `citizen`, `admin` | Verified fix |
| `awaiting_verification` | `reopened` | `citizen`, `admin` | Citizen contests fix |
| `reopened` | `in_progress` | `officer`, `admin` | Further remediation initiated |

## 4. Automated Routing & Administrative Review

New authenticated submissions are durably saved as `submitted` with `routing.state=pending`. Successful classification, jurisdiction detection and officer assignment atomically set `status=assigned`, `routing.state=assigned` and append a routing audit event. Confidence values are policy heuristics, not probabilities.

Failed/uncertain routing keeps `status=submitted` and sets `routing.state=manual_review`, with the specific review reason. A confidently identified department may be retained for its administrative queue, but no officer is assigned until all geographical/availability checks pass. Interrupted `pending` complaints are also included in the admin review filter. No new lifecycle status was introduced.

Administrators can override departments and select eligible officers through the existing reassignment action with a mandatory remark. A manually verified, configured jurisdiction code can resolve missing/ambiguous GPS review cases and is recorded explicitly in the explanation. Current assignees can transfer complaints to another configured department. Transfers clear the previous officer, check destination jurisdiction and rerun workload selection; missing coverage/officers sends the complaint back to review. Each routing event records an internal snapshot in the existing timeline. Citizens see assignment/review state and public timeline remarks; internal scores and explanations are restricted to administrators.

Legacy complaints without routing metadata keep their existing department workflow. New routing operations are idempotent once automatic processing has completed; manual overrides are explicit audited operations.

## 5. Deadline Escalation

Escalation adds no new status. While a complaint is `submitted`, `assigned`, `in_progress` or `reopened`, a missed deadline escalates it (assigned officer → department supervisor → department head → municipal administrator). Each escalation appends a timeline event with the complaint's current status and `action: "escalation"`. The deadline is paused in `awaiting_verification`, and `resolved`/`rejected` complaints are never escalated. See [deadline-escalation.md](./deadline-escalation.md).
