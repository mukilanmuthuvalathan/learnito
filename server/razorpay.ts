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

interface FirestoreFieldValue {
  booleanValue?: boolean;
  stringValue?: string;
}

export interface VerifiedLockDoc {
  emailHash: string;
  activeDeviceId: string;
  paymentId: string;
  paymentMethod: string;
  entitlementToken: string;
  adminApproved: boolean;
  premiumExpiresAt: string;
  expiresMs: number;
}

async function fetchLockDoc(
  collectionName: 'device_locks' | 'payment_id_locks',
  docId: string,
  env: Record<string, string | undefined> = process.env,
  fetchFn: typeof fetch = fetch
): Promise<VerifiedLockDoc | null> {
  if (!docId) return null;
  const config = getFirebaseConfig();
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
    const paymentId = String(fields.paymentId?.stringValue || '').trim();
    const emailHash = String(fields.emailHash?.stringValue || '').trim();
    const paymentMethod = String(fields.paymentMethod?.stringValue || 'razorpay').trim();
    const entitlementToken = String(fields.entitlementToken?.stringValue || '').trim();
    const adminApproved = Boolean(fields.adminApproved?.booleanValue);
    const premiumExpiresAt = String(fields.premiumExpiresAt?.stringValue || '').trim();
    const expiresMs = premiumExpiresAt ? Date.parse(premiumExpiresAt) : 0;

    if (!isValidDeviceId(activeDeviceId)) return null;
    if (expiresMs && expiresMs <= Date.now()) return null;

    // Crucial integrity gate: only trust locks backed by verified Admin approval OR valid server HMAC signature
    const tokenValid = entitlementToken
      ? verifyPremiumToken(entitlementToken, activeDeviceId, env) !== null
      : false;
    if (!adminApproved && !tokenValid) {
      return null;
    }

    return {
      emailHash,
      activeDeviceId,
      paymentId,
      paymentMethod,
      entitlementToken,
      adminApproved,
      premiumExpiresAt,
      expiresMs
    };
  } catch {
    return null;
  }
}

