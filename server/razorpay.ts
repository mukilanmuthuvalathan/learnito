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

function getFirebaseConfig(): FirebaseAppletConfig | null {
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
  return null;
}

export function normalizeEmail(email: unknown): string {
  return String(email || '').trim().toLowerCase();
}

export function isValidEmail(email: unknown): boolean {
  const normalized = normalizeEmail(email);
  return Boolean(normalized && normalized.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized));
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
  return (
    String(
      env.PREMIUM_TOKEN_SECRET ||
        env.RAZORPAY_KEY_SECRET ||
        env.LEARNITO_CHAT_GEMINI_API_KEY ||
        env.GEMINI_API_KEY ||
        'learnito-local-signing-fallback'
    ).trim()
  );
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

export interface VerifyPaymentInput {
  paymentId?: string;
  email?: string;
  uid?: string;
  deviceId?: string;
  paymentLinkId?: string;
  paymentLinkReferenceId?: string;
  paymentLinkStatus?: string;
  signature?: string;
}

export interface VerifyPaymentResult {
  status: number;
  ok: boolean;
  verified: boolean;
  pendingVerification?: boolean;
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
  const email = normalizeEmail(input?.email);
  const uid = String(input?.uid || '').trim();
  const deviceId = String(input?.deviceId || '').trim();
  const paymentId = String(input?.paymentId || '').trim();

  if (!isValidEmail(email)) {
    return {
      status: 401,
      ok: false,
      verified: false,
      error: 'Please sign in with your email account before verifying Razorpay payment.'
    };
  }

  if (!isValidDeviceId(deviceId)) {
    return {
      status: 400,
      ok: false,
      verified: false,
      error: 'Invalid device identifier. Reload the page and try again.'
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

  const creds = resolveRazorpayCredentials(env);
  if (!creds) {
    return {
      status: 202,
      ok: false,
      verified: false,
      pendingVerification: true,
      paymentId,
      message:
        `Payment ID ${paymentId} was submitted for verification. Premium will activate once your payment is confirmed.`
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

  const razorpayEmail = normalizeEmail(payment.email);
  if (razorpayEmail && razorpayEmail !== email) {
    return {
      status: 403,
      ok: false,
      verified: false,
      error: `This Razorpay payment belongs to ${razorpayEmail}. Please sign in with that email to activate Premium.`
    };
  }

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

  return {
    status: 200,
    ok: true,
    verified: true,
    paymentId,
    expiresAt,
    expiresAtIso,
    entitlementToken
  };
}

interface FirestoreFieldValue {
  booleanValue?: boolean;
  stringValue?: string;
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
