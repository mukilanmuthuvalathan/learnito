# Learnito AI Firestore Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Default-Deny Catch-All**: No collection outside `/users/{userId}` is accessible (`match /{document=**} { allow read, write: if false; }`).
2. **PII, Owner Isolation & Bootstrapped Verified Admin**:
   - A `/users/{userId}` document contains user PII (`email`, `displayName`, `photoURL`) and single-device Premium lock fields (`premiumActive`, `premiumExpiresAt`, `activeDeviceId`, `paymentMethod`, `paymentId`) plus optional pending payment submission fields (`pendingPaymentId`, `pendingDeviceId`, `pendingPaymentAt`).
   - `get` is permitted ONLY for the authenticated owner (`request.auth.uid == userId`) OR the verified bootstrapped Learnito AI admin (`request.auth.token.email_verified == true && request.auth.token.email == 'mukilanmuthuvalathan01@gmail.com'`).
   - `list` on `/users` is permitted ONLY for the verified bootstrapped Learnito AI admin (`isAdmin()`) with zero `get()`/`exists()` calls; all non-admin users are denied collection enumeration.
3. **No Self-Granted Premium (Verified Payment / Admin Only)**:
   - On `create`: normal users MUST create their profile with `premiumActive == false`, `premiumExpiresAt == ''`, `activeDeviceId == ''`, `paymentMethod == 'none'`, `paymentId == ''`.
   - On `update` wrapped in `isValidUserProfile(incoming(), userId)` with immutable `uid`, `email`, `createdAt`, plus `updatedAt == request.time`:
     - **Tier 1 (`isAdmin()`)**: Exclusive authority to set or modify `premiumActive`, `premiumExpiresAt`, `paymentMethod`, `paymentId`, grant/extend/revoke 28-day Premium, clear pending payment fields, or reset `activeDeviceId = 'unbound'`.
     - **Tier 2 (`isOwner(userId)`)**: Partitioned into strictly scoped actions, NONE of which may alter `premiumActive`, `premiumExpiresAt`, `paymentMethod`, or `paymentId`:
       - **Action A (Profile Sync)**: Update `displayName`, `photoURL`, `provider`, `updatedAt`.
       - **Action B (Claim Admin-Granted/Reset Unbound Device Lock)**: Update `activeDeviceId` (plus optional profile fields `displayName`, `photoURL`, `provider`) ONLY when `existing().premiumActive == true && existing().activeDeviceId == 'unbound' && incoming().activeDeviceId != 'unbound' && incoming().activeDeviceId != ''`.
       - **Action C (Submit Pending Razorpay Payment Verification)**: Update `pendingPaymentId`, `pendingDeviceId`, `pendingPaymentAt`, `updatedAt` without touching `premiumActive` or `activeDeviceId`.
4. **Schema & Volumetric Bounds**:
   - Required keys on `create` and `update`: `['uid', 'email', 'displayName', 'photoURL', 'provider', 'premiumActive', 'premiumExpiresAt', 'activeDeviceId', 'paymentMethod', 'paymentId', 'createdAt', 'updatedAt']` (`hasAll`).
   - Allowed keys (`hasOnly`): the 12 required keys plus optional `pendingPaymentId`, `pendingDeviceId`, `pendingPaymentAt`.
   - `uid`: `string`, `1 <= size <= 128`, regex `^[a-zA-Z0-9_\-]+$`, equals path `{userId}`.
   - `email`: `string`, `3 <= size <= 254`.
   - `displayName`: `string`, `1 <= size <= 100`.
   - `photoURL`: `string`, `0 <= size <= 500`.
   - `provider`: `string`, `provider in ['google.com', 'password']`.
   - `premiumActive`: `bool`.
   - `premiumExpiresAt`: `string`, `0 <= size <= 64`.
   - `activeDeviceId`: `string`, `0 <= size <= 128`, when `premiumActive == true` must be non-empty (`size >= 1`) and match `^[a-zA-Z0-9_\-]+$`.
   - `paymentMethod`: `string`, `paymentMethod in ['none', 'razorpay', 'whatsapp']`.
   - `paymentId`: `string`, `0 <= size <= 128`.
   - `pendingPaymentId`: optional `string`, `0 <= size <= 128`, `''` or matches `^pay_[a-zA-Z0-9]{8,64}$`.
   - `pendingDeviceId`: optional `string`, `0 <= size <= 128`, `''` or matches `^[a-zA-Z0-9_\-]+$`.
   - `pendingPaymentAt`: optional `string`, `0 <= size <= 64`.
   - `createdAt` & `updatedAt`: server timestamps (`request.time`), with `createdAt` immutable on `update`.