async function commitVerifiedLocksToFirestore(params: {
  payerEmail: string;
  emailHash: string;
  paymentId: string;
  deviceId: string;
  entitlementToken: string;
  expiresAtIso: string;
  status: 'pending' | 'verified';
  fetchFn?: typeof fetch;
}): Promise<boolean> {
  const config = getFirebaseConfig();
  if (!config || !params.emailHash || !isValidRazorpayPaymentId(params.paymentId)) {
    return false;
  }

  const fetchImpl = params.fetchFn || fetch;
  const docBase = `projects/${config.projectId}/databases/${config.firestoreDatabaseId}/documents`;
  const commitUrl = `https://firestore.googleapis.com/v1/${docBase}:commit`;

  const writes: Array<Record<string, unknown>> = [];

  if (params.payerEmail) {
    writes.push({
      update: {
        name: `${docBase}/payment_emails/${params.paymentId}`,
        fields: {
          paymentId: { stringValue: params.paymentId },
          emailHash: { stringValue: params.emailHash },
          email: { stringValue: params.payerEmail },
          activeDeviceId: { stringValue: params.deviceId },
          paymentMethod: { stringValue: 'razorpay' },
          status: { stringValue: params.status },
          adminApproved: { booleanValue: false },
          entitlementToken: { stringValue: params.entitlementToken || '' },
          premiumExpiresAt: { stringValue: params.expiresAtIso || '' }
        }
      },
      updateTransforms: [
        { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
        { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }
      ],
      currentDocument: { exists: false }
    });
  }

  if (params.status === 'verified' && params.entitlementToken) {
    writes.push({
      update: {
        name: `${docBase}/device_locks/${params.emailHash}`,
        fields: {
          emailHash: { stringValue: params.emailHash },
          activeDeviceId: { stringValue: params.deviceId },
          paymentId: { stringValue: params.paymentId },
          paymentMethod: { stringValue: 'razorpay' },
          entitlementToken: { stringValue: params.entitlementToken },
          adminApproved: { booleanValue: false },
          premiumExpiresAt: { stringValue: params.expiresAtIso }
        }
      },
      updateTransforms: [
        { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
        { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }
      ],
      currentDocument: { exists: false }
    });

    writes.push({
      update: {
        name: `${docBase}/payment_id_locks/${params.paymentId}`,
        fields: {
          paymentId: { stringValue: params.paymentId },
          emailHash: { stringValue: params.emailHash },
          activeDeviceId: { stringValue: params.deviceId },
          entitlementToken: { stringValue: params.entitlementToken },
          adminApproved: { booleanValue: false },
          premiumExpiresAt: { stringValue: params.expiresAtIso }
        }
      },
      updateTransforms: [
        { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
        { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }
      ],
      currentDocument: { exists: false }
    });
  }

  if (writes.length === 0) return false;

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

export interface VerifyPaymentInput {
  action?: 'verify' | 'check';
  paymentId?: string;
  email?: string;
  uid?: string;
  deviceId?: string;
  paymentLinkId?: string;
  paymentLinkReferenceId?: string;
  paymentLinkStatus?: string;
  signature?: string;
  skipFirestoreLookup?: boolean;
}

export interface VerifyPaymentResult {
  status: number;
  ok: boolean;
  verified: boolean;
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

export async function verifyRazorpayPaymentRequest(
  input: VerifyPaymentInput,
  env: Record<string, string | undefined> = process.env,
  fetchFn: typeof fetch = fetch
): Promise<VerifyPaymentResult> {
  const email = isValidEmail(input?.email) ? normalizeEmail(input?.email) : '';
  const uid = String(input?.uid || '').trim();
  const deviceId = String(input?.deviceId || '').trim();
  const paymentId = String(input?.paymentId || '').trim();

  if (!isValidDeviceId(deviceId)) {
    return {
      status: 400,
      ok: false,
      verified: false,
      error: 'Invalid device identifier. Reload the page and try again.'
    };
  }

  if (input?.action === 'check') {
    if (!email) {
      return {
        status: 400,
        ok: false,
        verified: false,
        error: 'Enter the email address used for payment to check status.'
      };
    }
    const emailHash = hashEmailSha256(email);
    const emailLock = input.skipFirestoreLookup
      ? null
      : await fetchLockDoc('device_locks', emailHash, env, fetchFn);

    if (!emailLock) {
      return {
        status: 200,
        ok: true,
        verified: false,
        locked: false,
        deviceConflict: false,
        payerEmail: email
      };
    }

    if (emailLock.activeDeviceId !== deviceId) {
      return {
        status: 403,
        ok: false,
        verified: false,
        deviceConflict: true,
        boundDeviceId: emailLock.activeDeviceId,
        payerEmail: email,
        error: `Premium for ${email} is already locked to another device (${emailLock.activeDeviceId}). Other devices cannot use it even with the same email.`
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

  if (!isValidRazorpayPaymentId(paymentId)) {
    return {
      status: 400,
      ok: false,
      verified: false,
      error:
        'Please enter a valid Razorpay Payment ID (starts with pay_, found in your Razorpay payment receipt).'
    };
  }

  if (!input?.skipFirestoreLookup) {
    const paymentLock = await fetchLockDoc('payment_id_locks', paymentId, env, fetchFn);
    if (paymentLock && paymentLock.activeDeviceId !== deviceId) {
      return {
        status: 403,
        ok: false,
        verified: false,
        deviceConflict: true,
        boundDeviceId: paymentLock.activeDeviceId,
        payerEmail: email,
        error: `This Razorpay Payment ID is already locked to another device (${paymentLock.activeDeviceId}). Other devices cannot use it.`
      };
    }

    if (email) {
      const emailLock = await fetchLockDoc('device_locks', hashEmailSha256(email), env, fetchFn);
      if (emailLock && emailLock.activeDeviceId !== deviceId) {
        return {
          status: 403,
          ok: false,
          verified: false,
          deviceConflict: true,
          boundDeviceId: emailLock.activeDeviceId,
          payerEmail: email,
          error: `Premium for ${email} is already locked to another device (${emailLock.activeDeviceId}). Other devices cannot use it even with the same email.`
        };
      }
    }
  }

  const creds = resolveRazorpayCredentials(env);
  if (!creds) {
    if (email && !input?.skipFirestoreLookup) {
      await commitVerifiedLocksToFirestore({
        payerEmail: email,
        emailHash: hashEmailSha256(email),
        paymentId,
        deviceId,
        entitlementToken: '',
        expiresAtIso: '',
        status: 'pending',
        fetchFn
      });
    }

    return {
      status: 202,
      ok: false,
      verified: false,
      pendingVerification: true,
      payerEmail: email,
      paymentId,
      message:
        `Payment ID ${paymentId} was submitted for verification. Premium will activate on this single device once your payment is confirmed.`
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
        error: 'Razorpay payment signature verification failed.'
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
      error: 'This Razorpay Payment ID was not found. Complete payment on Razorpay before verifying.'
    };
  }

  if (!response.ok) {
    return {
      status: 502,
      ok: false,
      verified: false,
      error: 'Razorpay payment check failed temporarily. Please try again.'
    };
  }

  const payment = (await response.json()) as {
    id?: string;
    status?: string;
    amount?: number;
    email?: string;
    refund_status?: string | null;
  };

  if (!payment || payment.id !== paymentId) {
    return {
      status: 402,
      ok: false,
      verified: false,
      error: 'Payment record mismatch in Razorpay.'
    };
  }

  const paymentStatus = String(payment.status || '').toLowerCase();
  if (paymentStatus !== 'captured') {
    if (paymentStatus === 'failed') {
      return {
        status: 402,
        ok: false,
        verified: false,
        error: 'This Razorpay payment failed or was cancelled. Please finish payment to unlock Premium.'
      };
    }
    if (paymentStatus === 'refunded' || payment.refund_status) {
      return {
        status: 402,
        ok: false,
        verified: false,
        error: 'This Razorpay payment was refunded and cannot activate Premium.'
      };
    }
    return {
      status: 402,
      ok: false,
      verified: false,
      error: 'Your Razorpay payment is not completed yet. Finish paying first, then verify.'
    };
  }

  if (!payment.amount || Number(payment.amount) <= 0) {
    return {
      status: 402,
      ok: false,
      verified: false,
      error: 'Payment amount must be greater than zero to unlock Premium.'
    };
  }

  const razorpayEmail = isValidEmail(payment.email) ? normalizeEmail(payment.email) : '';
  if (email && razorpayEmail && email !== razorpayEmail) {
    return {
      status: 403,
      ok: false,
      verified: false,
      error: 'This Payment ID belongs to a different payment email address.'
    };
  }

  const payerEmail = email || razorpayEmail;
  const emailHash = payerEmail ? hashEmailSha256(payerEmail) : '';

  if (emailHash && !input?.skipFirestoreLookup) {
    const emailLock = await fetchLockDoc('device_locks', emailHash, env, fetchFn);
    if (emailLock && emailLock.activeDeviceId !== deviceId) {
      return {
        status: 403,
        ok: false,
        verified: false,
        deviceConflict: true,
        boundDeviceId: emailLock.activeDeviceId,
        payerEmail,
        error: `Premium for ${payerEmail} is already locked to another device (${emailLock.activeDeviceId}). Other devices cannot use it even with the same email.`
      };
    }
  }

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

  if (!input?.skipFirestoreLookup && emailHash) {
    await commitVerifiedLocksToFirestore({
      payerEmail,
      emailHash,
      paymentId,
      deviceId,
      entitlementToken,
      expiresAtIso,
      status: 'verified',
      fetchFn
    });
  }

  return {
    status: 200,
    ok: true,
    verified: true,
    payerEmail,
    paymentId,
    expiresAt,
    expiresAtIso,
    entitlementToken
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
  expectedDeviceId?: string;
  requireAdminApproved?: boolean;
  env?: Record<string, string | undefined>;
  fetchFn?: typeof fetch;
}): Promise<{
  found: boolean;
  matchesDevice: boolean;
  adminApproved: boolean;
  boundDeviceId: string;
}> {
  const email = isValidEmail(params.email) ? normalizeEmail(params.email) : '';
  const expectedDeviceId = String(params.expectedDeviceId || '').trim();
  if (!email || !isValidDeviceId(expectedDeviceId)) {
    return { found: false, matchesDevice: false, adminApproved: false, boundDeviceId: '' };
  }

  const lockDoc = await fetchLockDoc(
    'device_locks',
    hashEmailSha256(email),
    params.env || process.env,
    params.fetchFn || fetch
  );
  if (!lockDoc) {
    return { found: false, matchesDevice: false, adminApproved: false, boundDeviceId: '' };
  }

  const matchesDevice = lockDoc.activeDeviceId === expectedDeviceId;
  if (params.requireAdminApproved && !lockDoc.adminApproved) {
    return {
      found: true,
      matchesDevice: false,
      adminApproved: false,
      boundDeviceId: lockDoc.activeDeviceId
    };
  }

  return {
    found: true,
    matchesDevice,
    adminApproved: lockDoc.adminApproved,
    boundDeviceId: lockDoc.activeDeviceId
  };
}
