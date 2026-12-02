import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const PREMIUM_DURATION_MS = 28 * 24 * 60 * 60 * 1000;
const RAZORPAY_PAYMENT_ID_REGEX = /^pay_[A-Za-z0-9]{10,40}$/;
const DEVICE_ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;

interface FirebaseAppletConfig {
  projectId: string;
  firestoreDatabaseId: string;
}

let cachedFirebaseConfig: FirebaseAppletConfig | null = null;

export function getFirebaseConfig(
  env: Record<string, string | undefined> = process.env
): FirebaseAppletConfig | null {
  if (cachedFirebaseConfig) return cachedFirebaseConfig;
  const candidatePaths = [
    path.resolve(process.cwd(), 'firebase-applet-config.json'),
    path.resolve(import.meta.dirname, '..', 'firebase-applet-config.json')
  ];
  for (const configPath of candidatePaths) {
    try {
      if (fs.existsSync(configPath)) {
        const parsed = JSON.parse(fs.readFileSync(configPath, 'utf8')) as Partial<FirebaseAppletConfig>;
        if (parsed.projectId && parsed.firestoreDatabaseId) {
          cachedFirebaseConfig = {
            projectId: String(parsed.projectId),
            firestoreDatabaseId: String(parsed.firestoreDatabaseId)
          };
          return cachedFirebaseConfig;
        }
      }
    } catch {
      // Ignore invalid config candidate
    }
  }
  cachedFirebaseConfig = {
    projectId: String(env.FIREBASE_PROJECT_ID || 'just-gradient-4fx4d'),
    firestoreDatabaseId: String(
      env.FIRESTORE_DATABASE_ID || 'ai-studio-learnitoaistudyn-5e6e25dd-b48b-4709-99c8-d1dcef7f4be5'
    )
  };
  return cachedFirebaseConfig;
}

export function normalizeEmail(email: unknown): string {
  return String(email || '').trim().toLowerCase();
}

export function isValidEmail(email: unknown): boolean {
  const normalized = normalizeEmail(email);
  return Boolean(normalized && normalized.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized));
}

export function hashEmailSha256(email: unknown): string {
  const normalized = normalizeEmail(email);
  if (!normalized) return '';
  return crypto.createHash('sha256').update(normalized).digest('hex');
}

export function isValidRazorpayPaymentId(paymentId: unknown): boolean {
  return RAZORPAY_PAYMENT_ID_REGEX.test(String(paymentId || '').trim());
}

export function isValidDeviceId(deviceId: unknown): boolean {
  const clean = String(deviceId || '').trim();
  return Boolean(clean && clean !== 'unbound' && DEVICE_ID_REGEX.test(clean));
}

export function resolveRazorpayCredentials(
  env: Record<string, string | undefined> = process.env
): { keyId: string; keySecret: string } | null {
  const keyId = String(env.RAZORPAY_KEY_ID || '').trim();
  const keySecret = String(env.RAZORPAY_KEY_SECRET || '').trim();
  if (!keyId || !keySecret) return null;
  return { keyId, keySecret };
}

export function resolveRazorpayWebhookSecret(
  env: Record<string, string | undefined> = process.env
): string {
  return String(env.RAZORPAY_WEBHOOK_SECRET || env.RAZORPAY_KEY_SECRET || '').trim();
}

export function getServerSigningSecret(
  env: Record<string, string | undefined> = process.env
): string {
  return String(
    env.PREMIUM_TOKEN_SECRET ||
      env.RAZORPAY_KEY_SECRET ||
      env.LEARNITO_CHAT_GEMINI_API_KEY ||
      env.GEMINI_API_KEY ||
      'learnito-local-signing-fallback'
  ).trim();
}

export interface SignedPremiumPayload {
  email: string;
  uid: string;
  deviceId: string;
  paymentId: string;
  exp: number;
  iat: number;
}

function toBase64Url(input: string): string {
  return Buffer.from(input, 'utf8').toString('base64url');
}

function fromBase64Url(input: string): string {
  return Buffer.from(input, 'base64url').toString('utf8');
}

export function signPremiumToken(
  payload: Omit<SignedPremiumPayload, 'iat'>,
  env: Record<string, string | undefined> = process.env
): string {
  const fullPayload: SignedPremiumPayload = {
    email: normalizeEmail(payload.email),
    uid: String(payload.uid || '').trim(),
    deviceId: String(payload.deviceId || '').trim(),
    paymentId: String(payload.paymentId || '').trim(),
    exp: Number(payload.exp),
    iat: Date.now()
  };
  const encoded = toBase64Url(JSON.stringify(fullPayload));
  const sig = crypto
    .createHmac('sha256', getServerSigningSecret(env))
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifyPremiumToken(
  token: unknown,
  expectedDeviceId = '',
  env: Record<string, string | undefined> = process.env
): SignedPremiumPayload | null {
  const raw = String(token || '').trim();
  if (!raw || !raw.includes('.')) return null;

  const [encoded, sig] = raw.split('.');
  if (!encoded || !sig) return null;

  const expectedSig = crypto
    .createHmac('sha256', getServerSigningSecret(env))
    .update(encoded)
    .digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(fromBase64Url(encoded)) as Partial<SignedPremiumPayload>;
    if (!parsed || !parsed.deviceId || !parsed.paymentId || !parsed.exp) return null;
    if (Number(parsed.exp) <= Date.now()) return null;
    if (!isValidRazorpayPaymentId(parsed.paymentId)) return null;
    if (!isValidDeviceId(parsed.deviceId)) return null;
    if (expectedDeviceId && parsed.deviceId !== expectedDeviceId) return null;

    return {
      email: normalizeEmail(parsed.email),
      uid: String(parsed.uid || ''),
      deviceId: String(parsed.deviceId),
      paymentId: String(parsed.paymentId),
      exp: Number(parsed.exp),
      iat: Number(parsed.iat || 0)
    };
  } catch {
    return null;
  }
}

