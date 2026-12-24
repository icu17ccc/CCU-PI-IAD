# Security Specification — Cardiac CCU Pressure Injury Registry

## 1. Data Invariants
1. Every `patients_wounds` document must belong to an authenticated, email-verified user (`createdByUid == request.auth.uid`).
2. `bradenScore` and `bradenAdmissionScore` are strictly bounded integers `6..23`, and all 6 Braden subscores adhere to PDF bounds (`1..4`, with `frictionShear` `1..3`).
3. `pushScore` is strictly bounded `0..17`, and subscores adhere to PUSH Tool 3.0 bounds (`lengthWidthScore: 0..10`, `exudateScore: 0..3`, `tissueScore: 0..4`).
4. `pushHistory` is strictly bounded to `<= 30` entries to prevent document size abuse.
5. All dates (`admitDate`, `woundDiscoveredDate`, `healedDate`) match strict ISO date regex `^\d{4}-\d{2}-\d{2}$` (or `""` for `healedDate`).
6. `createdAt` and `updatedAt` are strictly validated against `request.time`.
7. Once `status == 'healed'`, non-admin shift users cannot mutate the record (Terminal State Locking).
8. `audit_logs` are strictly append-only (`update` and `delete` forbidden).
9. `allow list` queries never invoke `get()` or `exists()` and enforce `resource.data.createdByUid == request.auth.uid || isBootstrappedAdmin()`.

## 2. Adversarial "Dirty Dozen" Payloads Blocked by Rules
1. Unauthenticated read/write (`request.auth == null`) -> DENIED.
2. Unverified email (`email_verified == false`) spoofing `icu17ccc@pccms.ac.th` -> DENIED.
3. Identity spoofing (`createdByUid != request.auth.uid` on create) -> DENIED.
4. Shadow field injection (`isAdmin: true` or `extraField: "x"`) -> DENIED by `hasOnly`.
5. Oversized `recordId` (>128 chars or invalid chars) -> DENIED by `isValidId`.
6. Client-forged `createdAt` or `updatedAt` not equal to `request.time` -> DENIED.
7. Out-of-range Braden score (`bradenScore: 25` or `frictionShear: 4`) -> DENIED.
8. Out-of-range PUSH score (`pushScore: 22` or `exudateScore: 5`) -> DENIED.
9. Unbounded `pushHistory` (> 30 items) -> DENIED.
10. Non-owner reading/listing another user's patient PII record -> DENIED.
11. Mutating an already `healed` record as non-admin -> DENIED.
12. Modifying or deleting an `audit_logs` entry -> DENIED.
