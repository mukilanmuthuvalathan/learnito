import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {
  handleRazorpayWebhookRequest,
  hashEmailSha256,
  signPremiumToken,
  verifyFirestoreCloudPremium,
  verifyFirestoreDeviceLock,
  verifyPremiumToken,
  verifyRazorpayPaymentRequest
} from './razorpay.ts';

const offlineNotFoundFetch: typeof fetch = async () => new Response('Not Found', { status: 404 });

test('verifyRazorpayPaymentRequest binds paying deviceId in Firestore without Razorpay secrets and blocks invalid/failed/reused payments', async () => {
  let committedPayload: Record<string, unknown> | null = null;
  let storedLockActiveDeviceId = '';
  const mockFetch: typeof fetch = async (url, init) => {
    const targetUrl = String(url);
    if (targetUrl.includes('/payment_id_locks/pay_Abcdef123456') && storedLockActiveDeviceId) {
      return new Response(
        JSON.stringify({
          fields: {
            paymentId: { stringValue: 'pay_Abcdef123456' },
            activeDeviceId: { stringValue: storedLockActiveDeviceId },
            adminApproved: { booleanValue: true },
            premiumExpiresAt: { stringValue: new Date(Date.now() + 86400000).toISOString() }
          }
        }),
        { status: 200 }
      );
    }
    if (targetUrl.includes(':commit') && init?.body) {
      committedPayload = JSON.parse(String(init.body)) as Record<string, unknown>;
      storedLockActiveDeviceId = 'dev-1';
      return new Response(JSON.stringify({ writeResults: [] }), { status: 200 });
    }
    return new Response('Not Found', { status: 404 });
  };

  const verifiedRes = await verifyRazorpayPaymentRequest(
    {
      deviceId: 'dev-1',
      paymentId: 'pay_Abcdef123456'
    },
    { GEMINI_API_KEY: 'test-secret' },
    mockFetch
  );
  assert.equal(verifiedRes.status, 200);
  assert.equal(verifiedRes.ok, true);
  assert.equal(verifiedRes.verified, true);
  assert.ok(verifiedRes.entitlementToken);
  assert.ok(committedPayload);
  const writes = (committedPayload as { writes: Array<Record<string, unknown>> }).writes;
  assert.equal(writes.length, 2);
  assert.ok(String((writes[0].update as { name: string }).name).endsWith('/device_locks/dev-1'));
  assert.ok(String((writes[1].update as { name: string }).name).endsWith('/payment_id_locks/pay_Abcdef123456'));

  // Second device attempting to reuse pay_Abcdef123456 is blocked
  const conflictRes = await verifyRazorpayPaymentRequest(
    {
      deviceId: 'dev-2',
      paymentId: 'pay_Abcdef123456'
    },
    { GEMINI_API_KEY: 'test-secret' },
    mockFetch
  );
  assert.equal(conflictRes.ok, false);
  assert.equal(conflictRes.status, 403);
  assert.equal(conflictRes.deviceConflict, true);

  // Second device passing reference_id belonging to an existing device_locks record is blocked
  const refConflictRes = await verifyRazorpayPaymentRequest(
    {
      deviceId: 'dev-2',
      paymentId: 'pay_BrandNew123456',
      paymentLinkReferenceId: 'dev-1'
    },
    { GEMINI_API_KEY: 'test-secret' },
    async (url) => {
      if (String(url).includes('/device_locks/dev-1')) {
        return new Response(
          JSON.stringify({
            fields: {
              deviceId: { stringValue: 'dev-1' },
              activeDeviceId: { stringValue: 'dev-1' },
              status: { stringValue: 'checkout_started' }
            }
          }),
          { status: 200 }
        );
      }
      return new Response('Not Found', { status: 404 });
    }
  );
  assert.equal(refConflictRes.ok, false);
  assert.equal(refConflictRes.status, 403);
  assert.equal(refConflictRes.deviceConflict, true);
  assert.equal(refConflictRes.boundDeviceId, 'dev-1');

  // Failed link status is rejected even without Razorpay secrets
  const failedStatus = await verifyRazorpayPaymentRequest(
    {
      deviceId: 'dev-3',
      paymentId: 'pay_FailedLink123',
      paymentLinkStatus: 'failed',
      skipFirestoreLookup: true
    },
    { GEMINI_API_KEY: 'test-secret' }
  );
  assert.equal(failedStatus.ok, false);
  assert.equal(failedStatus.status, 402);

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

test('start_checkout registers silent checkout_started in backend without granting Premium', async () => {
  let committedWrites: Array<Record<string, unknown>> = [];
  const res = await verifyRazorpayPaymentRequest(
    { action: 'start_checkout', deviceId: 'dev-checkout-1' },
    { GEMINI_API_KEY: 'test-secret' },
    async (url, init) => {
      if (String(url).includes(':commit') && init?.body) {
        const parsed = JSON.parse(String(init.body)) as { writes: Array<Record<string, unknown>> };
        committedWrites = parsed.writes;
        return new Response(JSON.stringify({ writeResults: [] }), { status: 200 });
      }
      return new Response('Not Found', { status: 404 });
    }
  );

  assert.equal(res.status, 200);
  assert.equal(res.ok, true);
  assert.equal(res.verified, false);
  assert.equal(res.checkoutStarted, true);
  assert.equal(committedWrites.length, 1);
  assert.ok(String((committedWrites[0].update as { name: string }).name).endsWith('/device_locks/dev-checkout-1'));
  const fields = (committedWrites[0].update as { fields: Record<string, { stringValue?: string; booleanValue?: boolean }> }).fields;
  assert.equal(fields.status.stringValue, 'checkout_started');
  assert.equal(fields.adminApproved.booleanValue, false);
});

test('verifyRazorpayPaymentRequest verifies captured payments via Razorpay API, binds device_locks + payment_id_locks, and blocks unpaid/mismatched attempts', async () => {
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

  // Payment created for another deviceId -> blocked (403)
  const wrongDeviceNoteRes = await verifyRazorpayPaymentRequest(
    {
      deviceId: 'dev-2',
      paymentId: 'pay_OwnedByDev1',
      skipFirestoreLookup: true
    },
    env,
    async () =>
      new Response(
        JSON.stringify({
          id: 'pay_OwnedByDev1',
          status: 'captured',
          amount: 9900,
          notes: { device_id: 'dev-1' }
        }),
        { status: 200 }
      )
  );
  assert.equal(wrongDeviceNoteRes.ok, false);
  assert.equal(wrongDeviceNoteRes.deviceConflict, true);
  assert.equal(wrongDeviceNoteRes.status, 403);

  // Captured payment without requiring user email -> locks device_locks/{deviceId} + payment_id_locks/{paymentId}
  let verifiedCommitWrites: Array<Record<string, unknown>> = [];
  const separateCheckoutRes = await verifyRazorpayPaymentRequest(
    {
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
          notes: { device_id: 'dev-1' }
        }),
        { status: 200 }
      );
    }
  );
  assert.equal(separateCheckoutRes.ok, true);
  assert.equal(separateCheckoutRes.verified, true);
  assert.equal(separateCheckoutRes.status, 200);
  assert.equal(verifiedCommitWrites.length, 2);
  assert.ok(String((verifiedCommitWrites[0].update as { name: string }).name).endsWith('/device_locks/dev-1'));
  assert.ok(String((verifiedCommitWrites[1].update as { name: string }).name).endsWith('/payment_id_locks/pay_GuestCheckout123'));

  const separateToken = verifyPremiumToken(separateCheckoutRes.entitlementToken, 'dev-1', env);
  assert.ok(separateToken);
  assert.equal(separateToken.paymentId, 'pay_GuestCheckout123');
  assert.equal(separateToken.deviceId, 'dev-1');

  // Invalid link signature -> blocked (403)
  const badSigRes = await verifyRazorpayPaymentRequest(
    {
      deviceId: 'dev-1',
      paymentId: 'pay_Captured123456',
      paymentLinkId: 'plink_1',
      paymentLinkReferenceId: 'dev-1',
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
          amount: 9900
        }),
        { status: 200 }
      )
  );
  assert.equal(badSigRes.ok, false);
  assert.equal(badSigRes.status, 403);

  // Authentic captured payment with matching signature -> unlocked with signed device token
  const validSig = crypto
    .createHmac('sha256', env.RAZORPAY_KEY_SECRET)
    .update('plink_1|dev-1|paid|pay_Captured123456')
    .digest('hex');

  const okRes = await verifyRazorpayPaymentRequest(
    {
      deviceId: 'dev-1',
      paymentId: 'pay_Captured123456',
      paymentLinkId: 'plink_1',
      paymentLinkReferenceId: 'dev-1',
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
          amount: 9900
        }),
        { status: 200 }
      )
  );

  assert.equal(okRes.status, 200);
  assert.equal(okRes.ok, true);
  assert.equal(okRes.verified, true);
  assert.ok(okRes.entitlementToken);

  // Cross-device token usage is rejected
  assert.equal(verifyPremiumToken(okRes.entitlementToken, 'dev-other', env), null);

  // Expired token is rejected
  const expired = signPremiumToken(
    {
      email: '',
      uid: '',
      deviceId: 'dev-1',
      paymentId: 'pay_Captured123456',
      exp: Date.now() - 1000
    },
    env
  );
  assert.equal(verifyPremiumToken(expired, 'dev-1', env), null);
});

