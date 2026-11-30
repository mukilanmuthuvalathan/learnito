import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeExpectedPremiumCode,
  mapLearnitoApiError,
  resolveLearnitoChatApiKey,
  verifyPremiumProof
} from './learnitoAi.ts';
import { createDevicePremiumCode } from '../src/premium.js';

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

test('verifyPremiumProof accepts matching client device code and rejects free or tampered requests', () => {
  const deviceId = 'device-test-9999-abcd';
  const clientCode = createDevicePremiumCode(deviceId);
  assert.equal(computeExpectedPremiumCode(deviceId), clientCode);
  assert.equal(verifyPremiumProof({ deviceId, code: clientCode }), true);
  assert.equal(verifyPremiumProof({ deviceId, code: clientCode.toLowerCase() }), true);
  assert.equal(verifyPremiumProof({ deviceId, code: 'LA-WRONG0000000' }), false);
  assert.equal(verifyPremiumProof({ deviceId: '', code: clientCode }), false);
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
