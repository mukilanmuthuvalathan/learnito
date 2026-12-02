import { initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getFirestore,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

export const FIREBASE_PROJECT_ID = firebaseConfig.projectId;
export const ADMIN_EMAIL = 'mukilanmuthuvalathan01@gmail.com';

export function isAdminEmail(email?: string | null): boolean {
  return String(email || '').trim().toLowerCase() === ADMIN_EMAIL;
}

export function isHostnameAuthorizedInList(
  hostname: string | null | undefined,
  authorizedDomains: readonly string[] | null | undefined
): boolean {
  const normalizedHost = String(hostname || '')
    .trim()
    .toLowerCase()
    .replace(/:\d+$/, '');
  if (!normalizedHost || !Array.isArray(authorizedDomains) || authorizedDomains.length === 0) {
    return false;
  }

  return authorizedDomains.some((rawDomain) => {
    const domain = String(rawDomain || '')
      .trim()
      .toLowerCase()
      .replace(/:\d+$/, '');
    if (!domain) return false;
    return normalizedHost === domain || normalizedHost.endsWith(`.${domain}`);
  });
}

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write'
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email
        })) || []
    },
    operationType,
    path
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export type PaymentMethodType = 'none' | 'razorpay' | 'whatsapp';

export interface SanitizedUserProfileInput {
  uid: string;
  email: string;
  displayName: string;
  photoURL: string;
  provider: 'google.com' | 'password';
  premiumActive: boolean;
  premiumExpiresAt: string;
  activeDeviceId: string;
  paymentMethod: PaymentMethodType;
  paymentId: string;
  pendingPaymentId?: string;
  pendingDeviceId?: string;
  pendingPaymentAt?: string;
}

export function sanitizeDeviceIdForRules(rawDeviceId?: string | null): string {
  return String(rawDeviceId || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '-')
    .slice(0, 128);
}

export function sanitizePendingPaymentIdForRules(rawPaymentId?: string | null): string {
  const clean = String(rawPaymentId || '').trim().slice(0, 128);
  return /^pay_[a-zA-Z0-9]{8,64}$/.test(clean) ? clean : '';
}

export function isVerifiedCloudPaymentId(
  rawPaymentId?: string | null,
  rawMethod?: string | null
): boolean {
  const cleanId = String(rawPaymentId || '').trim();
  const method = String(rawMethod || '').trim().toLowerCase();
  if (!cleanId) return false;
  if (/^pay_[A-Za-z0-9]{10,40}$/.test(cleanId)) return true;
  if (/^admin_[a-zA-Z0-9]{4,40}$/.test(cleanId)) return true;
  if (method === 'whatsapp' && /^LA-[a-zA-Z0-9]{6,24}$/i.test(cleanId)) return true;
  return false;
}

export function sanitizeUserProfilePayload(raw: {
  uid?: string | null;
  email?: string | null;
  displayName?: string | null;
  photoURL?: string | null;
  providerId?: string | null;
  premiumActive?: boolean | null;
  premiumExpiresAt?: string | null;
  activeDeviceId?: string | null;
  paymentMethod?: string | null;
  paymentId?: string | null;
  pendingPaymentId?: string | null;
  pendingDeviceId?: string | null;
  pendingPaymentAt?: string | null;
}): SanitizedUserProfileInput {
  const uid = String(raw.uid || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '-')
    .slice(0, 128);
  const email = String(raw.email || '').trim().toLowerCase().slice(0, 254);
  const fallbackName = email.includes('@') ? email.split('@')[0] : 'Student';
  const rawName = String(raw.displayName || '').trim() || fallbackName;
  const displayName = rawName.slice(0, 100);
  const photoURL = String(raw.photoURL || '').trim().slice(0, 500);
  const provider: 'google.com' | 'password' =
    raw.providerId === 'google.com' ? 'google.com' : 'password';

  const activeDeviceId = sanitizeDeviceIdForRules(raw.activeDeviceId);
  const premiumActive = Boolean(raw.premiumActive && activeDeviceId.length >= 1);
  const premiumExpiresAt = premiumActive
    ? String(raw.premiumExpiresAt || '').trim().slice(0, 64)
    : '';
  const rawMethod = String(raw.paymentMethod || 'none').trim().toLowerCase();
  const paymentMethod: PaymentMethodType =
    rawMethod === 'razorpay' || rawMethod === 'whatsapp' ? rawMethod : 'none';
  const paymentId = String(raw.paymentId || '').trim().slice(0, 128);

  const result: SanitizedUserProfileInput = {
    uid,
    email,
    displayName,
    photoURL,
    provider,
    premiumActive,
    premiumExpiresAt,
    activeDeviceId: premiumActive ? activeDeviceId : '',
    paymentMethod: premiumActive ? paymentMethod : 'none',
    paymentId: premiumActive ? paymentId : ''
  };

  if (raw.pendingPaymentId !== undefined) {
    result.pendingPaymentId = sanitizePendingPaymentIdForRules(raw.pendingPaymentId);
  }
  if (raw.pendingDeviceId !== undefined) {
    const cleanPendingDevice = sanitizeDeviceIdForRules(raw.pendingDeviceId);
    result.pendingDeviceId = cleanPendingDevice === 'unbound' ? '' : cleanPendingDevice;
  }
  if (raw.pendingPaymentAt !== undefined) {
    result.pendingPaymentAt = String(raw.pendingPaymentAt || '').trim().slice(0, 64);
  }

  return result;
}

