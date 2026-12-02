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
  getUsageStatus,
  savePendingPaymentSubmission,
  setCurrentAuthEmail,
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
    email: 'mukilan@gmail.com',
    displayName: longName,
    photoURL: longPhoto,
    providerId: 'google.com',
    premiumActive: true,
    premiumExpiresAt: '2027-01-01T00:00:00.000Z',
    activeDeviceId: 'device-abc-123',
    paymentMethod: 'razorpay',
    paymentId: 'pay_Rzp1234567890',
    pendingPaymentId: 'invalid-payment-id',
    pendingDeviceId: 'device-abc-123'
  });

  assert.equal(result.uid, 'user_12345');
  assert.equal(result.email, 'mukilan@gmail.com');
  assert.equal(result.displayName.length, 100);
  assert.equal(result.photoURL.length, 500);
  assert.equal(result.provider, 'google.com');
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

test('firestore.rules enforces all Eight Pillars, verified admin RBAC, no self-granted Premium, and single-device lock invariants', () => {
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

  // 7. Fake URL query parameters (?payment_status=paid, ?status=paid) or Razorpay referrer do NOT unlock Premium
  assert.equal(detectRazorpayPaymentFromUrl('?payment_status=paid').detected, false);
  assert.equal(detectRazorpayPaymentFromUrl('?status=paid').detected, false);
  assert.equal(detectRazorpayPaymentFromUrl('?payment=success').detected, false);
});

test('Verified Razorpay payment or Admin cloud approval activates Premium and enforces single-device lock', () => {
  const store = installMemoryLocalStorage();
  store.set('learnito_device_id', 'device-primary-01');
  setCurrentAuthEmail('');

  // 1. Cannot start Razorpay checkout or activate without logging in first
  const loggedOutStart = startRazorpayCheckout();
  assert.equal(loggedOutStart.ok, false);
  assert.equal(loggedOutStart.requiresAuth, true);

  const loggedOutActivate = activateRazorpayPremium();
  assert.equal(loggedOutActivate.ok, false);
  assert.equal(loggedOutActivate.requiresAuth, true);

  // 2. Log in with alice@gmail.com on device-primary-01 and verify paid entitlement
  setCurrentAuthEmail('alice@gmail.com');
  const loggedInStart = startRazorpayCheckout({ email: 'alice@gmail.com', uid: 'uid_alice' });
  assert.equal(loggedInStart.ok, true);
  assert.match(String(loggedInStart.checkoutUrl), /^https:\/\/rzp\.io\/rzp\/GHEvibw9\?email=alice%40gmail\.com$/);

  const activation = activateRazorpayPremium({
    email: 'alice@gmail.com',
    uid: 'uid_alice',
    paymentId: 'pay_RzpSuccess998877',
    entitlementToken: 'verified-server-token-abc'
  });
  assert.equal(activation.ok, true);

  // 3. Alice has Premium active on device-primary-01
  const statusDevice1 = getUsageStatus();
  assert.equal(statusDevice1.premiumActive, true);
  assert.equal(statusDevice1.deviceConflict, false);
  assert.equal(statusDevice1.boundEmail, 'alice@gmail.com');
  assert.equal(statusDevice1.boundDeviceId, 'device-primary-01');
  assert.equal(getPremiumAccessProof()?.entitlementToken, 'verified-server-token-abc');

  // 4. If Alice logs out or Bob logs in on device-primary-01, Alice's Premium is NOT accessible
  setCurrentAuthEmail('');
  assert.equal(getUsageStatus().premiumActive, false);
  assert.equal(getUsageStatus().requiresLoginForEmail, 'alice@gmail.com');

  setCurrentAuthEmail('bob@gmail.com');
  assert.equal(getUsageStatus().premiumActive, false);

  // 5. Switch to a SECOND device (device-secondary-02) while Alice is logged in -> BLOCKED!
  setCurrentAuthEmail('alice@gmail.com');
  store.set('learnito_device_id', 'device-secondary-02');
  const statusDevice2 = getUsageStatus();
  assert.equal(statusDevice2.premiumActive, false);
  assert.equal(statusDevice2.deviceConflict, true);
  assert.equal(statusDevice2.boundDeviceId, 'device-primary-01');
  assert.equal(getPremiumAccessProof(), null);

  // Second device also cannot re-activate or hijack Alice's active subscription
  const hijackAttempt = activateRazorpayPremium({
    email: 'alice@gmail.com',
    uid: 'uid_alice',
    paymentId: 'pay_Hijack99887766',
    entitlementToken: 'verified-server-token-xyz'
  });
  assert.equal(hijackAttempt.ok, false);
  assert.equal(hijackAttempt.deviceConflict, true);

  // Cloud profile sync from Firestore also enforces single-device lock on device-secondary-02
  syncCloudEmailSubscription({
    uid: 'uid_alice',
    email: 'alice@gmail.com',
    premiumActive: true,
    premiumExpiresAt: new Date(Date.now() + 86400000).toISOString(),
    activeDeviceId: 'device-primary-01',
    paymentMethod: 'razorpay',
    paymentId: 'pay_RzpSuccess998877'
  });
  assert.equal(getUsageStatus().premiumActive, false);
  assert.equal(getUsageStatus().deviceConflict, true);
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