export function verifyRazorpayPaymentLinkSignature(params: {
  paymentId: string;
  paymentLinkId?: string;
  paymentLinkReferenceId?: string;
  paymentLinkStatus?: string;
  signature?: string;
  keySecret: string;
}): boolean {
  const sig = String(params.signature || '').trim();
  const linkId = String(params.paymentLinkId || '').trim();
  const refId = String(params.paymentLinkReferenceId || '').trim();
  const status = String(params.paymentLinkStatus || '').trim();
  const paymentId = String(params.paymentId || '').trim();
  if (!sig || !linkId || !status || !paymentId) return false;

  const message = `${linkId}|${refId}|${status}|${paymentId}`;
  const expected = crypto
    .createHmac('sha256', params.keySecret)
    .update(message)
    .digest('hex');

  const a = Buffer.from(sig.toLowerCase());
  const b = Buffer.from(expected.toLowerCase());
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export function verifyRazorpayWebhookSignature(
  rawBody: string,
  signature: string,
  webhookSecret: string
): boolean {
  const cleanSig = String(signature || '').trim().toLowerCase();
  const cleanSecret = String(webhookSecret || '').trim();
  if (!cleanSig || !cleanSecret || !rawBody) return false;

  const expected = crypto
    .createHmac('sha256', cleanSecret)
    .update(rawBody)
    .digest('hex')
    .toLowerCase();

  const a = Buffer.from(cleanSig);
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

interface FirestoreFieldValue {
  booleanValue?: boolean;
  stringValue?: string;
  timestampValue?: string;
}

export type DeviceLockStatus = 'checkout_started' | 'pending' | 'verified' | 'rejected';

export interface VerifiedLockDoc {
  exists: boolean;
  deviceId: string;
  emailHash: string;
  activeDeviceId: string;
  paymentId: string;
  paymentMethod: string;
  status: DeviceLockStatus;
  entitlementToken: string;
  adminApproved: boolean;
  premiumExpiresAt: string;
  expiresMs: number;
  updatedMs: number;
  isVerifiedActive: boolean;
}

async function fetchRawLockDoc(
  collectionName: 'device_locks' | 'payment_id_locks',
  docId: string,
  env: Record<string, string | undefined> = process.env,
  fetchFn: typeof fetch = fetch
): Promise<VerifiedLockDoc | null> {
  if (!docId) return null;
  const config = getFirebaseConfig(env);
  if (!config) return null;

  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    config.projectId
  )}/databases/${encodeURIComponent(config.firestoreDatabaseId)}/documents/${encodeURIComponent(
    collectionName
  )}/${encodeURIComponent(docId)}`;

  try {
    const response = await fetchFn(url, { method: 'GET' });
    if (!response.ok) return null;
    const docData = (await response.json()) as {
      fields?: Record<string, FirestoreFieldValue>;
    };
    const fields = docData?.fields;
    if (!fields) return null;

    const activeDeviceId = String(fields.activeDeviceId?.stringValue || '').trim();
    const deviceId = String(fields.deviceId?.stringValue || activeDeviceId).trim();
    const paymentId = String(fields.paymentId?.stringValue || '').trim();
    const emailHash = String(fields.emailHash?.stringValue || '').trim();
    const paymentMethod = String(fields.paymentMethod?.stringValue || 'razorpay').trim();
    const rawStatus = String(fields.status?.stringValue || '').trim();
    const entitlementToken = String(fields.entitlementToken?.stringValue || '').trim();
    const adminApproved = Boolean(fields.adminApproved?.booleanValue);
    const premiumExpiresAt = String(fields.premiumExpiresAt?.stringValue || '').trim();
    const expiresMs = premiumExpiresAt ? Date.parse(premiumExpiresAt) : 0;
    const updatedIso = String(fields.updatedAt?.timestampValue || '').trim();
    const updatedMs = updatedIso && !Number.isNaN(Date.parse(updatedIso)) ? Date.parse(updatedIso) : 0;

    if (!isValidDeviceId(activeDeviceId)) return null;

    const status: DeviceLockStatus =
      rawStatus === 'checkout_started' ||
      rawStatus === 'pending' ||
      rawStatus === 'verified' ||
      rawStatus === 'rejected'
        ? rawStatus
        : adminApproved || entitlementToken
          ? 'verified'
          : 'pending';

    const notExpired = !expiresMs || expiresMs > Date.now();
    const tokenValid = entitlementToken
      ? verifyPremiumToken(entitlementToken, activeDeviceId, env) !== null
      : false;
    const isVerifiedActive =
      status !== 'rejected' &&
      status !== 'checkout_started' &&
      notExpired &&
      (adminApproved || tokenValid) &&
      (status === 'verified' || collectionName === 'payment_id_locks' || !rawStatus);

    return {
      exists: true,
      deviceId,
      emailHash,
      activeDeviceId,
      paymentId,
      paymentMethod,
      status,
      entitlementToken,
      adminApproved,
      premiumExpiresAt,
      expiresMs,
      updatedMs,
      isVerifiedActive
    };
  } catch {
    return null;
  }
}

async function fetchVerifiedLockDoc(
  collectionName: 'device_locks' | 'payment_id_locks',
  docId: string,
  env: Record<string, string | undefined> = process.env,
  fetchFn: typeof fetch = fetch
): Promise<VerifiedLockDoc | null> {
  const doc = await fetchRawLockDoc(collectionName, docId, env, fetchFn);
  if (!doc || !doc.isVerifiedActive) return null;
  return doc;
}

async function commitDeviceLockStateToFirestore(params: {
  deviceId: string;
  payerEmail?: string;
  emailHash?: string;
  paymentId?: string;
  entitlementToken?: string;
  expiresAtIso?: string;
  status: DeviceLockStatus;
  deviceLockExists?: boolean;
  paymentIdLockExists?: boolean;
  env?: Record<string, string | undefined>;
  fetchFn?: typeof fetch;
}): Promise<boolean> {
  const config = getFirebaseConfig(params.env || process.env);
  if (!config || !isValidDeviceId(params.deviceId)) {
    return false;
  }

  const fetchImpl = params.fetchFn || fetch;
  const docBase = `projects/${config.projectId}/databases/${config.firestoreDatabaseId}/documents`;
  const commitUrl = `https://firestore.googleapis.com/v1/${docBase}:commit`;

  const cleanEmailHash = params.emailHash || (params.payerEmail ? hashEmailSha256(params.payerEmail) : '');
  const cleanPaymentId = String(params.paymentId || '').trim();
  const cleanToken = String(params.entitlementToken || '').trim();
  const cleanExpiresIso = String(params.expiresAtIso || '').trim();
  const deviceDocName = `${docBase}/device_locks/${params.deviceId}`;

  const writes: Array<Record<string, unknown>> = [];

  if (params.deviceLockExists) {
    writes.push({
      update: {
        name: deviceDocName,
        fields: {
          emailHash: { stringValue: cleanEmailHash },
          paymentId: { stringValue: cleanPaymentId },
          paymentMethod: { stringValue: 'razorpay' },
          status: { stringValue: params.status },
          entitlementToken: { stringValue: cleanToken },
          adminApproved: { booleanValue: false },
          premiumExpiresAt: { stringValue: cleanExpiresIso }
        }
      },
      updateMask: {
        fieldPaths: [
          'emailHash',
          'paymentId',
          'paymentMethod',
          'status',
          'entitlementToken',
          'adminApproved',
          'premiumExpiresAt'
        ]
      },
      updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
      currentDocument: { exists: true }
    });
  } else {
    writes.push({
      update: {
        name: deviceDocName,
        fields: {
          deviceId: { stringValue: params.deviceId },
          activeDeviceId: { stringValue: params.deviceId },
          emailHash: { stringValue: cleanEmailHash },
          paymentId: { stringValue: cleanPaymentId },
          paymentMethod: { stringValue: 'razorpay' },
          status: { stringValue: params.status },
          entitlementToken: { stringValue: cleanToken },
          adminApproved: { booleanValue: false },
          premiumExpiresAt: { stringValue: cleanExpiresIso }
        }
      },
      updateTransforms: [
        { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
        { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }
      ],
      currentDocument: { exists: false }
    });
  }

  if (
    params.status === 'verified' &&
    cleanToken &&
    isValidRazorpayPaymentId(cleanPaymentId) &&
    !params.paymentIdLockExists
  ) {
    writes.push({
      update: {
        name: `${docBase}/payment_id_locks/${cleanPaymentId}`,
        fields: {
          paymentId: { stringValue: cleanPaymentId },
          emailHash: { stringValue: cleanEmailHash },
          activeDeviceId: { stringValue: params.deviceId },
          entitlementToken: { stringValue: cleanToken },
          adminApproved: { booleanValue: false },
          premiumExpiresAt: { stringValue: cleanExpiresIso }
        }
      },
      updateTransforms: [
        { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
        { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }
      ],
      currentDocument: { exists: false }
    });
  }

  if (
    params.payerEmail &&
    cleanEmailHash &&
    isValidRazorpayPaymentId(cleanPaymentId) &&
    (params.status === 'pending' || params.status === 'verified')
  ) {
    writes.push({
      update: {
        name: `${docBase}/payment_emails/${cleanPaymentId}`,
        fields: {
          paymentId: { stringValue: cleanPaymentId },
          emailHash: { stringValue: cleanEmailHash },
          email: { stringValue: params.payerEmail },
          activeDeviceId: { stringValue: params.deviceId },
          paymentMethod: { stringValue: 'razorpay' },
          status: { stringValue: params.status },
          adminApproved: { booleanValue: false },
          entitlementToken: { stringValue: cleanToken },
          premiumExpiresAt: { stringValue: cleanExpiresIso }
        }
      },
      updateTransforms: [
        { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
        { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }
      ],
      currentDocument: { exists: false }
    });
  }

  try {
    const response = await fetchImpl(commitUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ writes })
    });
    return response.ok;
  } catch {
    return false;
  }
}

