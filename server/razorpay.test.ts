import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {
  hashEmailSha256,
  signPremiumToken,
  verifyFirestoreCloudPremium,
  verifyFirestoreDeviceLock,
  verifyPremiumToken,
  verifyRazorpayPaymentRequest
} from './razorpay.ts';

const offlineNotFoundFetch: typeof fetch = async () => new Response('Not Found', { status: 404 });

test('verifyRazorpayPaymentRequest works without login email and rejects invalid device ID or missing/invalid payment IDs', async () => {
  const noEmailPending = await verifyRazorpayPaymentRequest(
    {
      email: '',
      deviceId: 'dev-1',
      paymentId: 'pay_Abcdef123456',
      skipFirestoreLookup: true
    },
    { GEMINI_API_KEY: 'test-secret' },
    offlineNotFoundFetch
  );
  assert.equal(noEmailPending.status, 202);
  assert.equal(noEmailPending.pendingVerification, true);

  const badDeviceId = await verifyRazorpayPaymentRequest({
    deviceId: '',
    paymentId: 'pay_Abcdef123456'
  });
  assert.equal(badDeviceId.ok, false);
  assert.equal(badDeviceId.status, 400);

  const badPaymentId = await verifyRazorpayPaymentRequest({
    deviceId: 'dev-1',
    paymentId: 'rzp_auto_fake'
  });
  assert.equal(badPaymentId.ok, false);
  assert.equal(badPaymentId.status, 400);

  const emptyPaymentId = await verifyRazorpayPaymentRequest({
    deviceId: 'dev-1',
    paymentId: ''
  });
  assert.equal(emptyPaymentId.ok, false);
  assert.equal(emptyPaymentId.status, 400);
});

test('verifyRazorpayPaymentRequest saves payer email when pending and never grants Premium when Razorpay API credentials are unconfigured', async () => {
  let committedPayload: Record<string, unknown> | null = null;
  const mockFetch: typeof fetch = async (url, init) => {
    const targetUrl = String(url);
    if (targetUrl.includes(':commit') && init?.body) {
      committedPayload = JSON.parse(String(init.body)) as Record<string, unknown>;
      return new Response(JSON.stringify({ writeResults: [] }), { status: 200 });
    }
    return new Response('Not Found', { status: 404 });
  };

  const res = await verifyRazorpayPaymentRequest(
    {
      email: 'PayerOne@gmail.com',
      deviceId: 'dev-1',
      paymentId: 'pay_Abcdef123456'
    },
    { GEMINI_API_KEY: 'test-secret' },
    mockFetch
  );

  assert.equal(res.status, 202);
  assert.equal(res.ok, false);
  assert.equal(res.verified, false);
  assert.equal(res.pendingVerification, true);
  assert.equal(res.payerEmail, 'payerone@gmail.com');
  assert.equal(res.entitlementToken, undefined);
  assert.ok(committedPayload);
  const writes = (committedPayload as { writes: Array<Record<string, unknown>> }).writes;
  assert.equal(writes.length, 1);
  assert.ok(String((writes[0].update as { name: string }).name).endsWith('/payment_emails/pay_Abcdef123456'));
});

