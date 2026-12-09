# Field actions

Persistent employee work, available at `#field-actions` → **Acțiuni în teren** on desktop and mobile web. This module is independent of document approval tasks and the operations simulation. No physical NFC reader, push notifications, offline queue, native mobile wrapper, or automatic flight dispatch is implemented here.

## Rehearsal with the existing accounts

1. Sign in as **Sorin Pavel** (`technical-head`) and open **Acțiuni în teren**.
2. Choose **Atribuie o acțiune**. Title: `Pregătește scara SP-03`; assignee: **Andrei Neagu**; location: `Standul 2`; equipment: `SP-03`; flight reference: `FL101`. Enter a future deadline in the device's local time and clear instructions. Optionally search for a technical document the employee may read.
3. Choose **Echipa mea** to follow the action. Use a separate authenticated browser/device as Andrei (`technician`) for the phone view; choose **Ale mele** and open the action.
4. **Confirm primirea** records receipt. **Încep lucrarea** records the start. **Raportez un blocaj** requires an explanation; **Reiau lucrarea** requires a resolution note.
5. **Finalizez lucrarea** requires a written result. The coordinator sees the same server-persisted history within five seconds while the page is visible. A receipt does not mean work has started or finished.
6. A coordinator may reassign open work to another active employee in the same department or cancel it with a reason. Reassignment preserves the history, removes the old assignee's access (unless independently authorized as a coordinator), and requires a fresh receipt from the new assignee.

The existing demo password is `FlyLeaf2026!`. Use real identity-provider accounts outside demo mode. NFC simulation staff IDs are **not** authenticated user IDs. Do not substitute one for the other.

## API for integration

All routes require the existing airport session cookie. Responses expose `allowed_commands`; controls in other clients should use these, while the server always enforces authority independently.

| Route | Purpose |
| --- | --- |
| `GET /api/field-actions?scope=mine&status=open` | Personal inbox, scoped counts and pagination (`offset`, `limit` 1–100). `scope=team` includes only authorized records. |
| `GET /api/field-actions/options` | Whether the current person may assign work and the available assignees. |
| `POST /api/field-actions` | Create assigned work; UUID `request_id` makes identical retries return the same action. Reusing it with different content returns 409. |
| `GET /api/field-actions/{id}` | Current state, allowed commands and ordered history. |
| `POST /api/field-actions/{id}/commands` | Explicit transition with `expected_revision`; stale or concurrent writes return 409. |

Create example (use a fresh UUID and future deadline):

```json
{
  "request_id": "2e225c22-ab38-4d9f-9c02-78bcc70afad9",
  "title": "Pregătește scara SP-03",
  "instructions": "Verifică utilajul și consemnează rezultatul.",
  "assigned_to": "technician",
  "location": "Standul 2",
  "equipment_ref": "SP-03",
  "flight_ref": "FL101",
  "document_id": null,
  "priority": "urgent",
  "due_at": "2027-01-01T10:00:00+02:00"
}
```

Commands: `acknowledge`, `start`, `block`, `resume`, `complete`, `reassign`, `cancel`. All accept `note`; block/resume/complete/reassign/cancel require at least three non-whitespace characters. Reassignment also requires `assigned_to`.

```json
{"action":"complete","expected_revision":3,"note":"Verificare încheiată. Utilaj pregătit la stand."}
```

Only the active assignee can execute work. Directors and current department heads can coordinate within their scope; an administrative account alone grants no coordination authority. An inactive or transferred assignee is flagged for reassignment. Counts and pagination apply after permission filtering. Attaching a document requires access for both sender and recipient and does not extend document permissions; access is rechecked when reading.

Timestamps and overdue status use the server's real UTC clock; the UI displays device-local dates. A flight/equipment reference is a label, not a validated asset allocation, flight event, qualification check, operating clearance or delay prediction. Simulation resets cannot erase actions. Coordinators must explicitly choose suitable personnel and instructions; automated event-to-action integration should use verified employee and asset mappings.

The migration is `20261101_field_actions`, after `20261101_airport_operations`. Normal API startup runs it. Validation covers role/airport boundaries, lifecycle and evidence notes, reassignments, concurrent commands, creation retries, document visibility, server deadlines, mobile-oriented UI interactions and navigation regressions.
