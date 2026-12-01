import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import {
  doc,
  getDoc,
  getDocFromServer,
  getFirestore,
  onSnapshot,
  serverTimestamp,
  setDoc
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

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
}

export function sanitizeDeviceIdForRules(rawDeviceId?: string | null): string {
  return String(rawDeviceId || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '-')
    .slice(0, 128);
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
    raw.providerId === 'password' ? 'password' : 'google.com';

  const activeDeviceId = sanitizeDeviceIdForRules(raw.activeDeviceId);
  const premiumActive = Boolean(raw.premiumActive && activeDeviceId.length >= 1);
  const premiumExpiresAt = premiumActive
    ? String(raw.premiumExpiresAt || '').trim().slice(0, 64)
    : '';
  const rawMethod = String(raw.paymentMethod || 'none').trim().toLowerCase();
  const paymentMethod: PaymentMethodType =
    rawMethod === 'razorpay' || rawMethod === 'whatsapp' ? rawMethod : 'none';
  const paymentId = String(raw.paymentId || '').trim().slice(0, 128);

  return {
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
    return { ok: false, error: 'Please enter a valid Gmail or email address.' };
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
    return { ok: false, error: 'Please enter a valid Gmail or email address.' };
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
}) {
  if (!user?.uid || !user?.email) return null;

  const primaryProvider =
    user.providerOverride ||
    (user.providerData?.some((p) => p.providerId === 'google.com') ? 'google.com' : 'password');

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
    const now = Date.now();
    const existingExpiresMs = existingData.premiumExpiresAt
      ? Date.parse(existingData.premiumExpiresAt)
      : 0;
    const stillActive =
      Boolean(existingData.premiumActive) &&
      (!existingExpiresMs || existingExpiresMs > now) &&
      Boolean(existingData.activeDeviceId);

    const nextPayload = sanitizeUserProfilePayload({
      uid: existingData.uid,
      email: existingData.email,
      displayName: sanitized.displayName || existingData.displayName,
      photoURL: sanitized.photoURL,
      providerId: sanitized.provider,
      premiumActive: stillActive,
      premiumExpiresAt: stillActive ? existingData.premiumExpiresAt : '',
      activeDeviceId: stillActive ? existingData.activeDeviceId : '',
      paymentMethod: stillActive ? existingData.paymentMethod : 'none',
      paymentId: stillActive ? existingData.paymentId : ''
    });

    try {
      await setDoc(userRef, {
        ...nextPayload,
        uid: existingData.uid,
        email: existingData.email,
        createdAt: existingData.createdAt,
        updatedAt: serverTimestamp()
      });
      return nextPayload;
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, userPath);
    }
  }
}

export async function activateUserPremiumInFirestore(params: {
  uid: string;
  email: string;
  displayName?: string;
  photoURL?: string;
  provider?: 'google.com' | 'password';
  deviceId: string;
  paymentMethod: 'razorpay' | 'whatsapp';
  paymentId: string;
  expiresAtIso: string;
}): Promise<{
  ok: boolean;
  deviceConflict?: boolean;
  boundDeviceId?: string;
  error?: string;
}> {
  if (!auth.currentUser || auth.currentUser.uid !== params.uid) {
    return { ok: true };
  }

  const sanitizedDeviceId = sanitizeDeviceIdForRules(params.deviceId);
  const userPath = `users/${params.uid}`;
  const userRef = doc(db, 'users', params.uid);

  let existingSnap;
  try {
    existingSnap = await getDoc(userRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, userPath);
  }

  if (existingSnap.exists()) {
    const existingData = existingSnap.data();
    const expiresMs = existingData.premiumExpiresAt
      ? Date.parse(existingData.premiumExpiresAt)
      : 0;
    const isCurrentlyActive =
      Boolean(existingData.premiumActive) && (!expiresMs || expiresMs > Date.now());

    if (
      isCurrentlyActive &&
      existingData.activeDeviceId &&
      existingData.activeDeviceId !== sanitizedDeviceId
    ) {
      return {
        ok: false,
        deviceConflict: true,
        boundDeviceId: existingData.activeDeviceId,
        error: `Premium for ${existingData.email} is already locked to another active device (${existingData.activeDeviceId}). Only one device can use Premium with this email at the same time.`
      };
    }

    const updatedPayload = sanitizeUserProfilePayload({
      uid: existingData.uid,
      email: existingData.email,
      displayName: params.displayName || existingData.displayName,
      photoURL: params.photoURL ?? existingData.photoURL,
      providerId: params.provider || existingData.provider,
      premiumActive: true,
      premiumExpiresAt: params.expiresAtIso,
      activeDeviceId: sanitizedDeviceId,
      paymentMethod: params.paymentMethod,
      paymentId: params.paymentId
    });

    try {
      await setDoc(userRef, {
        ...updatedPayload,
        uid: existingData.uid,
        email: existingData.email,
        createdAt: existingData.createdAt,
        updatedAt: serverTimestamp()
      });
      return { ok: true };
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, userPath);
    }
  } else {
    const createdPayload = sanitizeUserProfilePayload({
      uid: params.uid,
      email: params.email,
      displayName: params.displayName,
      photoURL: params.photoURL,
      providerId: params.provider || 'google.com',
      premiumActive: true,
      premiumExpiresAt: params.expiresAtIso,
      activeDeviceId: sanitizedDeviceId,
      paymentMethod: params.paymentMethod,
      paymentId: params.paymentId
    });

    try {
      await setDoc(userRef, {
        ...createdPayload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
      return { ok: true };
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, userPath);
    }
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