test('verifyRazorpayPaymentRequest verifies captured payments via Razorpay API, commits email+device locks, and blocks email mismatch or unpaid states', async () => {
  const env = {
    RAZORPAY_KEY_ID: 'rzp_test_123',
    RAZORPAY_KEY_SECRET: 'rzp_secret_456',
    PREMIUM_TOKEN_SECRET: 'token-signing-secret'
  };

  // Failed payment -> blocked (402)
  const failedRes = await verifyRazorpayPaymentRequest(
    {
      deviceId: 'dev-1',
      paymentId: 'pay_FailedPayment1',
      skipFirestoreLookup: true
    },
    env,
    async () =>
      new Response(
        JSON.stringify({ id: 'pay_FailedPayment1', status: 'failed', amount: 9900 }),
        { status: 200 }
      )
  );
  assert.equal(failedRes.ok, false);
  assert.equal(failedRes.verified, false);
  assert.equal(failedRes.status, 402);

  // Mismatched submitted email vs Razorpay payment email -> blocked (403)
  const mismatchedEmailRes = await verifyRazorpayPaymentRequest(
    {
      email: 'intruder@gmail.com',
      deviceId: 'dev-1',
      paymentId: 'pay_EmailCheck123',
      skipFirestoreLookup: true
    },
    env,
    async () =>
      new Response(
        JSON.stringify({
          id: 'pay_EmailCheck123',
          status: 'captured',
          amount: 9900,
          email: 'realbuyer@gmail.com'
        }),
        { status: 200 }
      )
  );
  assert.equal(mismatchedEmailRes.ok, false);
  assert.equal(mismatchedEmailRes.status, 403);

  // Captured payment saves payer email + binds single device + commits payment_emails, device_locks, payment_id_locks
  let verifiedCommitWrites: Array<Record<string, unknown>> = [];
  const separateCheckoutRes = await verifyRazorpayPaymentRequest(
    {
      email: 'payer-receipt@gmail.com',
      deviceId: 'dev-1',
      paymentId: 'pay_GuestCheckout123'
    },
    env,
    async (url, init) => {
      const targetUrl = String(url);
      if (targetUrl.includes('firestore.googleapis.com') && targetUrl.includes(':commit')) {
        const parsed = JSON.parse(String(init?.body || '{}')) as { writes?: Array<Record<string, unknown>> };
        verifiedCommitWrites = parsed.writes || [];
        return new Response(JSON.stringify({ writeResults: [] }), { status: 200 });
      }
      if (targetUrl.includes('firestore.googleapis.com')) {
        return new Response('Not Found', { status: 404 });
      }
      return new Response(
        JSON.stringify({
          id: 'pay_GuestCheckout123',
          status: 'captured',
          amount: 9900,
          email: 'payer-receipt@gmail.com'
        }),
        { status: 200 }
      );
    }
  );
  assert.equal(separateCheckoutRes.ok, true);
  assert.equal(separateCheckoutRes.verified, true);
  assert.equal(separateCheckoutRes.status, 200);
  assert.equal(separateCheckoutRes.payerEmail, 'payer-receipt@gmail.com');
  assert.equal(verifiedCommitWrites.length, 3);
  const separateToken = verifyPremiumToken(separateCheckoutRes.entitlementToken, 'dev-1', env);
  assert.ok(separateToken);
  assert.equal(separateToken.paymentId, 'pay_GuestCheckout123');
  assert.equal(separateToken.email, 'payer-receipt@gmail.com');

  // Invalid signature -> blocked (403)
  const badSigRes = await verifyRazorpayPaymentRequest(
    {
      deviceId: 'dev-1',
      paymentId: 'pay_Captured123456',
      paymentLinkId: 'plink_1',
      paymentLinkReferenceId: 'ref_1',
      paymentLinkStatus: 'paid',
      signature: 'bad-signature',
      skipFirestoreLookup: true
    },
    env,
    async () =>
      new Response(
        JSON.stringify({
          id: 'pay_Captured123456',
          status: 'captured',
          amount: 9900,
          email: 'student@gmail.com'
        }),
        { status: 200 }
      )
  );
  assert.equal(badSigRes.ok, false);
  assert.equal(badSigRes.status, 403);

  // Authentic captured payment with matching signature -> unlocked with signed device token
  const validSig = crypto
    .createHmac('sha256', env.RAZORPAY_KEY_SECRET)
    .update('plink_1|ref_1|paid|pay_Captured123456')
    .digest('hex');

  const okRes = await verifyRazorpayPaymentRequest(
    {
      deviceId: 'dev-1',
      paymentId: 'pay_Captured123456',
      paymentLinkId: 'plink_1',
      paymentLinkReferenceId: 'ref_1',
      paymentLinkStatus: 'paid',
      signature: validSig,
      skipFirestoreLookup: true
    },
    env,
    async () =>
      new Response(
        JSON.stringify({
          id: 'pay_Captured123456',
          status: 'captured',
          amount: 9900,
          email: 'student@gmail.com'
        }),
        { status: 200 }
      )
  );

  assert.equal(okRes.status, 200);
  assert.equal(okRes.ok, true);
  assert.equal(okRes.verified, true);
  assert.ok(okRes.entitlementToken);

  const verifiedToken = verifyPremiumToken(okRes.entitlementToken, 'dev-1', env);
  assert.ok(verifiedToken);
  assert.equal(verifiedToken.email, 'student@gmail.com');
  assert.equal(verifiedToken.paymentId, 'pay_Captured123456');

  // Cross-device token usage is rejected
  assert.equal(verifyPremiumToken(okRes.entitlementToken, 'dev-other', env), null);

  // Expired token is rejected
  const expired = signPremiumToken(
    {
      email: 'student@gmail.com',
      uid: '',
      deviceId: 'dev-1',
      paymentId: 'pay_Captured123456',
      exp: Date.now() - 1000
    },
    env
  );
  assert.equal(verifyPremiumToken(expired, 'dev-1', env), null);
});

