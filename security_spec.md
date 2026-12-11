# Security Specification – ÆF FOOT PREDICTOR – ALL FOOTBALL

## 1. Data Invariants
1. **Strict Member Isolation**: A member can only read/write their own `/users/{userId}` document and `/users/{userId}/predictions/{predictionId}` subcollection; Admins cannot read other members' personal prediction history (`/users/{userId}/predictions`) and members cannot list `/users`.
2. **No Self-Role or Self-Status Escalation**: A member creating `/users/{userId}` cannot assign `role: "admin"` (unless verified bootstrapped Admin email `eliefitiavanaa@gmail.com`) and cannot alter their own `status` or `role` on update (blocked or deleted accounts remain permanently locked unless restored by Admin).
3. **Email Verification Gate**: Standard write operations require `request.auth.token.email_verified == true` (except initial registration profile creation / email-hash check so newly registered password users can trigger verification before accessing app data).
4. **Master Gate on Support Subcollections**: Messages under `/support_tickets/{ticketId}/messages/{messageId}` validate parent `/support_tickets/{ticketId}` ownership and forbid members from impersonating `senderRole: "admin"`.
5. **Admin-Only Contact & App Config**: Only verified Admin (`eliefitiavanaa@gmail.com` or `/admins/{uid}`) can write `/app_config/contact_info`, `/app_config/app_settings`, `/matches`, `/technical_reports`, `/backups`, `/robot_admin_chats`, and `/admin_security`.
6. **Temporal & ID Integrity**: All document IDs are validated via `isValidId()`, and `createdAt`/`updatedAt` strictly equal `request.time`.

## 2. The "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. **Self-Admin Escalation on Create**: Member creates `/users/u1` with `role: "admin"`.
2. **Self-Unblock on Update**: Blocked member updates `/users/u1` changing `status` from `"blocked"` to `"approved"`.
3. **Shadow Field Injection**: Member creates `/users/u1/predictions/p1` with extra field `isFreeVip: true`.
4. **Cross-Member PII Read**: Member `u2` calls `get` on `/users/u1` or `list` on `/users`.
5. **Cross-Member Prediction Hijack**: Member `u2` creates `/users/u1/predictions/p2` or lists `/users/u1/predictions`.
6. **Email Spoofing Admin**: Unverified token (`email: "eliefitiavanaa@gmail.com", email_verified: false`) attempts to list `/users` or write `/app_config/contact_info`.
7. **Support Role Spoofing**: Member creates `/support_tickets/t1/messages/m1` with `senderRole: "admin"`.
8. **Unscoped Support Ticket List**: Member queries `/support_tickets` without `where("userId", "==", request.auth.uid)`.
9. **Member Modifying Contact Info**: Member writes `/app_config/contact_info` with fake WhatsApp/Facebook URL.
10. **ID Poisoning**: Attacker writes `/users/u1/predictions/../../admins/u1` or a 500-char document ID.
11. **Timestamp Forgery**: Member creates `/users/u1/predictions/p1` with client-forged `createdAt` not equal to `request.time`.
12. **Admin 2FA Tampering**: Non-admin reads or writes `/admin_security/adminUid`, or Admin deletes `/admin_security/adminUid`.