test('check_device reconciles recent Razorpay payments by deviceId, respects device_locks, and blocks second device reusing a locked paymentId', async () => {
  const env = {
    RAZORPAY_KEY_ID: 'rzp_test_123',
    RAZORPAY_KEY_SECRET: 'rzp_secret_456',
    PREMIUM_TOKEN_SECRET: 'token-signing-secret'
  };
  const futureIso = new Date(Date.now() + 86400000).toISOString();
  const validTokenForDev1 = signPremiumToken(
    {
      email: '',
      uid: '',
      deviceId: 'dev-1',
      paymentId: 'pay_PaidOnce123456',
      exp: Date.now() + 86400000
    },
    env
  );

  const lockFetch: typeof fetch = async (url) => {
    const targetUrl = String(url);
    if (targetUrl.includes('/device_locks/dev-1')) {
      return new Response(
        JSON.stringify({
          fields: {
            deviceId: { stringValue: 'dev-1' },
            activeDeviceId: { stringValue: 'dev-1' },
            paymentId: { stringValue: 'pay_PaidOnce123456' },
            paymentMethod: { stringValue: 'razorpay' },
            status: { stringValue: 'verified' },
            entitlementToken: { stringValue: validTokenForDev1 },
            adminApproved: { booleanValue: false },
            premiumExpiresAt: { stringValue: futureIso }
          }
        }),
        { status: 200 }
      );
    }
    if (targetUrl.includes('/payment_id_locks/pay_PaidOnce123456')) {
      return new Response(
        JSON.stringify({
          fields: {
            paymentId: { stringValue: 'pay_PaidOnce123456' },
            activeDeviceId: { stringValue: 'dev-1' },
            entitlementToken: { stringValue: validTokenForDev1 },
            adminApproved: { booleanValue: false },
            premiumExpiresAt: { stringValue: futureIso }
          }
        }),
        { status: 200 }
      );
    }
    if (targetUrl.includes('api.razorpay.com/v1/payments?')) {
      return new Response(
        JSON.stringify({
          items: [
            {
              id: 'pay_Reconciled9876',
              status: 'captured',
              amount: 9900,
              notes: { device_id: 'dev-mobile-upi' }
            }
          ]
        }),
        { status: 200 }
      );
    }
    return new Response('Not Found', { status: 404 });
  };

  // Same device checking by deviceId -> unlocked automatically (200)
  const dev1Check = await verifyRazorpayPaymentRequest(
    { action: 'check_device', deviceId: 'dev-1' },
    env,
    lockFetch
  );
  assert.equal(dev1Check.status, 200);
  assert.equal(dev1Check.verified, true);
  assert.ok(dev1Check.entitlementToken);

  // Other unpaid device checking by deviceId -> remains free (verified: false)
  const dev2Check = await verifyRazorpayPaymentRequest(
    { action: 'check_device', deviceId: 'dev-unpaid-2' },
    env,
    lockFetch
  );
  assert.equal(dev2Check.status, 200);
  assert.equal(dev2Check.verified, false);

  // Mobile UPI return without redirect params: backend auto-matches captured payment via notes.device_id
  const mobileReconcileCheck = await verifyRazorpayPaymentRequest(
    { action: 'check_device', deviceId: 'dev-mobile-upi', forceSync: true },
    env,
    lockFetch
  );
  assert.equal(mobileReconcileCheck.status, 200);
  assert.equal(mobileReconcileCheck.verified, true);
  assert.equal(mobileReconcileCheck.paymentId, 'pay_Reconciled9876');

  // Second device attempting to reuse dev-1's paymentId -> strictly blocked (403)
  const reuseAttempt = await verifyRazorpayPaymentRequest(
    { deviceId: 'dev-2', paymentId: 'pay_PaidOnce123456' },
    env,
    lockFetch
  );
  assert.equal(reuseAttempt.status, 403);
  assert.equal(reuseAttempt.ok, false);
  assert.equal(reuseAttempt.deviceConflict, true);

  // Forged lock (adminApproved: false and invalid HMAC token) is ignored
  const forgedLockCheck = await verifyRazorpayPaymentRequest(
    { action: 'check_device', deviceId: 'dev-victim', syncRazorpay: false },
    env,
    async () =>
      new Response(
        JSON.stringify({
          fields: {
            deviceId: { stringValue: 'dev-victim' },
            activeDeviceId: { stringValue: 'dev-victim' },
            paymentId: { stringValue: 'pay_Forged123456' },
            status: { stringValue: 'verified' },
            entitlementToken: { stringValue: 'forged.invalid.token' },
            adminApproved: { booleanValue: false },
            premiumExpiresAt: { stringValue: futureIso }
          }
        }),
        { status: 200 }
      )
  );
  assert.equal(forgedLockCheck.status, 200);
  assert.equal(forgedLockCheck.verified, false);

  // Verify Firestore device lock helper accepts adminApproved device-1 and rejects revoked device
  const adminLock = await verifyFirestoreDeviceLock({
    expectedDeviceId: 'dev-1',
    requireAdminApproved: true,
    env,
    fetchFn: async () =>
      new Response(
        JSON.stringify({
          fields: {
            deviceId: { stringValue: 'dev-1' },
            activeDeviceId: { stringValue: 'dev-1' },
            paymentId: { stringValue: 'pay_AdminApproved1' },
            status: { stringValue: 'verified' },
            entitlementToken: { stringValue: '' },
            adminApproved: { booleanValue: true },
            premiumExpiresAt: { stringValue: futureIso }
          }
        }),
        { status: 200 }
      )
  });
  assert.equal(adminLock.found, true);
  assert.equal(adminLock.matchesDevice, true);
  assert.equal(adminLock.adminApproved, true);

  // Legacy email-hash test preserved for backwards safety
  const emailHash = hashEmailSha256('paid@gmail.com');
  assert.equal(emailHash.length, 64);
});

