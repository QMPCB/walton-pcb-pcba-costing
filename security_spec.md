# Security Specification & TDD Audit (`firestore.rules`)

## 1. Data Invariants
1. **Identity & Verification**: Every read/write requires `request.auth != null && request.auth.token.email_verified == true`.
2. **PII Isolation**: `/users/{userId}` and `/roleGrants/{grantId}` contain user emails. Non-admins may only `get` their own user document or matching verified-email grant, and may never `list` all users or grants.
3. **No Self-Assigned Roles**: A user creating `/users/{userId}` cannot assign themselves an arbitrary role; they may only register as `pending` (unless `isAdmin()`) or claim an active `/roleGrants/{grantId}` whose `email` strictly equals their verified `request.auth.token.email.lower()`.
4. **Sequential Stage Enforcement**:
   - Stage 0 (`Sales`) -> `sales` (or `admin`)
   - Stage 1 (`R&I`) -> `rni` (or `admin`)
   - Stage 2 (`Costing`) -> `costing` (or `admin`)
   - Stage 3 (`Sales confirm`) -> `sales` (or `admin`)
   - Stage 4 (`Planner`) -> `planner` (or `admin`)
   - Stage 5 (`CBO`) -> `cbo` (or `admin`)
   - Stage 6 (`Approved`) and Stage 7 (`Rejected`) are terminal states immutable to non-admins.
   - Stage transitions may only stay at `existing().stage`, advance by `+1`, return by `-1` (for `stage >= 1`), or reject (`7` for `stage >= 1`). Stage skipping is forbidden.
5. **Mandatory CBO & Admin Notification**: Every notification in `/notifications/{notifId}` must reference an existing (or atomically batch-created) `/jobs/{jobId}` and MUST include both `'cbo'` and `'admin'` inside `recipientRoles`.
6. **Temporal & Structural Integrity**: `createdAt` and `updatedAt` are strictly validated against `request.time`. Document IDs match `^[a-zA-Z0-9_-]+$` (`<= 128` chars). Arrays (`bom`, `history`, `recipientRoles`, `readByUids`) are strictly bounded.

## 2. The "Dirty Dozen" Attack Payloads
1. **Unverified Email Spoof**: Signed-in user with `email_verified: false` tries to read/write `/jobs` or claim admin email -> DENIED.
2. **Self-Elevation on Signup**: New user tries to `create` `/users/{uid}` with `role: 'admin'` without an active grant -> DENIED.
3. **Role Tampering on Update**: Active `sales` user tries to `update` their own `/users/{uid}` changing `role` to `'cbo'` -> DENIED.
4. **PII Blanket Read**: Active `sales` user attempts `list` on `/users` or `get` on another user's `/users/{otherUid}` -> DENIED.
5. **Non-Sales Job Creation**: Active `rni` user attempts to `create` a job in `/jobs/{jobId}` -> DENIED.
6. **Stage Shortcutting**: `sales` user at stage `0` attempts to update `stage` directly to `5` (`CBO`) or `6` (`Approved`) -> DENIED.
7. **Cross-Department Write**: `sales` user attempts to edit and forward a job currently at stage `1` (`R&I`) -> DENIED.
8. **Terminal State Mutation**: `cbo` user attempts to modify a job whose `stage` is already `6` (`Approved`) -> DENIED.
9. **Shadow / Ghost Field Injection**: Write payload to `/jobs/{jobId}` includes an unexpected key `isVerified: true` -> DENIED by `keys().hasOnly(...)` and `affectedKeys().hasOnly(...)`.
10. **ID Poisoning / Oversized Payload**: Document creation with `id` > 128 chars or non-matching chars, or `bom` list > 200 elements -> DENIED.
11. **Orphan Notification / Missing CBO CC**: Notification created referencing non-existent `jobId`, or omitting `'cbo'` / `'admin'` from `recipientRoles` -> DENIED.
12. **Client Timestamp Forgery**: Creating or updating a job/notification with a backdated `createdAt`/`updatedAt != request.time` -> DENIED.
