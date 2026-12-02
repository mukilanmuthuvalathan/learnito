import test from 'node:test';
import assert from 'node:assert/strict';
import {
  mapLearnitoApiError,
  resolveLearnitoChatApiKey,
  verifyPremiumProof
} from './learnitoAi.ts';
import { signPremiumToken } from './razorpay.ts';

test('resolveLearnitoChatApiKey prefers dedicated LEARNITO_CHAT_GEMINI_API_KEY and falls back to default GEMINI_API_KEY', () => {
  assert.equal(
    resolveLearnitoChatApiKey({
      LEARNITO_CHAT_GEMINI_API_KEY: '  dedicated-key-123  ',
      GEMINI_API_KEY: 'default-key-456'
    }),
    'dedicated-key-123'
  );

  assert.equal(
    resolveLearnitoChatApiKey({
      LEARNITO_CHAT_GEMINI_API_KEY: '',
      GEMINI_API_KEY: 'default-key-456'
    }),
    'default-key-456'
  );

  assert.equal(resolveLearnitoChatApiKey({}), '');
});

test('verifyPremiumProof accepts server-signed entitlementToken bound to device and rejects tampered or cross-device requests', () => {
  const deviceId = 'device-test-9999-abcd';
  const token = signPremiumToken({
    email: 'student@gmail.com',
    uid: 'uid_student',
    deviceId,
    paymentId: 'pay_RzpValid123456',
    exp: Date.now() + 86400000
  });

  assert.equal(
    verifyPremiumProof({
      deviceId,
      boundDeviceId: deviceId,
      email: 'student@gmail.com',
      entitlementToken: token
    }),
    true
  );

  // Wrong device ID must fail (single-device enforcement)
  assert.equal(
    verifyPremiumProof({
      deviceId: 'other-device-xyz',
      entitlementToken: token
    }),
    false
  );

  // Wrong email must fail
  assert.equal(
    verifyPremiumProof({
      deviceId,
      email: 'other@gmail.com',
      entitlementToken: token
    }),
    false
  );

  // Tampered or fabricated proof must fail
  assert.equal(
    verifyPremiumProof({
      deviceId,
      entitlementToken: `${token}tampered`
    }),
    false
  );
  assert.equal(verifyPremiumProof({ deviceId }), false);
  assert.equal(verifyPremiumProof(null), false);
});

test('mapLearnitoApiError handles Premium lock as 403 and never exposes third-party model branding', () => {
  const locked = mapLearnitoApiError(
    Object.assign(new Error('Learnito AI Chat is unlocked for Premium users only.'), {
      name: 'LearnitoPremiumError'
    })
  );
  assert.equal(locked.status, 403);
  assert.ok(!/gemini/i.test(locked.message));

  const missing = mapLearnitoApiError(
    Object.assign(new Error('LEARNITO_KEY_MISSING'), { name: 'LearnitoConfigError' })
  );
  assert.equal(missing.status, 503);
  assert.ok(!/gemini/i.test(missing.message));

  const quota = mapLearnitoApiError(Object.assign(new Error('RESOURCE_EXHAUSTED'), { status: 429 }));
  assert.equal(quota.status, 429);
  assert.ok(!/gemini/i.test(quota.message));
});