test('handleRazorpayWebhookRequest validates signature and silently activates paid deviceId in backend', async () => {
  const env = {
    RAZORPAY_WEBHOOK_SECRET: 'whsec_test_secret_123',
    PREMIUM_TOKEN_SECRET: 'token-signing-secret'
  };

  const payloadBody = JSON.stringify({
    event: 'payment.captured',
    payload: {
      payment: {
        entity: {
          id: 'pay_Webhook998877',
          status: 'captured',
          amount: 9900,
          notes: { device_id: 'dev-phone-99' }
        }
      }
    }
  });

  // Invalid signature rejected (401)
  const badRes = await handleRazorpayWebhookRequest(
    { rawBody: payloadBody, signature: 'wrong-sig', skipFirestoreLookup: true },
    env,
    offlineNotFoundFetch
  );
  assert.equal(badRes.status, 401);
  assert.equal(badRes.verified, false);

  // Valid signature commits device_locks/dev-phone-99 & payment_id_locks/pay_Webhook998877
  const goodSig = crypto
    .createHmac('sha256', env.RAZORPAY_WEBHOOK_SECRET)
    .update(payloadBody)
    .digest('hex');

  let committedWrites: Array<Record<string, unknown>> = [];
  const okRes = await handleRazorpayWebhookRequest(
    { rawBody: payloadBody, signature: goodSig },
    env,
    async (url, init) => {
      if (String(url).includes(':commit') && init?.body) {
        const parsed = JSON.parse(String(init.body)) as { writes: Array<Record<string, unknown>> };
        committedWrites = parsed.writes;
        return new Response(JSON.stringify({ writeResults: [] }), { status: 200 });
      }
      return new Response('Not Found', { status: 404 });
    }
  );
  assert.equal(okRes.status, 200);
  assert.equal(okRes.ok, true);
  assert.equal(okRes.verified, true);
  assert.equal(okRes.deviceId, 'dev-phone-99');
  assert.equal(committedWrites.length, 2);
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
