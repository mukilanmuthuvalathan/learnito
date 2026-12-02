import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  sanitizePendingPaymentIdForRules,
  sanitizeUserProfilePayload,
  validateSignInFields,
  validateSignUpFields
} from './firebase';
import { RAZORPAY_PREMIUM_LINK, WHATSAPP_PREMIUM_LINK } from './routes.js';
import {
  activateRazorpayPremium,
  detectRazorpayPaymentFromUrl,
  getPremiumAccessProof,
  getSavedPaymentEmail,
  getUsageStatus,
  savePendingPaymentSubmission,
  setCurrentAuthEmail,
  setDeviceConflictState,
  startRazorpayCheckout,
  syncCloudEmailSubscription
} from './premium.js';

function installMemoryLocalStorage() {
  const store = new Map<string, string>();
  (globalThis as unknown as { localStorage: Storage }).localStorage = {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    }
  };
  return store;
}

test('sanitizeUserProfilePayload enforces blueprint volumetric bounds, valid provider enum, and single-device fields', () => {
  const longName = 'A'.repeat(160);
  const longPhoto = 'https://example.com/' + 'p'.repeat(600);
  const result = sanitizeUserProfilePayload({
    uid: 'user_12345',
    email: 'mukilan@example.com',
    displayName: longName,
    photoURL: longPhoto,
    providerId: 'password',
    premiumActive: true,
    premiumExpiresAt: '2027-01-01T00:00:00.000Z',
    activeDeviceId: 'device-abc-123',
    paymentMethod: 'razorpay',
    paymentId: 'pay_Rzp1234567890',
    pendingPaymentId: 'invalid-payment-id',
    pendingDeviceId: 'device-abc-123'
  });

  assert.equal(result.uid, 'user_12345');
  assert.equal(result.email, 'mukilan@example.com');
  assert.equal(result.displayName.length, 100);
  assert.equal(result.photoURL.length, 500);
  assert.equal(result.provider, 'password');
  assert.equal(result.premiumActive, true);
  assert.equal(result.activeDeviceId, 'device-abc-123');
  assert.equal(result.paymentMethod, 'razorpay');
  assert.equal(result.paymentId, 'pay_Rzp1234567890');
  assert.equal(result.pendingPaymentId, '');
  assert.equal(result.pendingDeviceId, 'device-abc-123');
  assert.equal(sanitizePendingPaymentIdForRules('pay_Valid987654321'), 'pay_Valid987654321');
});

test('validateSignUpFields and validateSignInFields reject invalid or short credentials and accept valid ones', () => {
  assert.equal(validateSignUpFields({ name: 'A', email: 'test@gmail.com', password: '123456' }).ok, false);
  assert.equal(validateSignUpFields({ name: 'Mukilan', email: 'bad-email', password: '123456' }).ok, false);
  assert.equal(validateSignUpFields({ name: 'Mukilan', email: 'test@gmail.com', password: '123' }).ok, false);
  assert.equal(validateSignUpFields({ name: 'Mukilan', email: 'test@gmail.com', password: '123456' }).ok, true);

  assert.equal(validateSignInFields({ email: '', password: '123456' }).ok, false);
  assert.equal(validateSignInFields({ email: 'test@gmail.com', password: '' }).ok, false);
  assert.equal(validateSignInFields({ email: 'test@gmail.com', password: '123456' }).ok, true);
});