test('Single-device email lock blocks second device even with the exact same paid email and ignores forged unapproved locks', async () => {
  const env = {
    RAZORPAY_KEY_ID: 'rzp_test_123',
    RAZORPAY_KEY_SECRET: 'rzp_secret_456',
    PREMIUM_TOKEN_SECRET: 'token-signing-secret'
  };
  const futureIso = new Date(Date.now() + 86400000).toISOString();
  const payerEmail = 'paidstudent@gmail.com';
  const emailHash = hashEmailSha256(payerEmail);
  const validTokenForDev1 = signPremiumToken(
    {
      email: payerEmail,
      uid: '',
      deviceId: 'dev-1',
      paymentId: 'pay_PaidOnce123456',
      exp: Date.now() + 86400000
    },
    env
  );

  const lockFetch: typeof fetch = async (url) => {
    if (String(url).includes(`/device_locks/${emailHash}`)) {
      return new Response(
        JSON.stringify({
          fields: {
            emailHash: { stringValue: emailHash },
            activeDeviceId: { stringValue: 'dev-1' },
            paymentId: { stringValue: 'pay_PaidOnce123456' },
            paymentMethod: { stringValue: 'razorpay' },
            entitlementToken: { stringValue: validTokenForDev1 },
            adminApproved: { booleanValue: false },
            premiumExpiresAt: { stringValue: futureIso }
          }
        }),
        { status: 200 }
      );
    }
    return new Response('Not Found', { status: 404 });
  };

  // Same device checking same email -> unlocked (200)
  const sameDeviceCheck = await verifyRazorpayPaymentRequest(
    { action: 'check', email: payerEmail, deviceId: 'dev-1' },
    env,
    lockFetch
  );
  assert.equal(sameDeviceCheck.status, 200);
  assert.equal(sameDeviceCheck.verified, true);
  assert.equal(sameDeviceCheck.deviceConflict, false);

  // Second device checking with EXACT SAME email -> blocked (403 deviceConflict)
  const secondDeviceCheck = await verifyRazorpayPaymentRequest(
    { action: 'check', email: payerEmail, deviceId: 'dev-2' },
    env,
    lockFetch
  );
  assert.equal(secondDeviceCheck.status, 403);
  assert.equal(secondDeviceCheck.ok, false);
  assert.equal(secondDeviceCheck.verified, false);
  assert.equal(secondDeviceCheck.deviceConflict, true);
  assert.equal(secondDeviceCheck.boundDeviceId, 'dev-1');

  // Second device attempting verify with same email -> blocked (403 deviceConflict) BEFORE Razorpay call
  const secondDeviceVerify = await verifyRazorpayPaymentRequest(
    { email: payerEmail, deviceId: 'dev-2', paymentId: 'pay_AnotherTry999' },
    env,
    lockFetch
  );
  assert.equal(secondDeviceVerify.status, 403);
  assert.equal(secondDeviceVerify.deviceConflict, true);
  assert.equal(secondDeviceVerify.boundDeviceId, 'dev-1');

  // Forged lock (adminApproved: false and invalid HMAC token) is ignored so attacker cannot DoS victim
  const forgedLockCheck = await verifyRazorpayPaymentRequest(
    { action: 'check', email: payerEmail, deviceId: 'dev-victim' },
    env,
    async () =>
      new Response(
        JSON.stringify({
          fields: {
            emailHash: { stringValue: emailHash },
            activeDeviceId: { stringValue: 'dev-attacker' },
            paymentId: { stringValue: 'pay_Forged123456' },
            entitlementToken: { stringValue: 'forged.invalid.token' },
            adminApproved: { booleanValue: false },
            premiumExpiresAt: { stringValue: futureIso }
          }
        }),
        { status: 200 }
      )
  );
  assert.equal(forgedLockCheck.status, 200);
  assert.equal(forgedLockCheck.deviceConflict, false);
  assert.equal(forgedLockCheck.verified, false);

  // Admin-approved lock grants on bound device and blocks all others in verifyFirestoreDeviceLock
  const adminLockFetch: typeof fetch = async () =>
    new Response(
      JSON.stringify({
        fields: {
          emailHash: { stringValue: emailHash },
          activeDeviceId: { stringValue: 'dev-1' },
          paymentId: { stringValue: 'pay_AdminApproved1' },
          entitlementToken: { stringValue: '' },
          adminApproved: { booleanValue: true },
          premiumExpiresAt: { stringValue: futureIso }
        }
      }),
      { status: 200 }
    );

  const lockMatch = await verifyFirestoreDeviceLock({
    email: payerEmail,
    expectedDeviceId: 'dev-1',
    requireAdminApproved: true,
    env,
    fetchFn: adminLockFetch
  });
  assert.equal(lockMatch.found, true);
  assert.equal(lockMatch.matchesDevice, true);

  const lockMismatch = await verifyFirestoreDeviceLock({
    email: payerEmail,
    expectedDeviceId: 'dev-2',
    requireAdminApproved: true,
    env,
    fetchFn: adminLockFetch
  });
  assert.equal(lockMismatch.found, true);
  assert.equal(lockMismatch.matchesDevice, false);
  assert.equal(lockMismatch.boundDeviceId, 'dev-1');
});