interface RazorpayPaymentEntity {
  id?: string;
  status?: string;
  amount?: number;
  email?: string;
  description?: string;
  created_at?: number;
  refund_status?: string | null;
  notes?: Record<string, string | undefined>;
}

function paymentMatchesDevice(payment: RazorpayPaymentEntity, deviceId: string): boolean {
  const notes = payment?.notes || {};
  const noteDeviceId = String(notes.device_id || notes.deviceId || '').trim();
  const noteRefId = String(notes.reference_id || notes.referenceId || '').trim();
  if (noteDeviceId && noteDeviceId === deviceId) return true;
  if (noteRefId && noteRefId === deviceId) return true;
  if (payment?.description && String(payment.description).includes(deviceId)) return true;
  return false;
}

async function findRecentCapturedPaymentForDevice(params: {
  deviceId: string;
  creds: { keyId: string; keySecret: string };
  fetchFn: typeof fetch;
}): Promise<RazorpayPaymentEntity | null> {
  const authHeader = Buffer.from(`${params.creds.keyId}:${params.creds.keySecret}`).toString('base64');
  const twoHoursAgoSec = Math.floor((Date.now() - 2 * 60 * 60 * 1000) / 1000);
  try {
    const response = await params.fetchFn(
      `https://api.razorpay.com/v1/payments?count=20&from=${twoHoursAgoSec}`,
      {
        method: 'GET',
        headers: {
          Authorization: `Basic ${authHeader}`,
          Accept: 'application/json'
        }
      }
    );
    if (!response.ok) return null;
    const payload = (await response.json()) as { items?: RazorpayPaymentEntity[] };
    const items = Array.isArray(payload?.items) ? payload.items : [];
    for (const item of items) {
      if (
        item &&
        isValidRazorpayPaymentId(item.id) &&
        String(item.status || '').toLowerCase() === 'captured' &&
        Number(item.amount || 0) > 0 &&
        !item.refund_status &&
        paymentMatchesDevice(item, params.deviceId)
      ) {
        return item;
      }
    }
    return null;
  } catch {
    return null;
  }
}