export function validateSignUpFields(input: {
  name?: string;
  email?: string;
  password?: string;
}): { ok: boolean; error?: string } {
  const name = String(input.name || '').trim();
  const email = String(input.email || '').trim();
  const password = String(input.password || '');

  if (!name || name.length < 2) {
    return { ok: false, error: 'Please enter your full name (at least 2 characters).' };
  }
  if (name.length > 100) {
    return { ok: false, error: 'Full name must be 100 characters or fewer.' };
  }
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
    return { ok: false, error: 'Please enter a valid email address.' };
  }
  if (!password || password.length < 6) {
    return { ok: false, error: 'Password must be at least 6 characters long.' };
  }
  return { ok: true };
}

export function validateSignInFields(input: {
  email?: string;
  password?: string;
}): { ok: boolean; error?: string } {
  const email = String(input.email || '').trim();
  const password = String(input.password || '');

  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { ok: false, error: 'Please enter a valid email address.' };
  }
  if (!password) {
    return { ok: false, error: 'Please enter your password.' };
  }
  return { ok: true };
}

export async function syncAuthenticatedUserProfile(user: {
  uid: string;
  email: string | null;
  displayName: string | null;
  photoURL: string | null;
  providerData?: { providerId?: string | null }[];
  customDisplayName?: string;
  providerOverride?: 'google.com' | 'password';
  currentDeviceId?: string;
}) {
  if (!user?.uid || !user?.email) return null;

  const primaryProvider: 'google.com' | 'password' = user.providerOverride || 'password';

  const sanitized = sanitizeUserProfilePayload({
    uid: user.uid,
    email: user.email,
    displayName: user.customDisplayName || user.displayName,
    photoURL: user.photoURL,
    providerId: primaryProvider
  });

  const userPath = `users/${sanitized.uid}`;
  const userRef = doc(db, 'users', sanitized.uid);

  let existingSnap;
  try {
    existingSnap = await getDoc(userRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, userPath);
  }

  if (!existingSnap.exists()) {
    try {
      await setDoc(userRef, {
        ...sanitized,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
      return sanitized;
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, userPath);
    }
  } else {
    const existingData = existingSnap.data();
    const rawExistingDevice = sanitizeDeviceIdForRules(existingData.activeDeviceId);
    const canClaimUnbound =
      Boolean(existingData.premiumActive) &&
      rawExistingDevice === 'unbound' &&
      Boolean(sanitizeDeviceIdForRules(user.currentDeviceId)) &&
      sanitizeDeviceIdForRules(user.currentDeviceId) !== 'unbound';

    const nextDeviceId = canClaimUnbound
      ? sanitizeDeviceIdForRules(user.currentDeviceId)
      : String(existingData.activeDeviceId || '');

    const updateFields: Record<string, unknown> = {
      displayName: sanitized.displayName || existingData.displayName,
      photoURL: sanitized.photoURL,
      provider: sanitized.provider,
      updatedAt: serverTimestamp()
    };

    if (canClaimUnbound) {
      updateFields.activeDeviceId = nextDeviceId;
    }

    try {
      await updateDoc(userRef, updateFields);
      return {
        ...existingData,
        displayName: String(updateFields.displayName),
        photoURL: String(updateFields.photoURL),
        provider: sanitized.provider,
        activeDeviceId: nextDeviceId
      };
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, userPath);
    }
  }
}

export async function claimUnboundPremiumDeviceInFirestore(params: {
  uid: string;
  deviceId: string;
}): Promise<{ ok: boolean; error?: string }> {
  if (!auth.currentUser || auth.currentUser.uid !== params.uid) {
    return { ok: false, error: 'Authentication required.' };
  }

  const sanitizedDeviceId = sanitizeDeviceIdForRules(params.deviceId);
  if (!sanitizedDeviceId || sanitizedDeviceId === 'unbound') {
    return { ok: false, error: 'Invalid device identifier.' };
  }

  const userPath = `users/${params.uid}`;
  const userRef = doc(db, 'users', params.uid);

  let existingSnap;
  try {
    existingSnap = await getDoc(userRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, userPath);
  }

  if (!existingSnap.exists()) {
    return { ok: false, error: 'User profile not found.' };
  }

  const existingData = existingSnap.data();
  if (
    !existingData.premiumActive ||
    existingData.activeDeviceId !== 'unbound' ||
    !isVerifiedCloudPaymentId(existingData.paymentId, existingData.paymentMethod)
  ) {
    return { ok: false, error: 'No verified unbound Premium license to claim.' };
  }

  try {
    await updateDoc(userRef, {
      activeDeviceId: sanitizedDeviceId,
      updatedAt: serverTimestamp()
    });
    return { ok: true };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, userPath);
  }
}

