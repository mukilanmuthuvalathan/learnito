# Learnito AI Firestore Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Default-Deny Catch-All**: No collection outside `/users/{userId}` is accessible (`match /{document=**} { allow read, write: if false; }`).
2. **PII & Owner Isolation**: A `/users/{userId}` document contains user PII (`email`, `displayName`, `photoURL`) and single-device Premium lock fields (`premiumActive`, `premiumExpiresAt`, `activeDeviceId`, `paymentMethod`, `paymentId`) and can ONLY be read (`get`), created, updated, or deleted by the authenticated owner (`request.auth.uid == userId`). No `list` operation is allowed on `/users` to prevent user enumeration.
3. **Verified Identity**: Standard writes to `/users/{userId}` require an authenticated user whose `uid` matches `{userId}` and whose payload `uid` equals `request.auth.uid`.
4. **Schema & Volumetric Bounds**:
   - Required & allowed keys on `create` and `update`: `['uid', 'email', 'displayName', 'photoURL', 'provider', 'premiumActive', 'premiumExpiresAt', 'activeDeviceId', 'paymentMethod', 'paymentId', 'createdAt', 'updatedAt']` (`hasAll` + `hasOnly`).
   - `uid`: `string`, `1 <= size <= 128`, regex `^[a-zA-Z0-9_\-]+$`, equals `request.auth.uid` and path `{userId}`.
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
   - When `existing().premiumActive == true` and `incoming().premiumActive == true`, `incoming().activeDeviceId == existing().activeDeviceId` so a second device logged into the same email cannot overwrite or hijack the bound device ID while Premium is active.

## 2. The "Dirty Dozen" Payloads
1. **Unauthenticated Profile Creation**: `auth = null`, creating `/users/user_1` -> `PERMISSION_DENIED`.
2. **Cross-User Profile Spoofing (UID mismatch)**: `auth.uid = 'user_1'`, creating `/users/user_2` -> `PERMISSION_DENIED`.
3. **Payload UID Spoofing**: `auth.uid = 'user_1'`, creating `/users/user_1` with `data.uid = 'user_2'` -> `PERMISSION_DENIED`.
4. **Shadow/Ghost Field Injection on Create**: Adding `isAdmin: true` to `/users/user_1` -> `PERMISSION_DENIED`.
5. **Shadow/Ghost Field Injection on Update**: Updating `/users/user_1` with `role: 'superadmin'` -> `PERMISSION_DENIED`.
6. **PII Blanket Read / Cross-User Read**: `auth.uid = 'user_2'` attempting `get(/users/user_1)` -> `PERMISSION_DENIED`.
7. **Collection Enumeration (`list`)**: `auth.uid = 'user_1'` attempting `list(/users)` -> `PERMISSION_DENIED`.
8. **Resource Poisoning (Oversized `displayName` > 100 chars)**: `displayName` of 500 chars -> `PERMISSION_DENIED`.
9. **Resource Poisoning (Invalid Document ID chars)**: Path `/users/bad$id!` -> `PERMISSION_DENIED`.
10. **Invalid Enum Provider or PaymentMethod**: `provider: 'github.com'` or `paymentMethod: 'crypto'` -> `PERMISSION_DENIED`.
11. **Timestamp Forgery on Create**: `createdAt` not matching `request.time` -> `PERMISSION_DENIED`.
12. **Second-Device Hijack on Active Premium**: Changing `activeDeviceId` while `existing().premiumActive == true` and `incoming().premiumActive == true` -> `PERMISSION_DENIED`.
