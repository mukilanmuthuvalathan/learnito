import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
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
    paymentId: 'pay_Rzp123456'
  });

  assert.equal(result.uid, 'user_12345');
  assert.equal(result.email, 'mukilan@gmail.com');
  assert.equal(result.displayName.length, 100);
  assert.equal(result.photoURL.length, 500);
  assert.equal(result.provider, 'google.com');
  assert.equal(result.premiumActive, true);
  assert.equal(result.activeDeviceId, 'device-abc-123');
  assert.equal(result.paymentMethod, 'razorpay');
  assert.equal(result.paymentId, 'pay_Rzp123456');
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

test('firestore.rules enforces all Eight Pillars, verified admin RBAC, and preservesSingleDeviceLock invariants', () => {
  const rules = fs.readFileSync('firestore.rules', 'utf8');
  assert.match(rules, /match \/\{document=\*\*\} \{\s*allow read, write: if false;/);
  assert.match(rules, /request\.auth\.token\.email_verified == true/);
  assert.match(rules, /request\.auth\.token\.email == 'mukilanmuthuvalathan01@gmail\.com'/);
  assert.match(rules, /allow list: if isAdmin\(\);/);
  assert.match(rules, /isValidUserProfile\(incoming\(\), userId\)/);
  assert.match(rules, /preservesSingleDeviceLock\(\)/);
  assert.match(rules, /incoming\(\)\.activeDeviceId != 'unbound'/);
  assert.match(rules, /incoming\(\)\.activeDeviceId == existing\(\)\.activeDeviceId/);
  assert.match(rules, /incoming\(\)\.createdAt == request\.time/);
  assert.match(rules, /incoming\(\)\.updatedAt == request\.time/);
});

test('both Razorpay payment link and first WhatsApp payment method link remain preserved', () => {
  assert.equal(RAZORPAY_PREMIUM_LINK, 'https://rzp.io/rzp/GHEvibw9');
  assert.equal(WHATSAPP_PREMIUM_LINK, 'https://wa.me/message/6FSCTMUBFVESK1?src=qr');
});

test('Razorpay payment requires email login first, auto-activates Premium on payment, and blocks two devices using same email simultaneously', () => {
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

  // 2. Log in with alice@gmail.com on device-primary-01 and pay via Razorpay
  setCurrentAuthEmail('alice@gmail.com');
  const loggedInStart = startRazorpayCheckout({ email: 'alice@gmail.com', uid: 'uid_alice' });
  assert.equal(loggedInStart.ok, true);
  assert.match(String(loggedInStart.checkoutUrl), /^https:\/\/rzp\.io\/rzp\/GHEvibw9\?email=alice%40gmail\.com$/);

  const activation = activateRazorpayPremium({
    email: 'alice@gmail.com',
    uid: 'uid_alice',
    paymentId: 'pay_RzpSuccess99'
  });
  assert.equal(activation.ok, true);

  // 3. Alice has Premium active on device-primary-01
  const statusDevice1 = getUsageStatus();
  assert.equal(statusDevice1.premiumActive, true);
  assert.equal(statusDevice1.deviceConflict, false);
  assert.equal(statusDevice1.boundEmail, 'alice@gmail.com');
  assert.equal(statusDevice1.boundDeviceId, 'device-primary-01');
  assert.ok(getPremiumAccessProof());

  // 4. If Alice logs out or Bob logs in on device-primary-01, Alice's Premium is NOT accessible to Bob or logged-out users
  setCurrentAuthEmail('');
  assert.equal(getUsageStatus().premiumActive, false);
  assert.equal(getUsageStatus().requiresLoginForEmail, 'alice@gmail.com');

  setCurrentAuthEmail('bob@gmail.com');
  assert.equal(getUsageStatus().premiumActive, false);

  // 5. Switch to a SECOND device (device-secondary-02) while Alice is logged in at the same time -> BLOCKED!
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
    paymentId: 'pay_Hijack'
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
    paymentId: 'pay_RzpSuccess99'
  });
  assert.equal(getUsageStatus().premiumActive, false);
  assert.equal(getUsageStatus().deviceConflict, true);
});

test('detectRazorpayPaymentFromUrl detects Razorpay redirect callback parameters and Razorpay referrer automatically', () => {
  assert.equal(detectRazorpayPaymentFromUrl('').detected, false);
  assert.equal(detectRazorpayPaymentFromUrl('', 'https://google.com/', true).detected, false);
  assert.equal(detectRazorpayPaymentFromUrl('', 'https://pages.razorpay.com/pl_123', false).detected, false);

  const callback = detectRazorpayPaymentFromUrl(
    '?razorpay_payment_id=pay_Auto98765&razorpay_payment_link_status=paid'
  );
  assert.equal(callback.detected, true);
  assert.equal(callback.paymentId, 'pay_Auto98765');
  assert.equal(callback.status, 'paid');

  const referrerCallback = detectRazorpayPaymentFromUrl(
    '',
    'https://pages.razorpay.com/pl_GHEvibw9',
    true
  );
  assert.equal(referrerCallback.detected, true);
  assert.equal(referrerCallback.status, 'paid');
});