export async function submitPendingPaymentInFirestore(params: {
  uid: string;
  paymentId: string;
  deviceId: string;
}): Promise<{ ok: boolean; error?: string }> {
  if (!auth.currentUser || auth.currentUser.uid !== params.uid) {
    return { ok: false, error: 'Authentication required.' };
  }

  const cleanPaymentId = sanitizePendingPaymentIdForRules(params.paymentId);
  const cleanDeviceId = sanitizeDeviceIdForRules(params.deviceId);
  if (!cleanPaymentId || !cleanDeviceId || cleanDeviceId === 'unbound') {
    return { ok: false, error: 'Invalid payment ID or device identifier.' };
  }

  const userPath = `users/${params.uid}`;
  const userRef = doc(db, 'users', params.uid);

  try {
    await updateDoc(userRef, {
      pendingPaymentId: cleanPaymentId,
      pendingDeviceId: cleanDeviceId,
      pendingPaymentAt: new Date().toISOString(),
      updatedAt: serverTimestamp()
    });
    return { ok: true };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, userPath);
  }
}

export async function getFirebaseIdToken(): Promise<string> {
  if (!auth.currentUser) return '';
  try {
    return await auth.currentUser.getIdToken();
  } catch {
    return '';
  }
}

export function subscribeToUserProfile(
  uid: string,
  onProfile: (profile: Record<string, unknown> | null) => void
) {
  if (!uid || !auth.currentUser || auth.currentUser.uid !== uid) {
    return () => {};
  }
  const userPath = `users/${uid}`;
  const userRef = doc(db, 'users', uid);

  return onSnapshot(
    userRef,
    (snapshot) => {
      if (snapshot.exists()) {
        onProfile(snapshot.data() as Record<string, unknown>);
      } else {
        onProfile(null);
      }
    },
    (error) => {
      handleFirestoreError(error, OperationType.GET, userPath);
    }
  );
}

export interface AdminUserRecord {
  uid: string;
  email: string;
  displayName: string;
  photoURL: string;
  provider: 'google.com' | 'password';
  premiumActive: boolean;
  premiumExpiresAt: string;
  activeDeviceId: string;
  paymentMethod: PaymentMethodType;
  paymentId: string;
  pendingPaymentId: string;
  pendingDeviceId: string;
  pendingPaymentAt: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export function subscribeToAllUsersForAdmin(
  onUsers: (users: AdminUserRecord[]) => void,
  onError?: (err: Error) => void
) {
  if (!auth.currentUser || !auth.currentUser.emailVerified || !isAdminEmail(auth.currentUser.email)) {
    onUsers([]);
    return () => {};
  }

  const usersQuery = query(collection(db, 'users'), limit(200));

  return onSnapshot(
    usersQuery,
    (snapshot) => {
      const toMillis = (val: unknown): number => {
        if (!val) return 0;
        if (typeof val === 'object' && typeof (val as { toMillis?: () => number }).toMillis === 'function') {
          return (val as { toMillis: () => number }).toMillis();
        }
        const parsed = Date.parse(String(val));
        return Number.isNaN(parsed) ? 0 : parsed;
      };

      const list: AdminUserRecord[] = snapshot.docs
        .map((item) => {
          const data = item.data();
          return {
            uid: String(data.uid || item.id),
            email: String(data.email || ''),
            displayName: String(data.displayName || 'Student'),
            photoURL: String(data.photoURL || ''),
            provider: (data.provider === 'google.com' ? 'google.com' : 'password') as 'google.com' | 'password',
            premiumActive: Boolean(data.premiumActive),
            premiumExpiresAt: String(data.premiumExpiresAt || ''),
            activeDeviceId: String(data.activeDeviceId || ''),
            paymentMethod: (
              data.paymentMethod === 'razorpay' || data.paymentMethod === 'whatsapp'
                ? data.paymentMethod
                : 'none'
            ) as PaymentMethodType,
            paymentId: String(data.paymentId || ''),
            pendingPaymentId: String(data.pendingPaymentId || ''),
            pendingDeviceId: String(data.pendingDeviceId || ''),
            pendingPaymentAt: String(data.pendingPaymentAt || ''),
            createdAt: data.createdAt,
            updatedAt: data.updatedAt
          };
        })
        .sort((a, b) => toMillis(b.updatedAt) - toMillis(a.updatedAt));
      onUsers(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'users');
      } catch (wrapped) {
        if (onError && wrapped instanceof Error) {
          onError(wrapped);
        }
      }
    }
  );
}

