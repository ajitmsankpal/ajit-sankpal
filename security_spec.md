# Security Specification — Sumai Aircool Systems Online HVAC Reporting

## 1. Data Invariants
1. **User Identity Isolation**: A `/users/{userId}` document can only be read, created, or updated by the authenticated, email-verified user whose `request.auth.uid == userId`, or by a verified administrator. No client-writable RBAC fields (`role`, `isAdmin`) exist.
2. **Client Site PII Isolation**: A `/clients/{clientId}` document contains client contact PII (`contactPhone`, `contactEmail`, `address`). Access (`get`, `list`, `create`, `update`, `delete`) is restricted strictly to the owning technician (`ownerId == request.auth.uid`) or verified administrator.
3. **Service Report Integrity & Relational Sync**:
   - Every `/reports/{reportId}` must bind `ownerId == request.auth.uid` on creation and keep `ownerId` and `createdAt` immutable forever.
   - If `clientId` is non-empty on report creation, `/clients/{clientId}` must exist and belong to the creating user (`ownerId == request.auth.uid`), preventing orphaned or cross-tenant references.
   - **Terminal State Lock**: Once `status == "Completed"`, non-admin users cannot modify the finalized service report.
   - All timestamps (`createdAt`, `updatedAt`) must equal `request.time`.
   - All arrays (`checklist` <= 20, `partsUsed` <= 25) and strings enforce strict upper bounds to prevent resource exhaustion.
   - All document IDs match `^[a-zA-Z0-9_\-]+$` (<= 128 chars).

## 2. The "Dirty Dozen" Adversarial Payloads (Must Return PERMISSION_DENIED)
1. **Unauthenticated Read/Write**: Reading `/reports/rep-1` or creating a report with `auth == null`.
2. **Unverified Email Spoofing**: Admin email `rupali9147@gmail.com` with `email_verified: false` attempting to list or update another user's report.
3. **Shadow Field Injection (User)**: Creating `/users/{uid}` with an injected `isAdmin: true` or `role: "admin"` field.
4. **Shadow Field Injection (Report)**: Updating `/reports/{id}` with an extra ghost key `approvedByDirector: true`.
5. **Identity Spoofing on Create**: Creating `/reports/{id}` where `ownerId` is set to another technician's UID.
6. **Immutable Owner Hijack on Update**: Updating `/reports/{id}` attempting to reassign `ownerId` or alter `createdAt`.
7. **PII Cross-Tenant Read**: Technician B calling `get` on Technician A's `/clients/{clientId}` document.
8. **Orphaned Client Reference**: Creating `/reports/{id}` with `clientId: "non-existent-client-999"`.
9. **Terminal State Bypass**: Technician updating `workPerformed` or `readings` on a report whose existing `status == "Completed"`.
10. **ID Poisoning**: Creating a document at `/reports/invalid$id..with..spaces..and..huge..length`.
11. **Value & Size Poisoning**: Updating `faultSummary` with a 50,000-character string or `readings.supplyAirTemp` with `"not-a-number"`.
12. **Client Timestamp Forgery**: Creating or updating a report with a forged client-supplied `createdAt` or `updatedAt` instead of `request.time`.