test('firestore.rules enforces all Eight Pillars, verified admin RBAC, PII isolation on payment_emails, and single-device lock collections', () => {
  const rules = fs.readFileSync('firestore.rules', 'utf8');
  assert.match(rules, /match \/\{document=\*\*\} \{\s*allow read, write: if false;/);
  assert.match(rules, /request\.auth\.token\.email_verified == true/);
  assert.match(rules, /request\.auth\.token\.email == 'mukilanmuthuvalathan01@gmail\.com'/);
  assert.match(rules, /allow list: if isAdmin\(\);/);
  assert.match(rules, /isValidUserProfile\(incoming\(\), userId\)/);
  assert.match(rules, /incoming\(\)\.premiumActive == false/);
  assert.match(rules, /canOwnerClaimUnboundDevice\(\)/);
  assert.match(rules, /incoming\(\)\.createdAt == request\.time/);
  assert.match(rules, /incoming\(\)\.updatedAt == request\.time/);

  // Single-device lock collections and strict PII isolation on payment_emails
  assert.match(rules, /match \/device_locks\/\{lockId\}/);
  assert.match(rules, /match \/payment_id_locks\/\{paymentId\}/);
  assert.match(
    rules,
    /match \/payment_emails\/\{paymentId\} \{\s*allow get: if isValidPaymentDocId\(paymentId\) && isAdmin\(\);\s*allow list: if isAdmin\(\);/
  );
  assert.match(rules, /incoming\(\)\.adminApproved == false/);

  // Normal owner update branch must NOT include premiumActive or paymentId
  const ownerUpdateMatch = rules.match(/\|\|\s*\(isOwner\(userId\)\s*&& incoming\(\)\.diff\(existing\(\)\)\.affectedKeys\(\)\.hasOnly\(\[[\s\S]*?\]\)\)/);
  assert.ok(ownerUpdateMatch);
  assert.ok(!ownerUpdateMatch[0].includes("'premiumActive'"));
  assert.ok(!ownerUpdateMatch[0].includes("'paymentId'"));
});

test('both Razorpay payment link and first WhatsApp payment method link remain preserved', () => {
  assert.equal(RAZORPAY_PREMIUM_LINK, 'https://rzp.io/rzp/GHEvibw9');
  assert.equal(WHATSAPP_PREMIUM_LINK, 'https://wa.me/message/6FSCTMUBFVESK1?src=qr');
});

test('Unpaid users NEVER get Premium: rejects unverified Razorpay activation, fake URL params, and unverified localStorage', () => {
  const store = installMemoryLocalStorage();
  store.set('learnito_device_id', 'device-primary-01');
  setCurrentAuthEmail('freeuser@gmail.com');

  // 1. Fresh user starts on Free plan
  assert.equal(getUsageStatus().premiumActive, false);

  // 2. Submitting pending payment does NOT activate Premium
  savePendingPaymentSubmission({
    email: 'freeuser@gmail.com',
    paymentId: 'pay_Pending123456',
    deviceId: 'device-primary-01'
  });
  const pendingStatus = getUsageStatus();
  assert.equal(pendingStatus.premiumActive, false);
  assert.equal(pendingStatus.pendingVerification?.paymentId, 'pay_Pending123456');

  // 3. Direct client call to activateRazorpayPremium without server entitlementToken fails
  const unverifiedAttempt = activateRazorpayPremium({
    email: 'freeuser@gmail.com',
    uid: 'uid_free',
    paymentId: 'pay_Pending123456'
  });
  assert.equal(unverifiedAttempt.ok, false);
  assert.equal(getUsageStatus().premiumActive, false);

  // 4. Bogus/fabricated payment ID without pay_ prefix fails
  const bogusAttempt = activateRazorpayPremium({
    email: 'freeuser@gmail.com',
    uid: 'uid_free',
    paymentId: 'rzp_auto_12345',
    entitlementToken: 'fake-token'
  });
  assert.equal(bogusAttempt.ok, false);
  assert.equal(getUsageStatus().premiumActive, false);

  // 5. Forged or legacy unverified localStorage entries do NOT unlock Premium and get purged
  store.set('learnito_premium', JSON.stringify({ active: true, expiresAt: Date.now() + 86400000 }));
  assert.equal(getUsageStatus().premiumActive, false);

  store.set(
    'learnito_email_subscriptions',
    JSON.stringify([
      {
        email: 'freeuser@gmail.com',
        active: true,
        cloudApproved: true,
        activeDeviceId: 'device-primary-01',
        paymentMethod: 'razorpay',
        paymentId: 'rzp_auto_legacy123',
        expiresAt: Date.now() + 86400000
      }
    ])
  );
  assert.equal(getUsageStatus().premiumActive, false);

  // 6. Legacy pre-fix Firestore documents (e.g. rzp_auto_... / rzp_verified_... / empty paymentId) are rejected
  for (const legacyId of ['', 'rzp_auto_12345', 'rzp_verified_999', 'rzp_link_abc']) {
    const synced = syncCloudEmailSubscription({
      uid: 'uid_free',
      email: 'freeuser@gmail.com',
      premiumActive: true,
      premiumExpiresAt: new Date(Date.now() + 86400000).toISOString(),
      activeDeviceId: 'device-primary-01',
      paymentMethod: 'razorpay',
      paymentId: legacyId
    });
    assert.equal(synced, null);
    assert.equal(getUsageStatus().premiumActive, false);
  }

  // 7. Fake URL query parameters (?payment_status=paid, ?status=paid) do NOT unlock Premium
  assert.equal(detectRazorpayPaymentFromUrl('?payment_status=paid').detected, false);
  assert.equal(detectRazorpayPaymentFromUrl('?status=paid').detected, false);
  assert.equal(detectRazorpayPaymentFromUrl('?payment=success').detected, false);
});

test('Verified Razorpay payment saves payer email independently of login and strictly blocks every other device even with the exact same email', () => {
  const store = installMemoryLocalStorage();
  store.set('learnito_device_id', 'device-primary-01');
  setCurrentAuthEmail('');

  // 1. User can start Razorpay checkout with payment email WITHOUT signing in
  const loggedOutStart = startRazorpayCheckout({ email: 'Alice@Gmail.com' });
  assert.equal(loggedOutStart.ok, true);
  assert.ok(loggedOutStart.checkoutUrl);
  assert.ok(loggedOutStart.checkoutUrl.startsWith(RAZORPAY_PREMIUM_LINK));
  assert.ok(loggedOutStart.checkoutUrl.includes('email=alice%40gmail.com'));
  assert.equal(getSavedPaymentEmail(), 'alice@gmail.com');

  const activation = activateRazorpayPremium({
    email: 'alice@gmail.com',
    paymentId: 'pay_RzpSuccess998877',
    entitlementToken: 'verified-server-token-abc'
  });
  assert.equal(activation.ok, true);

  // 2. Paid device has Premium active and boundEmail saved even while logged out
  const statusDevice1 = getUsageStatus();
  assert.equal(statusDevice1.premiumActive, true);
  assert.equal(statusDevice1.deviceConflict, false);
  assert.equal(statusDevice1.boundEmail, 'alice@gmail.com');
  assert.equal(statusDevice1.boundDeviceId, 'device-primary-01');
  assert.equal(getPremiumAccessProof()?.entitlementToken, 'verified-server-token-abc');
  assert.equal(getPremiumAccessProof()?.email, 'alice@gmail.com');

  // 3. Signing into a different login account or logging out preserves the single paid device (login != payment)
  setCurrentAuthEmail('bob@gmail.com');
  syncCloudEmailSubscription({
    uid: 'uid_bob',
    email: 'bob@gmail.com',
    premiumActive: false,
    activeDeviceId: 'device-primary-01',
    paymentMethod: 'free',
    paymentId: ''
  });
  assert.equal(getUsageStatus().premiumActive, true);

  setCurrentAuthEmail('');
  assert.equal(getUsageStatus().premiumActive, true);

  // 4. Trying to use the SAME paid email on a second device (device-secondary-02) stays strictly blocked
  store.set('learnito_device_id', 'device-secondary-02');
  const blockedSameEmailStart = startRazorpayCheckout({ email: 'alice@gmail.com' });
  assert.equal(blockedSameEmailStart.ok, false);
  assert.equal(blockedSameEmailStart.deviceConflict, true);

  const conflictStatus = getUsageStatus();
  assert.equal(conflictStatus.premiumActive, false);
  assert.equal(conflictStatus.deviceConflict, true);
  assert.equal(conflictStatus.boundDeviceId, 'device-primary-01');
  assert.equal(getPremiumAccessProof(), null);

  // 5. Device conflict persisted from server check stays blocked even with same email
  store.clear();
  store.set('learnito_device_id', 'device-secondary-02');
  setDeviceConflictState({ email: 'alice@gmail.com', boundDeviceId: 'device-primary-01' });
  const persistedConflict = getUsageStatus();
  assert.equal(persistedConflict.premiumActive, false);
  assert.equal(persistedConflict.deviceConflict, true);
  assert.equal(persistedConflict.boundDeviceId, 'device-primary-01');
  assert.equal(getPremiumAccessProof(), null);
});

test('detectRazorpayPaymentFromUrl detects authentic pay_ callback parameters only', () => {
  assert.equal(detectRazorpayPaymentFromUrl('').detected, false);
  assert.equal(detectRazorpayPaymentFromUrl('?payment_status=paid').detected, false);
  assert.equal(detectRazorpayPaymentFromUrl('?razorpay_payment_id=invalid_123').detected, false);

  const callback = detectRazorpayPaymentFromUrl(
    '?razorpay_payment_id=pay_Auto987654321&razorpay_payment_link_status=paid'
  );
  assert.equal(callback.detected, true);
  assert.equal(callback.paymentId, 'pay_Auto987654321');
  assert.equal(callback.paymentLinkStatus, 'paid');
});