const ADMIN_PREMIUM_DURATION_MS = 28 * 24 * 60 * 60 * 1000;

export async function adminUpdateUserSubscription(
  targetUser: AdminUserRecord,
  action: 'grant_28d' | 'extend_28d' | 'reset_device' | 'bind_device' | 'revoke' | 'reject_pending',
  customDeviceId = ''
): Promise<{ ok: boolean; error?: string }> {
  if (!auth.currentUser || !auth.currentUser.emailVerified || !isAdminEmail(auth.currentUser.email)) {
    return {
      ok: false,
      error: `Please sign in with the verified Admin email (${ADMIN_EMAIL}) to manage cloud user subscriptions.`
    };
  }

  const userPath = `users/${targetUser.uid}`;
  const userRef = doc(db, 'users', targetUser.uid);

  let existingSnap;
  try {
    existingSnap = await getDoc(userRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, userPath);
  }

  if (!existingSnap.exists()) {
    return { ok: false, error: 'User profile was not found in Firestore.' };
  }

  const existingData = existingSnap.data();
  const now = Date.now();
  const existingExpMs = existingData.premiumExpiresAt ? Date.parse(String(existingData.premiumExpiresAt)) : 0;

  let nextPremiumActive = Boolean(existingData.premiumActive);
  let nextExpiresAt = String(existingData.premiumExpiresAt || '');
  let nextDeviceId = sanitizeDeviceIdForRules(existingData.activeDeviceId);
  let nextMethod: PaymentMethodType =
    existingData.paymentMethod === 'razorpay' || existingData.paymentMethod === 'whatsapp'
      ? existingData.paymentMethod
      : 'none';
  let nextPaymentId = String(existingData.paymentId || '');
  let nextPendingPaymentId = sanitizePendingPaymentIdForRules(existingData.pendingPaymentId);
  let nextPendingDeviceId = sanitizeDeviceIdForRules(existingData.pendingDeviceId);
  let nextPendingAt = String(existingData.pendingPaymentAt || '');

  if (action === 'grant_28d' || action === 'extend_28d') {
    const baseMs = action === 'extend_28d' && existingExpMs > now ? existingExpMs : now;
    nextPremiumActive = true;
    nextExpiresAt = new Date(baseMs + ADMIN_PREMIUM_DURATION_MS).toISOString();
    nextDeviceId = nextPendingDeviceId || nextDeviceId || 'unbound';
    if (nextMethod === 'none') {
      nextMethod = 'razorpay';
    }
    if (nextPendingPaymentId) {
      nextPaymentId = nextPendingPaymentId;
    } else if (!isVerifiedCloudPaymentId(nextPaymentId, nextMethod)) {
      nextPaymentId = `admin_${now.toString(36)}`;
    }
    nextPendingPaymentId = '';
    nextPendingDeviceId = '';
    nextPendingAt = '';
  } else if (action === 'reset_device') {
    if (!nextPremiumActive) {
      return { ok: false, error: 'This user does not have an active Premium subscription to reset.' };
    }
    nextDeviceId = 'unbound';
  } else if (action === 'bind_device') {
    const cleanTarget = sanitizeDeviceIdForRules(customDeviceId);
    if (!cleanTarget) {
      return { ok: false, error: 'Please enter a valid Device ID to bind.' };
    }
    nextPremiumActive = true;
    nextExpiresAt =
      existingExpMs > now ? String(existingData.premiumExpiresAt) : new Date(now + ADMIN_PREMIUM_DURATION_MS).toISOString();
    nextDeviceId = cleanTarget;
    if (nextMethod === 'none') {
      nextMethod = 'razorpay';
    }
    if (!isVerifiedCloudPaymentId(nextPaymentId, nextMethod)) {
      nextPaymentId = `admin_${now.toString(36)}`;
    }
    nextPendingPaymentId = '';
    nextPendingDeviceId = '';
    nextPendingAt = '';
  } else if (action === 'revoke') {
    nextPremiumActive = false;
    nextExpiresAt = '';
    nextDeviceId = '';
    nextMethod = 'none';
    nextPaymentId = '';
    nextPendingPaymentId = '';
    nextPendingDeviceId = '';
    nextPendingAt = '';
  } else if (action === 'reject_pending') {
    nextPendingPaymentId = '';
    nextPendingDeviceId = '';
    nextPendingAt = '';
  }

  const sanitized = sanitizeUserProfilePayload({
    uid: existingData.uid,
    email: existingData.email,
    displayName: existingData.displayName,
    photoURL: existingData.photoURL,
    providerId: existingData.provider,
    premiumActive: nextPremiumActive,
    premiumExpiresAt: nextExpiresAt,
    activeDeviceId: nextDeviceId,
    paymentMethod: nextMethod,
    paymentId: nextPaymentId,
    pendingPaymentId: nextPendingPaymentId,
    pendingDeviceId: nextPendingDeviceId,
    pendingPaymentAt: nextPendingAt
  });

  try {
    await updateDoc(userRef, {
      premiumActive: sanitized.premiumActive,
      premiumExpiresAt: sanitized.premiumExpiresAt,
      activeDeviceId: sanitized.activeDeviceId,
      paymentMethod: sanitized.paymentMethod,
      paymentId: sanitized.paymentId,
      pendingPaymentId: sanitized.pendingPaymentId || '',
      pendingDeviceId: sanitized.pendingDeviceId || '',
      pendingPaymentAt: sanitized.pendingPaymentAt || '',
      updatedAt: serverTimestamp()
    });
    return { ok: true };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, userPath);
  }
}