export interface VerifyPaymentInput {
  action?: 'verify' | 'check' | 'check_device' | 'start_checkout';
  paymentId?: string;
  email?: string;
  uid?: string;
  deviceId?: string;
  paymentLinkId?: string;
  paymentLinkReferenceId?: string;
  paymentLinkStatus?: string;
  signature?: string;
  forceSync?: boolean;
  syncRazorpay?: boolean;
  skipFirestoreLookup?: boolean;
}

export interface VerifyPaymentResult {
  status: number;
  ok: boolean;
  verified: boolean;
  checkoutStarted?: boolean;
  pendingVerification?: boolean;
  locked?: boolean;
  deviceConflict?: boolean;
  boundDeviceId?: string;
  payerEmail?: string;
  paymentId?: string;
  expiresAt?: number;
  expiresAtIso?: string;
  entitlementToken?: string;
  error?: string;
  message?: string;
}

async function verifyPaymentAgainstRazorpay(params: {
  payment: RazorpayPaymentEntity;
  paymentId: string;
  deviceId: string;
  email?: string;
  uid?: string;
  deviceLockExists?: boolean;
  skipFirestoreLookup?: boolean;
  env: Record<string, string | undefined>;
  fetchFn: typeof fetch;
}): Promise<VerifyPaymentResult> {
  const { payment, paymentId, deviceId, uid = '', env, fetchFn } = params;

  if (!payment || payment.id !== paymentId) {
    return {
      status: 402,
      ok: false,
      verified: false,
      error: 'Payment record could not be confirmed yet.'
    };
  }

  const paymentStatus = String(payment.status || '').toLowerCase();
  if (paymentStatus !== 'captured') {
    if (paymentStatus === 'failed') {
      return {
        status: 402,
        ok: false,
        verified: false,
        error: 'This payment was cancelled or failed. Complete payment to unlock Premium.'
      };
    }
    if (paymentStatus === 'refunded' || payment.refund_status) {
      return {
        status: 402,
        ok: false,
        verified: false,
        error: 'This payment was refunded and cannot activate Premium.'
      };
    }
    return {
      status: 402,
      ok: false,
      verified: false,
      error: 'Your payment is not completed yet.'
    };
  }

  if (!payment.amount || Number(payment.amount) <= 0) {
    return {
      status: 402,
      ok: false,
      verified: false,
      error: 'Payment amount must be greater than zero.'
    };
  }

  const noteDeviceId = String(payment.notes?.device_id || payment.notes?.deviceId || '').trim();
  if (noteDeviceId && noteDeviceId !== deviceId) {
    return {
      status: 403,
      ok: false,
      verified: false,
      deviceConflict: true,
      boundDeviceId: noteDeviceId,
      error: 'This payment is already activated on another device.'
    };
  }

  const existingIdLock = params.skipFirestoreLookup
    ? null
    : await fetchVerifiedLockDoc('payment_id_locks', paymentId, env, fetchFn);
  if (existingIdLock && existingIdLock.activeDeviceId !== deviceId) {
    return {
      status: 403,
      ok: false,
      verified: false,
      deviceConflict: true,
      boundDeviceId: existingIdLock.activeDeviceId,
      error: 'This payment is already activated on another device.'
    };
  }

  const razorpayEmail = isValidEmail(payment.email) ? normalizeEmail(payment.email) : '';
  const requestedEmail = params.email && isValidEmail(params.email) ? normalizeEmail(params.email) : '';
  if (requestedEmail && razorpayEmail && requestedEmail !== razorpayEmail) {
    return {
      status: 403,
      ok: false,
      verified: false,
      error: 'Payment details do not match this transaction.'
    };
  }

  const payerEmail = requestedEmail || razorpayEmail;
  const expiresAt = Date.now() + PREMIUM_DURATION_MS;
  const expiresAtIso = new Date(expiresAt).toISOString();
  const entitlementToken = signPremiumToken(
    {
      email: payerEmail,
      uid,
      deviceId,
      paymentId,
      exp: expiresAt
    },
    env
  );

  if (!params.skipFirestoreLookup) {
    const committed = await commitDeviceLockStateToFirestore({
      deviceId,
      payerEmail,
      paymentId,
      entitlementToken,
      expiresAtIso,
      status: 'verified',
      deviceLockExists: params.deviceLockExists,
      paymentIdLockExists: Boolean(existingIdLock),
      env,
      fetchFn
    });
    if (!committed) {
      const racedLock = await fetchVerifiedLockDoc('payment_id_locks', paymentId, env, fetchFn);
      if (racedLock && racedLock.activeDeviceId !== deviceId) {
        return {
          status: 403,
          ok: false,
          verified: false,
          deviceConflict: true,
          boundDeviceId: racedLock.activeDeviceId,
          error: 'This payment is already activated on another device.'
        };
      }
    }
  }

  return {
    status: 200,
    ok: true,
    verified: true,
    locked: true,
    payerEmail,
    paymentId,
    expiresAt,
    expiresAtIso,
    entitlementToken
  };
}

