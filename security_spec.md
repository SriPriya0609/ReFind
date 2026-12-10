# Security Specification & Payload-First TDD

## 1. Data Invariants
1. **Identity Integrity**: A report, media object, or activity log cannot be created with an `ownerId` / `actorId` different from `request.auth.uid`.
2. **Role Escalation Guard**: A user cannot self-assign `role: "admin"` on `users/{userId}` or write to `admins/{userId}` unless already an administrator.
3. **PII Isolation**: Email, phone, and contact details live exclusively in `users/{userId}/private/{docId}` and are readable only by the owner (`userId == request.auth.uid`) or a verified admin.
4. **Participant Isolation on Matches**: Only `lostOwnerId`, `foundOwnerId` (the two elements of `participantIds`), or an admin can read or list a `matches/{matchId}` document.
5. **Terminal Recovery Lock**: Once `recoveryStatus == "recovered"` on a match, non-admin clients cannot mutate or revert the recovery record.
6. **Notification Integrity**: A user can only create notifications for themselves, or for the counterparty of an existing `matches/{relatedMatchId}` in which they are a participant (or if admin).
7. **Temporal & ID Integrity**: All `createdAt` and `updatedAt` timestamps must equal `request.time`; all document IDs must match `^[a-zA-Z0-9_\-]+$` with length <= 128.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Self-Admin Escalation**: `users/attacker` create with `{ role: "admin" }` -> `PERMISSION_DENIED`.
2. **Shadow Ghost Field on Report**: `reports/r1` create with extra `{ isVerified: true }` -> `PERMISSION_DENIED`.
3. **Spoofed Report Owner**: `reports/r1` create with `{ ownerId: "victim_uid" }` -> `PERMISSION_DENIED`.
4. **Unverified Email Write**: `reports/r1` create with `request.auth.token.email_verified == false` -> `PERMISSION_DENIED`.
5. **Admin Email Spoof without Verification**: Read `users/u1/private/contact` with `email: "sripriyasetty06@gmail.com"` and `email_verified: false` -> `PERMISSION_DENIED`.
6. **PII Blanket Read**: Non-owner signed-in user calling `get` on `users/victim/private/contact` -> `PERMISSION_DENIED`.
7. **ID Poisoning**: `reports/../../etc/passwd` or 500-char ID -> `PERMISSION_DENIED`.
8. **Backdated Timestamp**: `reports/r1` create with `createdAt` != `request.time` -> `PERMISSION_DENIED`.
9. **Unauthorized Match List Scraping**: User C listing `matches` where User C is not in `participantIds` -> `PERMISSION_DENIED`.
10. **Match Terminal Lock Bypass**: Non-admin updating `matches/m1` after `recoveryStatus == "recovered"` -> `PERMISSION_DENIED`.
11. **Notification Spam Injection**: User A creating a notification for User B without a valid `relatedMatchId` -> `PERMISSION_DENIED`.
12. **Value Poisoning on Update**: Updating `reports/r1` `status` to `"hacked_status"` or 5000-char string -> `PERMISSION_DENIED`.
