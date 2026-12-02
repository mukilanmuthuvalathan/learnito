import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {
  signPremiumToken,
  verifyFirestoreCloudPremium,
  verifyPremiumToken,
  verifyRazorpayPaymentRequest
} from './razorpay.ts';

test('verifyRazorpayPaymentRequest works without login email and rejects invalid device ID or missing/invalid payment IDs', async () => {
  const noEmailPending = await verifyRazorpayPaymentRequest(
    {
      email: '',
      deviceId: 'dev-1',
      paymentId: 'pay_Abcdef123456'
    },
    { GEMINI_API_KEY: 'test-secret' }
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

test('verifyRazorpayPaymentRequest never grants Premium when Razorpay API credentials are unconfigured', async () => {
  const res = await verifyRazorpayPaymentRequest(
    {
      deviceId: 'dev-1',
      paymentId: 'pay_Abcdef123456'
    },
    { GEMINI_API_KEY: 'test-secret' }
  );

  assert.equal(res.status, 202);
  assert.equal(res.ok, false);
  assert.equal(res.verified, false);
  assert.equal(res.pendingVerification, true);
  assert.equal(res.entitlementToken, undefined);
});

test('verifyRazorpayPaymentRequest verifies captured payments via Razorpay API independently of login email and blocks failed, unpaid, or tampered payments', async () => {
  const env = {
    RAZORPAY_KEY_ID: 'rzp_test_123',
    RAZORPAY_KEY_SECRET: 'rzp_secret_456',
    PREMIUM_TOKEN_SECRET: 'token-signing-secret'
  };

  // Failed payment -> blocked (402)
  const failedRes = await verifyRazorpayPaymentRequest(
    {
      deviceId: 'dev-1',
      paymentId: 'pay_FailedPayment1'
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

  // Guest / separate-email captured payment -> succeeds cleanly (200) without requiring login match
  const separateCheckoutRes = await verifyRazorpayPaymentRequest(
    {
      deviceId: 'dev-1',
      paymentId: 'pay_GuestCheckout123'
    },
    env,
    async () =>
      new Response(
        JSON.stringify({
          id: 'pay_GuestCheckout123',
          status: 'captured',
          amount: 9900,
          email: 'payer-receipt@gmail.com'
        }),
        { status: 200 }
      )
  );
  assert.equal(separateCheckoutRes.ok, true);
  assert.equal(separateCheckoutRes.verified, true);
  assert.equal(separateCheckoutRes.status, 200);
  const separateToken = verifyPremiumToken(separateCheckoutRes.entitlementToken, 'dev-1', env);
  assert.ok(separateToken);
  assert.equal(separateToken.paymentId, 'pay_GuestCheckout123');

  // Invalid signature -> blocked (403)
  const badSigRes = await verifyRazorpayPaymentRequest(
    {
      deviceId: 'dev-1',
      paymentId: 'pay_Captured123456',
      paymentLinkId: 'plink_1',
      paymentLinkReferenceId: 'ref_1',
      paymentLinkStatus: 'paid',
      signature: 'bad-signature'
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

  // Authentic captured payment with matching signature -> unlocked with signed device token without requiring login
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
      signature: validSig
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