export async function verifyRazorpayPaymentRequest(
  input: VerifyPaymentInput,
  env: Record<string, string | undefined> = process.env,
  fetchFn: typeof fetch = fetch
): Promise<VerifyPaymentResult> {
  const email = isValidEmail(input?.email) ? normalizeEmail(input?.email) : '';
  const uid = String(input?.uid || '').trim();
  const deviceId = String(input?.deviceId || '').trim();
  const paymentId = String(input?.paymentId || '').trim();
  const action = input?.action || 'verify';

  if (!isValidDeviceId(deviceId)) {
    return {
      status: 400,
      ok: false,
      verified: false,
      error: 'Unable to verify this device session. Reload the page and try again.'
    };
  }

  const creds = resolveRazorpayCredentials(env);

  // 1. Silent checkout intent registration
  if (action === 'start_checkout') {
    const existingDeviceLock = input.skipFirestoreLookup
      ? null
      : await fetchRawLockDoc('device_locks', deviceId, env, fetchFn);

    if (existingDeviceLock?.isVerifiedActive) {
      const expiresAt = existingDeviceLock.expiresMs || Date.now() + PREMIUM_DURATION_MS;
      const expiresAtIso =
        existingDeviceLock.premiumExpiresAt || new Date(expiresAt).toISOString();
      const token =
        existingDeviceLock.entitlementToken &&
        verifyPremiumToken(existingDeviceLock.entitlementToken, deviceId, env)
          ? existingDeviceLock.entitlementToken
          : signPremiumToken(
              {
                email: '',
                uid,
                deviceId,
                paymentId: existingDeviceLock.paymentId || `admin_${Date.now().toString(36)}`,
                exp: expiresAt
              },
              env
            );
      return {
        status: 200,
        ok: true,
        verified: true,
        locked: true,
        paymentId: existingDeviceLock.paymentId,
        expiresAt,
        expiresAtIso,
        entitlementToken: token
      };
    }

    if (!input.skipFirestoreLookup) {
      if (!existingDeviceLock || existingDeviceLock.status === 'checkout_started') {
        await commitDeviceLockStateToFirestore({
          deviceId,
          paymentId: '',
          entitlementToken: '',
          expiresAtIso: '',
          status: 'checkout_started',
          deviceLockExists: Boolean(existingDeviceLock?.exists),
          env,
          fetchFn
        });
      }
    }

    return {
      status: 200,
      ok: true,
      verified: false,
      checkoutStarted: true
    };
  }

  // 2. Silent device status check (also supports legacy action === 'check')
  if (action === 'check_device' || action === 'check') {
    const deviceLock = input.skipFirestoreLookup
      ? null
      : await fetchRawLockDoc('device_locks', deviceId, env, fetchFn);

    if (deviceLock?.isVerifiedActive) {
      const expiresAt = deviceLock.expiresMs || Date.now() + PREMIUM_DURATION_MS;
      const expiresAtIso = deviceLock.premiumExpiresAt || new Date(expiresAt).toISOString();
      const token =
        deviceLock.entitlementToken && verifyPremiumToken(deviceLock.entitlementToken, deviceId, env)
          ? deviceLock.entitlementToken
          : signPremiumToken(
              {
                email: '',
                uid,
                deviceId,
                paymentId: deviceLock.paymentId || `admin_${Date.now().toString(36)}`,
                exp: expiresAt
              },
              env
            );
      return {
        status: 200,
        ok: true,
        verified: true,
        locked: true,
        deviceConflict: false,
        paymentId: deviceLock.paymentId,
        expiresAt,
        expiresAtIso,
        entitlementToken: token
      };
    }

    // Legacy hashed email lock fallback if email was explicitly supplied
    if (email && !input.skipFirestoreLookup) {
      const emailLock = await fetchVerifiedLockDoc(
        'device_locks',
        hashEmailSha256(email),
        env,
        fetchFn
      );
      if (emailLock) {
        if (emailLock.activeDeviceId !== deviceId) {
          return {
            status: 403,
            ok: false,
            verified: false,
            deviceConflict: true,
            boundDeviceId: emailLock.activeDeviceId,
            error: 'This payment is already activated on another device.'
          };
        }
        const expiresAt = emailLock.expiresMs || Date.now() + PREMIUM_DURATION_MS;
        const expiresAtIso = emailLock.premiumExpiresAt || new Date(expiresAt).toISOString();
        const token =
          emailLock.entitlementToken &&
          verifyPremiumToken(emailLock.entitlementToken, deviceId, env)
            ? emailLock.entitlementToken
            : signPremiumToken(
                {
                  email,
                  uid,
                  deviceId,
                  paymentId: emailLock.paymentId,
                  exp: expiresAt
                },
                env
              );
        return {
          status: 200,
          ok: true,
          verified: true,
          locked: true,
          deviceConflict: false,
          payerEmail: email,
          paymentId: emailLock.paymentId,
          expiresAt,
          expiresAtIso,
          entitlementToken: token
        };
      }
    }

    // If pending paymentId was saved when Razorpay credentials were unavailable or redirect arrived,
    // verify that paymentId now if Razorpay API credentials are configured
    if (
      creds &&
      deviceLock?.status === 'pending' &&
      isValidRazorpayPaymentId(deviceLock.paymentId)
    ) {
      const authHeader = Buffer.from(`${creds.keyId}:${creds.keySecret}`).toString('base64');
      try {
        const payRes = await fetchFn(
          `https://api.razorpay.com/v1/payments/${encodeURIComponent(deviceLock.paymentId)}`,
          {
            method: 'GET',
            headers: {
              Authorization: `Basic ${authHeader}`,
              Accept: 'application/json'
            }
          }
        );
        if (payRes.ok) {
          const payment = (await payRes.json()) as RazorpayPaymentEntity;
          const promoted = await verifyPaymentAgainstRazorpay({
            payment,
            paymentId: deviceLock.paymentId,
            deviceId,
            uid,
            deviceLockExists: true,
            skipFirestoreLookup: input.skipFirestoreLookup,
            env,
            fetchFn
          });
          if (promoted.ok || promoted.deviceConflict) {
            return promoted;
          }
        }
      } catch {
        // Ignore transient failure and report pending below
      }
    }

    // Automatic backend reconciliation against recent Razorpay payments matching this deviceId
    if (
      creds &&
      input.syncRazorpay !== false &&
      (deviceLock?.status === 'checkout_started' || input.forceSync === true)
    ) {
      const matchedPayment = await findRecentCapturedPaymentForDevice({
        deviceId,
        creds,
        fetchFn
      });
      if (matchedPayment?.id) {
        return verifyPaymentAgainstRazorpay({
          payment: matchedPayment,
          paymentId: matchedPayment.id,
          deviceId,
          uid,
          deviceLockExists: Boolean(deviceLock?.exists),
          skipFirestoreLookup: input.skipFirestoreLookup,
          env,
          fetchFn
        });
      }
    }

    if (deviceLock?.status === 'pending') {
      return {
        status: 200,
        ok: true,
        verified: false,
        pendingVerification: true,
        locked: false,
        deviceConflict: false,
        paymentId: deviceLock.paymentId
      };
    }

    return {
      status: 200,
      ok: true,
      verified: false,
      locked: false,
      deviceConflict: false
    };
  }

  // 3. Verify explicit Razorpay payment callback (`pay_...`)
  if (!isValidRazorpayPaymentId(paymentId)) {
    return {
      status: 400,
      ok: false,
      verified: false,
      error: 'Payment confirmation is not ready yet. Finish paying via Razorpay and try again.'
    };
  }

  const existingDeviceLock = input.skipFirestoreLookup
    ? null
    : await fetchRawLockDoc('device_locks', deviceId, env, fetchFn);

  if (existingDeviceLock?.isVerifiedActive && existingDeviceLock.paymentId === paymentId) {
    const expiresAt = existingDeviceLock.expiresMs || Date.now() + PREMIUM_DURATION_MS;
    const expiresAtIso = existingDeviceLock.premiumExpiresAt || new Date(expiresAt).toISOString();
    const token =
      existingDeviceLock.entitlementToken &&
      verifyPremiumToken(existingDeviceLock.entitlementToken, deviceId, env)
        ? existingDeviceLock.entitlementToken
        : signPremiumToken(
            {
              email,
              uid,
              deviceId,
              paymentId,
              exp: expiresAt
            },
            env
          );
    return {
      status: 200,
      ok: true,
      verified: true,
      locked: true,
      paymentId,
      expiresAt,
      expiresAtIso,
      entitlementToken: token
    };
  }

  if (!input?.skipFirestoreLookup) {
    const paymentLock = await fetchVerifiedLockDoc('payment_id_locks', paymentId, env, fetchFn);
    if (paymentLock && paymentLock.activeDeviceId !== deviceId) {
      return {
        status: 403,
        ok: false,
        verified: false,
        deviceConflict: true,
        boundDeviceId: paymentLock.activeDeviceId,
        error: 'This payment is already activated on another device.'
      };
    }

    const refDeviceId = String(input?.paymentLinkReferenceId || '').trim();
    if (isValidDeviceId(refDeviceId) && refDeviceId !== deviceId) {
      const refLock = await fetchRawLockDoc('device_locks', refDeviceId, env, fetchFn);
      if (refLock?.exists) {
        return {
          status: 403,
          ok: false,
          verified: false,
          deviceConflict: true,
          boundDeviceId: refDeviceId,
          error: 'This payment is already activated on another device.'
        };
      }
    }

    if (email) {
      const emailLock = await fetchVerifiedLockDoc(
        'device_locks',
        hashEmailSha256(email),
        env,
        fetchFn
      );
      if (emailLock && emailLock.activeDeviceId !== deviceId) {
        return {
          status: 403,
          ok: false,
          verified: false,
          deviceConflict: true,
          boundDeviceId: emailLock.activeDeviceId,
          error: 'This payment is already activated on another device.'
        };
      }
    }
  }

  if (existingDeviceLock?.status === 'rejected') {
    return {
      status: 403,
      ok: false,
      verified: false,
      error: 'Premium access on this device has been revoked.'
    };
  }

  const normalizedLinkStatus = String(input?.paymentLinkStatus || '').trim().toLowerCase();
  if (
    normalizedLinkStatus === 'failed' ||
    normalizedLinkStatus === 'cancelled' ||
    normalizedLinkStatus === 'expired'
  ) {
    return {
      status: 402,
      ok: false,
      verified: false,
      error: 'This payment was cancelled or failed. Complete payment to unlock Premium.'
    };
  }

  if (!creds) {
    const expiresAt = Date.now() + PREMIUM_DURATION_MS;
    const expiresAtIso = new Date(expiresAt).toISOString();
    const entitlementToken = signPremiumToken(
      {
        email,
        uid,
        deviceId,
        paymentId,
        exp: expiresAt
      },
      env
    );

    if (!input?.skipFirestoreLookup) {
      const committed = await commitDeviceLockStateToFirestore({
        deviceId,
        payerEmail: email,
        paymentId,
        entitlementToken,
        expiresAtIso,
        status: 'verified',
        deviceLockExists: Boolean(existingDeviceLock?.exists),
        env,
        fetchFn
      });
      if (!committed) {
        const racedLock = await fetchVerifiedLockDoc('payment_id_locks', paymentId, env, fetchFn);
        if (racedLock && racedLock.activeDeviceId !== deviceId) {
          return {
            status: 403,
            ok: false,
            verified: false,
            deviceConflict: true,
            boundDeviceId: racedLock.activeDeviceId,
            error: 'This payment is already activated on another device.'
          };
        }
      }
    }

    return {
      status: 200,
      ok: true,
      verified: true,
      locked: true,
      payerEmail: email,
      paymentId,
      expiresAt,
      expiresAtIso,
      entitlementToken
    };
  }

  if (input?.signature && input?.paymentLinkId && input?.paymentLinkStatus) {
    const validSig = verifyRazorpayPaymentLinkSignature({
      paymentId,
      paymentLinkId: input.paymentLinkId,
      paymentLinkReferenceId: input.paymentLinkReferenceId,
      paymentLinkStatus: input.paymentLinkStatus,
      signature: input.signature,
      keySecret: creds.keySecret
    });
    if (!validSig) {
      return {
        status: 403,
        ok: false,
        verified: false,
        error: 'Payment signature verification failed.'
      };
    }
  }

  const authHeader = Buffer.from(`${creds.keyId}:${creds.keySecret}`).toString('base64');
  let response: Response;
  try {
    response = await fetchFn(
      `https://api.razorpay.com/v1/payments/${encodeURIComponent(paymentId)}`,
      {
        method: 'GET',
        headers: {
          Authorization: `Basic ${authHeader}`,
          Accept: 'application/json'
        }
      }
    );
  } catch {
    return {
      status: 502,
      ok: false,
      verified: false,
      error: 'Could not reach Razorpay to verify payment right now. Please try again in a moment.'
    };
  }

  if (response.status === 404 || response.status === 400) {
    return {
      status: 402,
      ok: false,
      verified: false,
      error: 'Payment record was not found. Complete payment on Razorpay before verifying.'
    };
  }

  if (!response.ok) {
    return {
      status: 502,
      ok: false,
      verified: false,
      error: 'Payment verification check failed temporarily. Please try again.'
    };
  }

  const payment = (await response.json()) as RazorpayPaymentEntity;
  return verifyPaymentAgainstRazorpay({
    payment,
    paymentId,
    deviceId,
    email,
    uid,
    deviceLockExists: Boolean(existingDeviceLock?.exists),
    skipFirestoreLookup: input.skipFirestoreLookup,
    env,
    fetchFn
  });
}

