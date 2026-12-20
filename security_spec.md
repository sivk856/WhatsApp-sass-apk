# Security Specification (Phase 0 — Payload-First Security TDD)

## 1. Data Invariants
1. **Owner Root of Trust:** Every document under `/users/{userId}` and its subcollections (`private`, `contacts`, `templates`, `aiConfig`) MUST belong strictly to `userId` (`ownerId == request.auth.uid && request.auth.uid == userId`) or a verified admin (`isAdmin()`).
2. **Email Verification Gate:** All standard client writes require `request.auth.token.email_verified == true`.
3. **PII Isolation:** Verified email addresses are stored exclusively in `/users/{userId}/private/info`, never in `/users/{userId}`. Customer phone numbers in `/users/{userId}/contacts/{contactId}` are readable only by the owning user or verified admin.
4. **Master Gate (Relational Sync):** Every subcollection write (`contacts`, `templates`, `aiConfig`) checks that the parent `/users/{userId}` document exists (via `exists(...)`).
5. **Immutable Identity & Timestamps:** `ownerId` and `createdAt` can never change on update. `createdAt` must equal `request.time` on create; `updatedAt` must equal `request.time` on both create and update.
6. **Strict Schema & Size Bounds:** Every string, ID, and array enforces type, `hasAll`/`hasOnly` keys (on create), `affectedKeys().hasOnly(...)` (on update), regex pattern guards, and maximum lengths matching `firebase-blueprint.json`.
7. **Admin Privilege Protection:** `/admins/{adminUid}` is strictly read-only for the authenticated user checking their own admin status; all client writes are denied.

## 2. The "Dirty Dozen" Adversarial Payloads
All 12 payloads below MUST return `PERMISSION_DENIED`:

1. **Unauthenticated Write:** Create `/users/u1/contacts/c1` with `request.auth == null`.
2. **Unverified Email Write:** Create `/users/u1/contacts/c1` with `email_verified: false`.
3. **Cross-User Read (PII Leak):** User `u2` reads `/users/u1/private/info` or `/users/u1/contacts/c1`.
4. **Identity Spoofing on Create:** User `u1` creates `/users/u1/contacts/c1` with `ownerId: "u2"`.
5. **Shadow Field Injection:** User `u1` creates `/users/u1` with an extra ghost field `role: "SUPER_ADMIN"` or `isVerified: true`.
6. **Email Spoofing Admin Bypass:** Attacker sets email to `sivk856@gmail.com` with `email_verified: false` to read `/users/victim/private/info`.
7. **ID Poisoning:** Create `/users/u1/contacts/<1500-char-junk>` or ID containing invalid characters (`c1$bad`).
8. **Value Poisoning on Update:** Update `/users/u1/contacts/c1` setting `notes` to a 5,000-character string or `optedOut` to `"yes"`.
9. **Array Overflow:** Create `/users/u1/contacts/c1` with 11 items in `tags` (exceeds max 10) or non-string `tags[0]`.
10. **Immutable Field Mutation:** Update `/users/u1/contacts/c1` changing `ownerId` or `createdAt`.
11. **Client Timestamp Forgery:** Create `/users/u1/templates/t1` with `createdAt` set to a past timestamp instead of `request.time`.
12. **Self-Assigned Admin:** User `u1` writes `/admins/u1` trying to grant themselves admin privileges.
