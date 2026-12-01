import test from 'node:test';
import assert from 'node:assert/strict';
import { isHostnameAuthorizedInList } from './firebase';

const SAMPLE_DOMAINS = [
  'just-gradient-4fx4d.firebaseapp.com',
  'just-gradient-4fx4d.web.app',
  'ais-dev-xqjqba3j45zgzt5svjfqjx-834450504170.asia-northeast1.run.app',
  'learnitoai.vercel.app'
];

test('matches exact authorized domains case-insensitively', () => {
  assert.equal(isHostnameAuthorizedInList('learnitoai.vercel.app', SAMPLE_DOMAINS), true);
  assert.equal(isHostnameAuthorizedInList('LEARNITOAI.VERCEL.APP', SAMPLE_DOMAINS), true);
  assert.equal(isHostnameAuthorizedInList('learnitoai.vercel.app:443', SAMPLE_DOMAINS), true);
});

test('matches valid subdomains of authorized domains', () => {
  assert.equal(isHostnameAuthorizedInList('www.learnitoai.vercel.app', SAMPLE_DOMAINS), true);
  assert.equal(isHostnameAuthorizedInList('app.just-gradient-4fx4d.web.app', SAMPLE_DOMAINS), true);
});

test('rejects unauthorized domains and lookalike suffix domains', () => {
  assert.equal(
    isHostnameAuthorizedInList('learnitoai.vercel.app', [
      'just-gradient-4fx4d.firebaseapp.com',
      'just-gradient-4fx4d.web.app'
    ]),
    false
  );
  assert.equal(isHostnameAuthorizedInList('evil-learnitoai.vercel.app', SAMPLE_DOMAINS), false);
  assert.equal(isHostnameAuthorizedInList('', SAMPLE_DOMAINS), false);
  assert.equal(isHostnameAuthorizedInList('learnitoai.vercel.app', []), false);
});