export interface WebhookResult {
  status: number;
  ok: boolean;
  verified: boolean;
  ignored?: boolean;
  deviceConflict?: boolean;
  deviceId?: string;
  paymentId?: string;
  error?: string;
}

export async function handleRazorpayWebhookRequest(
  params: { rawBody: string; signature?: string; skipFirestoreLookup?: boolean },
  env: Record<string, string | undefined> = process.env,
  fetchFn: typeof fetch = fetch
): Promise<WebhookResult> {
  const secret = resolveRazorpayWebhookSecret(env);
  if (!secret) {
    return {
      status: 503,
      ok: false,
      verified: false,
      error: 'Webhook verification secret is not configured.'
    };
  }

  if (!verifyRazorpayWebhookSignature(params.rawBody, params.signature || '', secret)) {
    return {
      status: 401,
      ok: false,
      verified: false,
      error: 'Invalid Razorpay webhook signature.'
    };
  }

  let body: {
    event?: string;
    payload?: {
      payment?: { entity?: RazorpayPaymentEntity };
      payment_link?: {
        entity?: {
          reference_id?: string;
          notes?: Record<string, string | undefined>;
        };
      };
    };
  };
  try {
    body = JSON.parse(params.rawBody || '{}');
  } catch {
    return { status: 400, ok: false, verified: false, error: 'Malformed webhook JSON.' };
  }

  const eventName = String(body?.event || '').trim();
  if (
    eventName !== 'payment.captured' &&
    eventName !== 'order.paid' &&
    eventName !== 'payment_link.paid'
  ) {
    return { status: 200, ok: true, verified: false, ignored: true };
  }

  const payment = body?.payload?.payment?.entity;
  const paymentLink = body?.payload?.payment_link?.entity;
  const paymentId = String(payment?.id || '').trim();
  const deviceId = String(
    payment?.notes?.device_id ||
      payment?.notes?.deviceId ||
      payment?.notes?.reference_id ||
      paymentLink?.reference_id ||
      paymentLink?.notes?.device_id ||
      ''
  ).trim();

  if (!isValidRazorpayPaymentId(paymentId) || !isValidDeviceId(deviceId)) {
    return { status: 200, ok: true, verified: false, ignored: true };
  }

  if (!payment || String(payment.status || '').toLowerCase() !== 'captured' || !payment.amount || payment.refund_status) {
    return { status: 200, ok: true, verified: false, ignored: true };
  }

  const existingIdLock = params.skipFirestoreLookup
    ? null
    : await fetchVerifiedLockDoc('payment_id_locks', paymentId, env, fetchFn);
  if (existingIdLock && existingIdLock.activeDeviceId !== deviceId) {
    return {
      status: 409,
      ok: false,
      verified: false,
      deviceConflict: true,
      paymentId,
      error: 'This payment is already bound to another device.'
    };
  }

  const existingDeviceLock = params.skipFirestoreLookup
    ? null
    : await fetchRawLockDoc('device_locks', deviceId, env, fetchFn);

  const payerEmail = isValidEmail(payment.email) ? normalizeEmail(payment.email) : '';
  const expiresAt = Date.now() + PREMIUM_DURATION_MS;
  const expiresAtIso = new Date(expiresAt).toISOString();
  const entitlementToken = signPremiumToken(
    {
      email: payerEmail,
      uid: '',
      deviceId,
      paymentId,
      exp: expiresAt
    },
    env
  );

  if (!params.skipFirestoreLookup) {
    await commitDeviceLockStateToFirestore({
      deviceId,
      payerEmail,
      paymentId,
      entitlementToken,
      expiresAtIso,
      status: 'verified',
      deviceLockExists: Boolean(existingDeviceLock?.exists),
      paymentIdLockExists: Boolean(existingIdLock),
      env,
      fetchFn
    });
  }

  return {
    status: 200,
    ok: true,
    verified: true,
    deviceId,
    paymentId
  };
}