export interface PaymentEmailAdminRecord {
  paymentId: string;
  emailHash: string;
  email: string;
  activeDeviceId: string;
  paymentMethod: PaymentMethodType;
  status: 'pending' | 'verified' | 'rejected';
  adminApproved: boolean;
  entitlementToken: string;
  premiumExpiresAt: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export async function hashEmailSha256Browser(email?: string | null): Promise<string> {
  const normalized = String(email || '').trim().toLowerCase();
  if (!normalized || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) return '';
  if (typeof globalThis !== 'undefined' && globalThis.crypto?.subtle) {
    const bytes = new TextEncoder().encode(normalized);
    const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  return '';
}

export interface DeviceLockAdminRecord {
  deviceId: string;
  activeDeviceId: string;
  emailHash: string;
  paymentId: string;
  paymentMethod: PaymentMethodType;
  status: 'checkout_started' | 'pending' | 'verified' | 'rejected';
  adminApproved: boolean;
  entitlementToken: string;
  premiumExpiresAt: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export async function checkDeviceLockByIdInFirestore(deviceId?: string | null): Promise<{
  found: boolean;
  activeDeviceId: string;
  paymentId: string;
  status: 'checkout_started' | 'pending' | 'verified' | 'rejected';
  adminApproved: boolean;
  entitlementToken: string;
  premiumExpiresAt: string;
}> {
  const cleanDeviceId = sanitizeDeviceIdForRules(deviceId);
  const empty = {
    found: false,
    activeDeviceId: '',
    paymentId: '',
    status: 'checkout_started' as const,
    adminApproved: false,
    entitlementToken: '',
    premiumExpiresAt: ''
  };
  if (!cleanDeviceId || cleanDeviceId === 'unbound') return empty;
  try {
    const lockRef = doc(db, 'device_locks', cleanDeviceId);
    const snap = await getDoc(lockRef);
    if (!snap.exists()) return empty;
    const data = snap.data();
    const expStr = String(data.premiumExpiresAt || '').trim();
    const expMs = expStr ? Date.parse(expStr) : 0;
    if (expMs && expMs <= Date.now()) return empty;
    const rawStatus = String(data.status || 'pending');
    const status =
      rawStatus === 'checkout_started' ||
      rawStatus === 'pending' ||
      rawStatus === 'verified' ||
      rawStatus === 'rejected'
        ? rawStatus
        : 'pending';
    return {
      found: true,
      activeDeviceId: sanitizeDeviceIdForRules(data.activeDeviceId || cleanDeviceId),
      paymentId: String(data.paymentId || ''),
      status,
      adminApproved: Boolean(data.adminApproved),
      entitlementToken: String(data.entitlementToken || ''),
      premiumExpiresAt: expStr
    };
  } catch {
    return empty;
  }
}

export async function checkDeviceLockInFirestore(email?: string | null): Promise<{
  found: boolean;
  activeDeviceId: string;
  paymentId: string;
  adminApproved: boolean;
  entitlementToken: string;
  premiumExpiresAt: string;
}> {
  const emailHash = await hashEmailSha256Browser(email);
  if (!emailHash) {
    return {
      found: false,
      activeDeviceId: '',
      paymentId: '',
      adminApproved: false,
      entitlementToken: '',
      premiumExpiresAt: ''
    };
  }
  try {
    const lockRef = doc(db, 'device_locks', emailHash);
    const snap = await getDoc(lockRef);
    if (!snap.exists()) {
      return {
        found: false,
        activeDeviceId: '',
        paymentId: '',
        adminApproved: false,
        entitlementToken: '',
        premiumExpiresAt: ''
      };
    }
    const data = snap.data();
    const expStr = String(data.premiumExpiresAt || '').trim();
    const expMs = expStr ? Date.parse(expStr) : 0;
    if (expMs && expMs <= Date.now()) {
      return {
        found: false,
        activeDeviceId: '',
        paymentId: '',
        adminApproved: false,
        entitlementToken: '',
        premiumExpiresAt: ''
      };
    }
    return {
      found: true,
      activeDeviceId: sanitizeDeviceIdForRules(data.activeDeviceId),
      paymentId: String(data.paymentId || ''),
      adminApproved: Boolean(data.adminApproved),
      entitlementToken: String(data.entitlementToken || ''),
      premiumExpiresAt: expStr
    };
  } catch {
    return {
      found: false,
      activeDeviceId: '',
      paymentId: '',
      adminApproved: false,
      entitlementToken: '',
      premiumExpiresAt: ''
    };
  }
}

export function subscribeToDeviceLocksForAdmin(
  onRecords: (records: DeviceLockAdminRecord[]) => void,
  onError?: (err: Error) => void
) {
  if (!auth.currentUser || !auth.currentUser.emailVerified || !isAdminEmail(auth.currentUser.email)) {
    onRecords([]);
    return () => {};
  }

  const q = query(collection(db, 'device_locks'), limit(200));
  return onSnapshot(
    q,
    (snapshot) => {
      const toMillis = (val: unknown): number => {
        if (!val) return 0;
        if (typeof val === 'object' && typeof (val as { toMillis?: () => number }).toMillis === 'function') {
          return (val as { toMillis: () => number }).toMillis();
        }
        const parsed = Date.parse(String(val));
        return Number.isNaN(parsed) ? 0 : parsed;
      };

      const rows: DeviceLockAdminRecord[] = snapshot.docs
        .map((item) => {
          const data = item.data();
          const st = String(data.status || 'pending');
          const status: DeviceLockAdminRecord['status'] =
            st === 'checkout_started' || st === 'pending' || st === 'verified' || st === 'rejected'
              ? st
              : data.adminApproved || data.entitlementToken
                ? 'verified'
                : 'pending';
          return {
            deviceId: sanitizeDeviceIdForRules(data.deviceId || data.activeDeviceId || item.id),
            activeDeviceId: sanitizeDeviceIdForRules(data.activeDeviceId || data.deviceId || item.id),
            emailHash: String(data.emailHash || ''),
            paymentId: String(data.paymentId || ''),
            paymentMethod: (data.paymentMethod === 'whatsapp' ? 'whatsapp' : 'razorpay') as PaymentMethodType,
            status,
            adminApproved: Boolean(data.adminApproved),
            entitlementToken: String(data.entitlementToken || ''),
            premiumExpiresAt: String(data.premiumExpiresAt || ''),
            createdAt: data.createdAt,
            updatedAt: data.updatedAt
          };
        })
        .sort((a, b) => toMillis(b.updatedAt) - toMillis(a.updatedAt));
      onRecords(rows);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'device_locks');
      } catch (wrapped) {
        if (onError && wrapped instanceof Error) {
          onError(wrapped);
        }
      }
    }
  );
}

export async function adminManageDeviceLock(
  record: DeviceLockAdminRecord,
  action: 'approve' | 'revoke'
): Promise<{ ok: boolean; error?: string }> {
  if (!auth.currentUser || !auth.currentUser.emailVerified || !isAdminEmail(auth.currentUser.email)) {
    return {
      ok: false,
      error: `Please sign in with the verified Admin email (${ADMIN_EMAIL}) to manage device licenses.`
    };
  }

  const targetDeviceId = sanitizeDeviceIdForRules(record.deviceId || record.activeDeviceId);
  if (!targetDeviceId || targetDeviceId === 'unbound') {
    return { ok: false, error: 'Missing valid Device ID.' };
  }

  const now = Date.now();
  const expiresIso = new Date(now + ADMIN_PREMIUM_DURATION_MS).toISOString();
  const resolvedPaymentId = isVerifiedCloudPaymentId(record.paymentId, record.paymentMethod)
    ? String(record.paymentId).trim()
    : `admin_${now.toString(36)}`;

  try {
    const lockRef = doc(db, 'device_locks', targetDeviceId);
    const lockSnap = await getDoc(lockRef);

    if (action === 'approve') {
      if (lockSnap.exists()) {
        await updateDoc(lockRef, {
          emailHash: record.emailHash || '',
          paymentId: resolvedPaymentId,
          paymentMethod: 'razorpay',
          status: 'verified',
          adminApproved: true,
          entitlementToken: record.entitlementToken || '',
          premiumExpiresAt: expiresIso,
          updatedAt: serverTimestamp()
        });
      } else {
        await setDoc(lockRef, {
          deviceId: targetDeviceId,
          activeDeviceId: targetDeviceId,
          emailHash: record.emailHash || '',
          paymentId: resolvedPaymentId,
          paymentMethod: 'razorpay',
          status: 'verified',
          adminApproved: true,
          entitlementToken: record.entitlementToken || '',
          premiumExpiresAt: expiresIso,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp()
        });
      }

      if (/^(pay_[A-Za-z0-9]{10,40}|admin_[a-zA-Z0-9]{4,40})$/.test(resolvedPaymentId)) {
        const idLockRef = doc(db, 'payment_id_locks', resolvedPaymentId);
        const idLockSnap = await getDoc(idLockRef).catch(() => null);
        if (idLockSnap && idLockSnap.exists()) {
          await updateDoc(idLockRef, {
            activeDeviceId: targetDeviceId,
            adminApproved: true,
            entitlementToken: record.entitlementToken || '',
            premiumExpiresAt: expiresIso,
            updatedAt: serverTimestamp()
          }).catch(() => {});
        } else {
          await setDoc(idLockRef, {
            paymentId: resolvedPaymentId,
            emailHash: record.emailHash || '',
            activeDeviceId: targetDeviceId,
            entitlementToken: record.entitlementToken || '',
            adminApproved: true,
            premiumExpiresAt: expiresIso,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp()
          }).catch(() => {});
        }
      }

      return { ok: true };
    }

    if (lockSnap.exists()) {
      await updateDoc(lockRef, {
        status: 'rejected',
        adminApproved: false,
        premiumExpiresAt: '',
        updatedAt: serverTimestamp()
      });
    }
    if (record.paymentId) {
      await deleteDoc(doc(db, 'payment_id_locks', record.paymentId)).catch(() => {});
    }
    return { ok: true };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `device_locks/${targetDeviceId}`);
  }
}

