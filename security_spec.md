# Learnito AI Firestore Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Default-Deny Catch-All**: No collection outside `/users/{userId}` is accessible (`match /{document=**} { allow read, write: if false; }`).
2. **PII, Owner Isolation & Bootstrapped Verified Admin**:
   - A `/users/{userId}` document contains user PII (`email`, `displayName`, `photoURL`) and single-device Premium lock fields (`premiumActive`, `premiumExpiresAt`, `activeDeviceId`, `paymentMethod`, `paymentId`).
   - `get` is permitted ONLY for the authenticated owner (`request.auth.uid == userId`) OR the verified bootstrapped Learnito AI admin (`request.auth.token.email_verified == true && request.auth.token.email == 'mukilanmuthuvalathan01@gmail.com'`).
   - `list` on `/users` is permitted ONLY for the verified bootstrapped Learnito AI admin (`isAdmin()`) with zero `get()`/`exists()` calls; all non-admin users are denied collection enumeration.
3. **Verified Identity & Tiered Update Logic**:
   - `create` requires `isOwner(userId)` with `data.uid == request.auth.uid` and `data.uid == userId`, and normal users cannot set `activeDeviceId == 'unbound'`.
   - `update` wraps all branches in `isValidUserProfile(incoming(), userId)` and enforces immutable `uid`, `email`, `createdAt`, plus `updatedAt == request.time`:
     - **Tier 1 (`isAdmin()`)**: May manage subscription fields (`premiumActive`, `premiumExpiresAt`, `activeDeviceId`, `paymentMethod`, `paymentId`, `updatedAt`), including granting/revoking 28-day Premium or setting `activeDeviceId = 'unbound'` to reset a user's single-device lock.
     - **Tier 2 (`isOwner(userId)`)**: May update own profile and claim an `'unbound'` admin-granted/reset device lock once, while `preservesSingleDeviceLock()` blocks overwriting an already-bound active device ID and blocks self-setting `'unbound'`.
4. **Schema & Volumetric Bounds**:
   - Required & allowed keys on `create` and `update`: `['uid', 'email', 'displayName', 'photoURL', 'provider', 'premiumActive', 'premiumExpiresAt', 'activeDeviceId', 'paymentMethod', 'paymentId', 'createdAt', 'updatedAt']` (`hasAll` + `hasOnly`).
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
   - `createdAt` & `updatedAt`: server timestamps (`request.time`), with `createdAt` immutable on `update`.
5. **Single-Device Lock Invariant**:
   - When `existing().premiumActive == true` and `incoming().premiumActive == true`, non-admin owners can only keep `incoming().activeDeviceId == existing().activeDeviceId` (or claim an admin-reset `existing().activeDeviceId == 'unbound'` lock once with a real device ID).

## 2. The "Dirty Dozen" Payloads
1. **Unauthenticated Profile Creation**: `auth = null`, creating `/users/user_1` -> `PERMISSION_DENIED`.
2. **Cross-User Profile Spoofing (UID mismatch)**: `auth.uid = 'user_1'`, creating `/users/user_2` -> `PERMISSION_DENIED`.
3. **Payload UID Spoofing**: `auth.uid = 'user_1'`, creating `/users/user_1` with `data.uid = 'user_2'` -> `PERMISSION_DENIED`.
4. **Shadow/Ghost Field Injection on Create**: Adding `isAdmin: true` to `/users/user_1` -> `PERMISSION_DENIED`.
5. **Shadow/Ghost Field Injection on Update**: Updating `/users/user_1` with `role: 'superadmin'` -> `PERMISSION_DENIED`.
6. **PII Blanket Read / Cross-User Read**: Non-admin `auth.uid = 'user_2'` attempting `get(/users/user_1)` -> `PERMISSION_DENIED`.
7. **Non-Admin Collection Enumeration & Admin Email Spoofing (`list`)**: Non-admin user OR spoofed `email == 'mukilanmuthuvalathan01@gmail.com'` with `email_verified == false` attempting `list(/users)` -> `PERMISSION_DENIED`.
8. **Resource Poisoning (Oversized `displayName` > 100 chars)**: `displayName` of 500 chars -> `PERMISSION_DENIED`.
9. **Resource Poisoning (Invalid Document ID chars)**: Path `/users/bad$id!` -> `PERMISSION_DENIED`.
10. **Invalid Enum Provider or PaymentMethod**: `provider: 'github.com'` or `paymentMethod: 'crypto'` -> `PERMISSION_DENIED`.
11. **Timestamp Forgery on Create**: `createdAt` not matching `request.time` -> `PERMISSION_DENIED`.
12. **Second-Device Hijack / Self-Unlock on Active Premium**: Non-admin changing `activeDeviceId` to another device or `'unbound'` while `existing().premiumActive == true` -> `PERMISSION_DENIED`.