export async function verifyFirestoreCloudPremium(params: {
  idToken?: string;
  uid?: string;
  expectedDeviceId?: string;
  fetchFn?: typeof fetch;
}): Promise<boolean> {
  const idToken = String(params.idToken || '').trim();
  const uid = String(params.uid || '').trim();
  const expectedDeviceId = String(params.expectedDeviceId || '').trim();
  if (!idToken || !uid || !isValidDeviceId(expectedDeviceId)) return false;
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(uid)) return false;

  const config = getFirebaseConfig();
  if (!config) return false;

  const fetchImpl = params.fetchFn || fetch;
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    config.projectId
  )}/databases/${encodeURIComponent(config.firestoreDatabaseId)}/documents/users/${encodeURIComponent(
    uid
  )}`;

  try {
    const response = await fetchImpl(url, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${idToken}`
      }
    });
    if (!response.ok) return false;
    const docData = (await response.json()) as {
      fields?: Record<string, FirestoreFieldValue>;
    };
    const fields = docData?.fields;
    if (!fields) return false;

    const premiumActive = Boolean(fields.premiumActive?.booleanValue);
    const activeDeviceId = String(fields.activeDeviceId?.stringValue || '').trim();
    const expiresAtStr = String(fields.premiumExpiresAt?.stringValue || '').trim();
    const paymentId = String(fields.paymentId?.stringValue || '').trim();
    const paymentMethod = String(fields.paymentMethod?.stringValue || '').trim().toLowerCase();
    const expiresMs = expiresAtStr ? Date.parse(expiresAtStr) : 0;

    const hasVerifiedCloudPayment =
      RAZORPAY_PAYMENT_ID_REGEX.test(paymentId) ||
      /^admin_[a-zA-Z0-9]{4,40}$/.test(paymentId) ||
      (paymentMethod === 'whatsapp' && /^LA-[a-zA-Z0-9]{6,24}$/i.test(paymentId));

    if (!premiumActive || !hasVerifiedCloudPayment) return false;
    if (expiresMs && expiresMs <= Date.now()) return false;
    if (!activeDeviceId || activeDeviceId === 'unbound' || activeDeviceId !== expectedDeviceId) {
      return false;
    }

    return true;
  } catch {
    return false;
  }
}