export async function savePaymentLicenseRecordToFirestore(params: {
  email?: string | null;
  paymentId?: string | null;
  deviceId?: string | null;
  entitlementToken?: string | null;
  expiresAtIso?: string | null;
  status?: 'pending' | 'verified';
}): Promise<boolean> {
  const email = String(params.email || '').trim().toLowerCase().slice(0, 254);
  const paymentId = String(params.paymentId || '').trim().slice(0, 128);
  const activeDeviceId = sanitizeDeviceIdForRules(params.deviceId);
  const entitlementToken = String(params.entitlementToken || '').trim().slice(0, 1024);
  const premiumExpiresAt = String(params.expiresAtIso || '').trim().slice(0, 64);
  const status = params.status === 'verified' && entitlementToken ? 'verified' : 'pending';

  if (
    !email ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
    !/^pay_[A-Za-z0-9]{10,40}$/.test(paymentId) ||
    !activeDeviceId ||
    activeDeviceId === 'unbound'
  ) {
    return false;
  }

  const emailHash = await hashEmailSha256Browser(email);
  if (!emailHash) return false;

  try {
    const emailRecRef = doc(db, 'payment_emails', paymentId);
    const existingEmailSnap = await getDoc(emailRecRef).catch(() => null);
    if (!existingEmailSnap || !existingEmailSnap.exists()) {
      await setDoc(emailRecRef, {
        paymentId,
        emailHash,
        email,
        activeDeviceId,
        paymentMethod: 'razorpay',
        status,
        adminApproved: false,
        entitlementToken,
        premiumExpiresAt,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      }).catch(() => {});
    }

    if (status === 'verified' && entitlementToken) {
      const lockRef = doc(db, 'device_locks', emailHash);
      const lockSnap = await getDoc(lockRef).catch(() => null);
      if (!lockSnap || !lockSnap.exists()) {
        await setDoc(lockRef, {
          emailHash,
          activeDeviceId,
          paymentId,
          paymentMethod: 'razorpay',
          entitlementToken,
          adminApproved: false,
          premiumExpiresAt,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp()
        }).catch(() => {});
      }

      const idLockRef = doc(db, 'payment_id_locks', paymentId);
      const idLockSnap = await getDoc(idLockRef).catch(() => null);
      if (!idLockSnap || !idLockSnap.exists()) {
        await setDoc(idLockRef, {
          paymentId,
          emailHash,
          activeDeviceId,
          entitlementToken,
          adminApproved: false,
          premiumExpiresAt,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp()
        }).catch(() => {});
      }
    }

    return true;
  } catch {
    return false;
  }
}

