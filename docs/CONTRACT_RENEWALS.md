# Contract renewal follow-up

This first chunk turns upcoming expiry dates into saved follow-up records under **Contracte → Reînnoiri**. It tracks a person and their next action while preserving the contract and its approval evidence.

## Review in the app

1. Restart the API so Alembic installs migration `f6a9c182b407` and startup checks the contract deadlines
2. Open **Contracte → Reînnoiri** as Ana or the relevant department reviewer
3. Inspect the contract expiry, next work deadline, 90/60/30-day reminders and assigned employee
4. As Ana, use **Reatribuie** to assign yourself when the current owner is another employee
5. Use **Preiau reînnoirea**, then **Adaugă progres** to save a next step and its work deadline
6. Reopen **Istoric** or restart the API to verify that acknowledgement and notes persist
7. Use **Închide urmărirea** only after recording an outcome; the contract expiry remains unchanged

The displayed reference date remains the existing demonstration date, 30 October 2026. Reminders use `AERODESK_REFERENCE_DATE`. They do not send emails, contact suppliers, renew legal terms or move money.

## Ownership and lifecycle

```mermaid
flowchart LR
    Due[Validated approved or signed contract within 90 days of expiry] --> Pending[Assigned follow-up]
    Pending --> Taken[Owner acknowledges]
    Taken --> Work[Progress and next work deadline]
    Taken --> Closed[Tracking closed with written outcome]
    Work --> Closed
    Pending --> Changed[Source changed or archived]
    Taken --> Changed
    Work --> Changed
    Changed --> Cancelled[Read-only cancelled history]
```

One case refers to one contract version and expiry date. The first work deadline is 30 days before expiry. Reminders are retained at 90, 60 and 30 days and reached thresholds are recorded once, including a late first check. All changes commit in write transactions so duplicate checks and stale user actions do not overwrite another person's work.

The default owner is an active eligible reviewer in the contract's department, falling back to a director. The original `Document.owner` is a display name, so it is not silently resolved to a user. The queue records an explicit employee ID.

Only the assigned eligible employee can acknowledge, progress and close. Coordinators can explicitly reassign and preserve the reason. A new owner must acknowledge again. Existing delegation grants apply to approvals and do not automatically authorize renewal work. Offboarding clears open-case ownership and acknowledgement while retaining the previous employee in history. Reactivation still requires explicit reassignment.

## Implementation

| Area | Files |
|---|---|
| Persistence and optimistic revision checks | `backend/app/renewals/models.py`, `schemas.py`, `service.py` |
| Authorized API | `backend/app/renewals/router.py` |
| Startup and periodic checks | `backend/app/main.py`, `renewals/service.py` |
| Offboarding | `backend/app/people/service.py` |
| Queue and action forms | `frontend/src/features/contracts/ContractRenewals.tsx`, `renewals.css` |
| Populated upgrade and source constraints | `backend/tests/test_renewal_migrations.py` |
| Thresholds, permissions, persistence and original evidence | `backend/tests/test_contract_renewals.py` |

This branch starts from the document-flow branch. The separate amendment implementation on `feature/contract-page-features` is not automatically merged into it. Automatic escalation, renewal-specific delegation, replacement links and delivered email/push reminders are later chunks.

## Commit after your app review

Run these commands from the project root when you are satisfied with the app changes. The API entry point and contracts page also contain unrelated reports and text-display changes, so use interactive staging for those two files. Select the renewal imports, monitor lifecycle and router registration in `backend/app/main.py`, leaving `reports_router` unstaged. Select the renewal imports, view state and tabs in the contracts page. Split or edit combined hunks to leave the `readableText` import, search and display changes unstaged for their separate change.

```powershell
git add backend/app/renewals backend/alembic/versions/f6a9c182b407_contract_renewal_tracking.py backend/alembic/env.py backend/app/people/service.py
git add backend/tests/test_contract_renewals.py backend/tests/test_renewal_migrations.py backend/API_CONTRACT.md README.md docs/CONTRACT_RENEWALS.md
git add frontend/src/features/contracts/ContractRenewals.tsx frontend/src/features/contracts/renewals.css frontend/src/types/index.ts
git add -p backend/app/main.py frontend/src/features/contracts/index.tsx
git diff --cached --stat
git commit -m "Track contract renewals with persistent expiry reminders"
```

The mentor briefing is a separate documentation commit:

```powershell
git add docs/mentor-brief.html
git commit -m "Add mentor pitch and competitor briefing"
```