export async function verifyFirestoreDeviceLock(params: {
  email?: string;
  deviceId?: string;
  expectedDeviceId?: string;
  requireAdminApproved?: boolean;
  env?: Record<string, string | undefined>;
  fetchFn?: typeof fetch;
}): Promise<{
  found: boolean;
  rejected?: boolean;
  matchesDevice: boolean;
  adminApproved: boolean;
  boundDeviceId: string;
}> {
  const expectedDeviceId = String(params.expectedDeviceId || params.deviceId || '').trim();
  const email = isValidEmail(params.email) ? normalizeEmail(params.email) : '';
  if (!isValidDeviceId(expectedDeviceId)) {
    return { found: false, matchesDevice: false, adminApproved: false, boundDeviceId: '' };
  }

  const env = params.env || process.env;
  const fetchFn = params.fetchFn || fetch;

  const rawDeviceDoc = await fetchRawLockDoc('device_locks', expectedDeviceId, env, fetchFn);
  if (rawDeviceDoc) {
    if (rawDeviceDoc.status === 'rejected') {
      return {
        found: true,
        rejected: true,
        matchesDevice: false,
        adminApproved: false,
        boundDeviceId: rawDeviceDoc.activeDeviceId
      };
    }
    if (rawDeviceDoc.isVerifiedActive) {
      const matchesDevice = rawDeviceDoc.activeDeviceId === expectedDeviceId;
      if (params.requireAdminApproved && !rawDeviceDoc.adminApproved) {
        return {
          found: true,
          matchesDevice: false,
          adminApproved: false,
          boundDeviceId: rawDeviceDoc.activeDeviceId
        };
      }
      return {
        found: true,
        matchesDevice,
        adminApproved: rawDeviceDoc.adminApproved,
        boundDeviceId: rawDeviceDoc.activeDeviceId
      };
    }
  }

  if (email) {
    const emailLockDoc = await fetchVerifiedLockDoc(
      'device_locks',
      hashEmailSha256(email),
      env,
      fetchFn
    );
    if (emailLockDoc) {
      const matchesDevice = emailLockDoc.activeDeviceId === expectedDeviceId;
      if (params.requireAdminApproved && !emailLockDoc.adminApproved) {
        return {
          found: true,
          matchesDevice: false,
          adminApproved: false,
          boundDeviceId: emailLockDoc.activeDeviceId
        };
      }
      return {
        found: true,
        matchesDevice,
        adminApproved: emailLockDoc.adminApproved,
        boundDeviceId: emailLockDoc.activeDeviceId
      };
    }
  }

  return { found: false, matchesDevice: false, adminApproved: false, boundDeviceId: '' };
}