export function subscribeToPaymentEmailsForAdmin(
  onRecords: (records: PaymentEmailAdminRecord[]) => void,
  onError?: (err: Error) => void
) {
  if (!auth.currentUser || !auth.currentUser.emailVerified || !isAdminEmail(auth.currentUser.email)) {
    onRecords([]);
    return () => {};
  }

  const q = query(collection(db, 'payment_emails'), limit(200));
  return onSnapshot(
    q,
    (snapshot) => {
      const toMillis = (val: unknown): number => {
        if (!val) return 0;
        if (typeof val === 'object' && typeof (val as { toMillis?: () => number }).toMillis === 'function') {
          return (val as { toMillis: () => number }).toMillis();
        }
        const parsed = Date.parse(String(val));
        return Number.isNaN(parsed) ? 0 : parsed;
      };

      const rows: PaymentEmailAdminRecord[] = snapshot.docs
        .map((item) => {
          const data = item.data();
          const st = String(data.status || 'pending');
          return {
            paymentId: String(data.paymentId || item.id),
            emailHash: String(data.emailHash || ''),
            email: String(data.email || ''),
            activeDeviceId: String(data.activeDeviceId || ''),
            paymentMethod: (data.paymentMethod === 'whatsapp' ? 'whatsapp' : 'razorpay') as PaymentMethodType,
            status: (st === 'verified' || st === 'rejected' ? st : 'pending') as
              | 'pending'
              | 'verified'
              | 'rejected',
            adminApproved: Boolean(data.adminApproved),
            entitlementToken: String(data.entitlementToken || ''),
            premiumExpiresAt: String(data.premiumExpiresAt || ''),
            createdAt: data.createdAt,
            updatedAt: data.updatedAt
          };
        })
        .sort((a, b) => toMillis(b.updatedAt) - toMillis(a.updatedAt));
      onRecords(rows);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'payment_emails');
      } catch (wrapped) {
        if (onError && wrapped instanceof Error) {
          onError(wrapped);
        }
      }
    }
  );
}