test('verifyFirestoreCloudPremium rejects legacy unverified paymentIds and allows verified pay_/admin_ IDs', async () => {
  const futureIso = new Date(Date.now() + 86400000).toISOString();

  const legacyRejected = await verifyFirestoreCloudPremium({
    idToken: 'fake-id-token',
    uid: 'uid_1',
    expectedDeviceId: 'dev-1',
    fetchFn: async () =>
      new Response(
        JSON.stringify({
          fields: {
            premiumActive: { booleanValue: true },
            activeDeviceId: { stringValue: 'dev-1' },
            premiumExpiresAt: { stringValue: futureIso },
            paymentMethod: { stringValue: 'razorpay' },
            paymentId: { stringValue: 'rzp_auto_old123' }
          }
        }),
        { status: 200 }
      )
  });
  assert.equal(legacyRejected, false);

  const adminAllowed = await verifyFirestoreCloudPremium({
    idToken: 'fake-id-token',
    uid: 'uid_1',
    expectedDeviceId: 'dev-1',
    fetchFn: async () =>
      new Response(
        JSON.stringify({
          fields: {
            premiumActive: { booleanValue: true },
            activeDeviceId: { stringValue: 'dev-1' },
            premiumExpiresAt: { stringValue: futureIso },
            paymentMethod: { stringValue: 'razorpay' },
            paymentId: { stringValue: 'admin_m123abc' }
          }
        }),
        { status: 200 }
      )
  });
  assert.equal(adminAllowed, true);
});