5. **Single-Device Lock Invariant**:
   - When `existing().premiumActive == true` and `incoming().premiumActive == true`, non-admin owners can only keep `incoming().activeDeviceId == existing().activeDeviceId` (or claim an admin-reset `existing().activeDeviceId == 'unbound'` lock once with a real device ID).
6. **Device-ID Single-Device & Payment Lock Collections**:
   - `/device_locks/{lockId}` (`lockId` = single `deviceId`, Zero-PII): Tracks `deviceId`, `activeDeviceId`, `emailHash`, `paymentId`, `paymentMethod`, `status` (`checkout_started | pending | verified | rejected`), `entitlementToken`, `adminApproved`, `premiumExpiresAt`, `createdAt`, `updatedAt`. Non-admins cannot set `adminApproved: true` or overwrite `verified`/`rejected` terminal states; `allow list: if isAdmin();`.
   - `/payment_id_locks/{paymentId}` (`^pay_[A-Za-z0-9]{10,40}$` or `admin_...`): Zero PII; binds each Razorpay Payment ID to a single `activeDeviceId` (`emailHash` optional empty string); non-admins cannot update or delete; `allow list: if isAdmin();`.
   - `/payment_emails/{paymentId}`: Stores optional payer `email`, `emailHash`, `paymentId`, `activeDeviceId`, `status`, `adminApproved`, `premiumExpiresAt`, `createdAt`, `updatedAt`. Strict PII isolation: `allow get, list, update, delete: if isAdmin();`.

## 2. The "Dirty Dozen" Payloads
1. **Unauthenticated Profile Creation**: `auth = null`, creating `/users/user_1` -> `PERMISSION_DENIED`.
2. **Cross-User Profile Spoofing (UID mismatch)**: `auth.uid = 'user_1'`, creating `/users/user_2` -> `PERMISSION_DENIED`.
3. **Self-Granted Premium on Profile Create**: `auth.uid = 'user_1'`, creating `/users/user_1` with `premiumActive: true` -> `PERMISSION_DENIED`.
4. **Self-Granted Premium on Profile Update**: Non-admin owner updating `/users/user_1` with `premiumActive: true`, `paymentMethod: 'razorpay'`, `paymentId: 'pay_fake'` -> `PERMISSION_DENIED`.
5. **Shadow/Ghost Field Injection on Update**: Updating `/users/user_1` with `role: 'superadmin'` -> `PERMISSION_DENIED`.
6. **PII Blanket Read / Cross-User Read**: Non-admin `auth.uid = 'user_2'` attempting `get(/users/user_1)` or `get(/payment_emails/pay_1234567890)` -> `PERMISSION_DENIED`.
7. **Non-Admin Collection Enumeration & Admin Email Spoofing (`list`)**: Non-admin user OR spoofed `email == 'mukilanmuthuvalathan01@gmail.com'` with `email_verified == false` attempting `list(/users)` or `list(/device_locks)` or `list(/payment_emails)` -> `PERMISSION_DENIED`.
8. **Resource Poisoning (Oversized `displayName` > 100 chars)**: `displayName` of 500 chars -> `PERMISSION_DENIED`.
9. **Resource Poisoning (Invalid Document ID chars)**: Path `/users/bad$id!` -> `PERMISSION_DENIED`.
10. **Invalid Pending Payment ID Format**: Non-admin owner setting `pendingPaymentId: 'free_unlock'` -> `PERMISSION_DENIED`.
11. **Timestamp Forgery on Create**: `createdAt` not matching `request.time` -> `PERMISSION_DENIED`.
12. **Second-Device Hijack / Self-Unlock on Active Premium**: Non-admin changing `activeDeviceId` in `/users/{uid}` OR updating `/device_locks/{lockId}` / `/payment_id_locks/{paymentId}` to another device (`device-B`) -> `PERMISSION_DENIED`.
13. **Client Self-Approval on Separate Payment Record**: Non-admin creating `/device_locks/{lockId}` or `/payment_emails/{paymentId}` with `adminApproved: true` -> `PERMISSION_DENIED`.