export async function adminManagePaymentEmailLicense(
  record: PaymentEmailAdminRecord,
  action: 'approve' | 'revoke'
): Promise<{ ok: boolean; error?: string }> {
  if (!auth.currentUser || !auth.currentUser.emailVerified || !isAdminEmail(auth.currentUser.email)) {
    return {
      ok: false,
      error: `Please sign in with the verified Admin email (${ADMIN_EMAIL}) to manage payment licenses.`
    };
  }

  const paymentId = String(record.paymentId || '').trim();
  const emailHash = record.emailHash || (await hashEmailSha256Browser(record.email));
  const activeDeviceId = sanitizeDeviceIdForRules(record.activeDeviceId);
  if (!paymentId || !emailHash || !activeDeviceId || activeDeviceId === 'unbound') {
    return { ok: false, error: 'Payment record is missing a valid Payment ID, Email, or Device ID.' };
  }

  const expiresIso = new Date(Date.now() + ADMIN_PREMIUM_DURATION_MS).toISOString();

  try {
    const emailRef = doc(db, 'payment_emails', paymentId);
    const lockRef = doc(db, 'device_locks', emailHash);
    const idLockRef = doc(db, 'payment_id_locks', paymentId);

    if (action === 'approve') {
      await updateDoc(emailRef, {
        activeDeviceId,
        paymentMethod: 'razorpay',
        status: 'verified',
        adminApproved: true,
        entitlementToken: record.entitlementToken || '',
        premiumExpiresAt: expiresIso,
        updatedAt: serverTimestamp()
      });

      const lockSnap = await getDoc(lockRef);
      if (lockSnap.exists()) {
        await updateDoc(lockRef, {
          activeDeviceId,
          paymentId,
          paymentMethod: 'razorpay',
          entitlementToken: record.entitlementToken || '',
          adminApproved: true,
          premiumExpiresAt: expiresIso,
          updatedAt: serverTimestamp()
        });
      } else {
        await setDoc(lockRef, {
          emailHash,
          activeDeviceId,
          paymentId,
          paymentMethod: 'razorpay',
          entitlementToken: record.entitlementToken || '',
          adminApproved: true,
          premiumExpiresAt: expiresIso,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp()
        });
      }

      const idLockSnap = await getDoc(idLockRef);
      if (idLockSnap.exists()) {
        await updateDoc(idLockRef, {
          activeDeviceId,
          entitlementToken: record.entitlementToken || '',
          adminApproved: true,
          premiumExpiresAt: expiresIso,
          updatedAt: serverTimestamp()
        });
      } else {
        await setDoc(idLockRef, {
          paymentId,
          emailHash,
          activeDeviceId,
          entitlementToken: record.entitlementToken || '',
          adminApproved: true,
          premiumExpiresAt: expiresIso,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp()
        });
      }
      return { ok: true };
    }

    await updateDoc(emailRef, {
      status: 'rejected',
      adminApproved: false,
      premiumExpiresAt: '',
      updatedAt: serverTimestamp()
    });
    await deleteDoc(lockRef).catch(() => {});
    await deleteDoc(idLockRef).catch(() => {});
    return { ok: true };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `payment_emails/${paymentId}`);
  }
}

let connectionTested = false;
export async function testConnection() {
  if (connectionTested || typeof window === 'undefined') return;
  connectionTested = true;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

if (typeof window !== 'undefined') {
  testConnection();
}
