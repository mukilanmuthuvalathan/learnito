import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile
} from 'firebase/auth';
import {
  auth,
  checkGoogleAuthDomainStatus,
  claimUnboundPremiumDeviceInFirestore,
  googleProvider,
  isVerifiedCloudPaymentId,
  submitPendingPaymentInFirestore,
  subscribeToUserProfile,
  syncAuthenticatedUserProfile,
  validateSignInFields,
  validateSignUpFields
} from './firebase';
import {
  activateRazorpayPremium,
  clearPendingRazorpayCheckout,
  getOrCreateDeviceId,
  isValidRazorpayPaymentId,
  savePendingPaymentSubmission,
  setCurrentAuthEmail,
  syncCloudEmailSubscription
} from './premium.js';

const LOCAL_ACCOUNTS_KEY = 'learnito_auth_accounts';
const LOCAL_SESSION_KEY = 'learnito_auth_session';

function readLocalAccounts() {
  try {
    return JSON.parse(localStorage.getItem(LOCAL_ACCOUNTS_KEY) || '[]');
  } catch {
    return [];
  }
}

function writeLocalAccounts(accounts) {
  localStorage.setItem(LOCAL_ACCOUNTS_KEY, JSON.stringify(accounts));
}

function readLocalSession() {
  try {
    return JSON.parse(localStorage.getItem(LOCAL_SESSION_KEY) || 'null');
  } catch {
    return null;
  }
}

function writeLocalSession(session) {
  if (!session) {
    localStorage.removeItem(LOCAL_SESSION_KEY);
  } else {
    localStorage.setItem(LOCAL_SESSION_KEY, JSON.stringify(session));
  }
}

function mapFirebaseAuthError(error) {
  const code = String(error?.code || '');
  if (code === 'auth/unauthorized-domain') {
    return 'Google sign-in is not yet enabled on this domain. Please continue with Email & Password below.';
  }
  if (
    code === 'auth/operation-not-allowed' ||
    code === 'auth/configuration-not-found' ||
    code === 'auth/admin-restricted-operation'
  ) {
    return 'No account found for this email yet. Switch to Sign Up to create your Learnito account.';
  }
  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    return 'Google sign-in popup was closed before completing login.';
  }
  if (code === 'auth/popup-blocked') {
    return 'Popup was blocked by your browser. Please allow popups for this site and try again.';
  }
  if (code === 'auth/network-request-failed') {
    return 'Network error while connecting to authentication. Please check your internet connection and try again.';
  }
  if (code === 'auth/too-many-requests') {
    return 'Too many sign-in attempts. Please wait a moment and try again.';
  }
  if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') {
    return 'Invalid email or password. Please check your credentials or sign up for a new account.';
  }
  if (code === 'auth/email-already-in-use') {
    return 'An account with this email already exists. Please switch to Sign In.';
  }
  if (code === 'auth/weak-password') {
    return 'Password should be at least 6 characters long.';
  }
  return error?.message || 'Authentication could not be completed. Please try again.';
}

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [firebaseUser, setFirebaseUser] = useState(null);
  const [localUser, setLocalUser] = useState(() =>
    typeof window !== 'undefined' ? readLocalSession() : null
  );
  const [authReady, setAuthReady] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState('signin'); // 'signin' | 'signup'
  const [authNotice, setAuthNotice] = useState('');
  const [googleAuthDomainState, setGoogleAuthDomainState] = useState({
    authorized: true,
    checked: false,
    hostname: typeof window !== 'undefined' ? window.location.hostname : ''
  });

  useEffect(() => {
    let cancelled = false;
    checkGoogleAuthDomainStatus(false).then((status) => {
      if (!cancelled) {
        setGoogleAuthDomainState({
          authorized: status.authorized,
          checked: status.checked,
          hostname: status.hostname
        });
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  async function recheckGoogleAuthDomain() {
    const status = await checkGoogleAuthDomainStatus(true);
    setGoogleAuthDomainState({
      authorized: status.authorized,
      checked: status.checked,
      hostname: status.hostname
    });
    return status;
  }

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      if (nextUser) {
        setFirebaseUser({
          uid: nextUser.uid,
          email: nextUser.email || '',
          displayName:
            nextUser.displayName ||
            (nextUser.email ? nextUser.email.split('@')[0] : 'Student'),
          photoURL: nextUser.photoURL || '',
          provider: nextUser.providerData?.some((p) => p.providerId === 'google.com')
            ? 'google.com'
            : 'password'
        });
      } else {
        setFirebaseUser(null);
      }
      setAuthReady(true);
    });
    return () => unsubscribe();
  }, []);

  const currentUser = firebaseUser || localUser;

  useEffect(() => {
    setCurrentAuthEmail(currentUser?.email || '');
  }, [currentUser?.email]);

  useEffect(() => {
    if (!firebaseUser?.uid) return undefined;
    try {
      const unsubscribeProfile = subscribeToUserProfile(firebaseUser.uid, (profile) => {
        if (!profile) return;
        const expiresMs = profile.premiumExpiresAt ? Date.parse(String(profile.premiumExpiresAt)) : 0;
        const isStillValid =
          Boolean(profile.premiumActive) &&
          isVerifiedCloudPaymentId(profile.paymentId, profile.paymentMethod) &&
          (!expiresMs || expiresMs > Date.now());
        if (isStillValid && String(profile.activeDeviceId || '').trim() === 'unbound') {
          const currentDeviceId = getOrCreateDeviceId();
          claimUnboundPremiumDeviceInFirestore({
            uid: firebaseUser.uid,
            deviceId: currentDeviceId
          }).catch(() => {});
          return;
        }
        syncCloudEmailSubscription(profile);
      });
      return () => unsubscribeProfile();
    } catch {
      return undefined;
    }
  }, [firebaseUser?.uid]);

  function openAuthModal(mode = 'signin', notice = '') {
    setModalMode(mode === 'signup' ? 'signup' : 'signin');
    setAuthNotice(String(notice || ''));
    setModalOpen(true);
  }

  function closeAuthModal() {
    setModalOpen(false);
    setAuthNotice('');
  }

  async function signInWithGmail() {
    let cred;
    try {
      cred = await signInWithPopup(auth, googleProvider);
    } catch (err) {
      if (String(err?.code || '') === 'auth/unauthorized-domain') {
        setGoogleAuthDomainState((prev) => ({
          ...prev,
          authorized: false,
          checked: true
        }));
      }
      throw err;
    }
    if (cred.user) {
      writeLocalSession(null);
      setLocalUser(null);
      setCurrentAuthEmail(cred.user.email || '');
      const synced = await syncAuthenticatedUserProfile({
        uid: cred.user.uid,
        email: cred.user.email,
        displayName: cred.user.displayName,
        photoURL: cred.user.photoURL,
        providerData: cred.user.providerData,
        providerOverride: 'google.com',
        currentDeviceId: getOrCreateDeviceId()
      }).catch(() => null);
      if (synced) {
        syncCloudEmailSubscription(synced);
      }
    }
    setModalOpen(false);
    setAuthNotice('');
    return cred.user;
  }

  async function signUpWithEmail({ name, email, password }) {
    const check = validateSignUpFields({ name, email, password });
    if (!check.ok) {
      throw new Error(check.error);
    }

    const normalizedEmail = email.trim().toLowerCase();
    const trimmedName = name.trim().slice(0, 100);

    try {
      const cred = await createUserWithEmailAndPassword(auth, normalizedEmail, password);
      if (cred.user) {
        await updateProfile(cred.user, { displayName: trimmedName }).catch(() => {});
        const synced = await syncAuthenticatedUserProfile({
          uid: cred.user.uid,
          email: cred.user.email || normalizedEmail,
          displayName: trimmedName,
          photoURL: cred.user.photoURL || '',
          customDisplayName: trimmedName,
          providerOverride: 'password',
          currentDeviceId: getOrCreateDeviceId()
        }).catch(() => null);
        if (synced) {
          syncCloudEmailSubscription(synced);
        }
        setFirebaseUser({
          uid: cred.user.uid,
          email: cred.user.email || normalizedEmail,
          displayName: trimmedName,
          photoURL: cred.user.photoURL || '',
          provider: 'password'
        });
      }
      writeLocalSession(null);
      setLocalUser(null);
      setCurrentAuthEmail(normalizedEmail);
      setModalOpen(false);
      setAuthNotice('');
      return;
    } catch (err) {
      const code = String(err?.code || '');
      if (
        code === 'auth/operation-not-allowed' ||
        code === 'auth/configuration-not-found' ||
        code === 'auth/admin-restricted-operation'
      ) {
        const accounts = readLocalAccounts();
        if (accounts.some((acc) => acc.email === normalizedEmail)) {
          throw new Error('An account with this email already exists. Please switch to Sign In.');
        }
        const newAccount = {
          uid: `local_${Date.now()}`,
          email: normalizedEmail,
          displayName: trimmedName,
          password,
          photoURL: '',
          provider: 'password'
        };
        writeLocalAccounts([...accounts, newAccount]);
        const sessionUser = {
          uid: newAccount.uid,
          email: newAccount.email,
          displayName: newAccount.displayName,
          photoURL: '',
          provider: 'password'
        };
        writeLocalSession(sessionUser);
        setLocalUser(sessionUser);
        setCurrentAuthEmail(sessionUser.email);
        setModalOpen(false);
        setAuthNotice('');
        return;
      }
      throw new Error(mapFirebaseAuthError(err));
    }
  }

  async function signInWithEmail({ email, password }) {
    const check = validateSignInFields({ email, password });
    if (!check.ok) {
      throw new Error(check.error);
    }

    const normalizedEmail = email.trim().toLowerCase();

    try {
      const cred = await signInWithEmailAndPassword(auth, normalizedEmail, password);
      if (cred.user) {
        const synced = await syncAuthenticatedUserProfile({
          uid: cred.user.uid,
          email: cred.user.email || normalizedEmail,
          displayName: cred.user.displayName,
          photoURL: cred.user.photoURL || '',
          providerOverride: 'password',
          currentDeviceId: getOrCreateDeviceId()
        }).catch(() => null);
        if (synced) {
          syncCloudEmailSubscription(synced);
        }
      }
      writeLocalSession(null);
      setLocalUser(null);
      setCurrentAuthEmail(normalizedEmail);
      setModalOpen(false);
      setAuthNotice('');
      return;
    } catch (err) {
      const accounts = readLocalAccounts();
      const matched = accounts.find(
        (acc) => acc.email === normalizedEmail && acc.password === password
      );
      if (matched) {
        const sessionUser = {
          uid: matched.uid,
          email: matched.email,
          displayName: matched.displayName,
          photoURL: matched.photoURL || '',
          provider: 'password'
        };
        writeLocalSession(sessionUser);
        setLocalUser(sessionUser);
        setCurrentAuthEmail(sessionUser.email);
        setModalOpen(false);
        setAuthNotice('');
        return;
      }
      const existingEmailAccount = accounts.find((acc) => acc.email === normalizedEmail);
      if (existingEmailAccount) {
        throw new Error('Incorrect password for this account. Please try again.');
      }
      throw new Error(mapFirebaseAuthError(err));
    }
  }

  async function logoutUser() {
    writeLocalSession(null);
    setLocalUser(null);
    setCurrentAuthEmail('');
    if (auth.currentUser) {
      await signOut(auth);
    }
    setFirebaseUser(null);
  }

  async function activateRazorpayForCurrentUser({
    paymentId = '',
    paymentLinkId = '',
    paymentLinkReferenceId = '',
    paymentLinkStatus = '',
    signature = ''
  } = {}) {
    if (!currentUser?.email) {
      openAuthModal(
        'signin',
        'Please sign in with Google or Email & Password before paying with Razorpay so your Premium access is linked to your account.'
      );
      return {
        ok: false,
        requiresAuth: true,
        error: 'Please sign in with Google or Email & Password before verifying Razorpay payment.'
      };
    }

    const cleanPaymentId = String(paymentId || '').trim();
    if (!isValidRazorpayPaymentId(cleanPaymentId)) {
      return {
        ok: false,
        error:
          'Please enter a valid Razorpay Payment ID (starts with pay_, found in your Razorpay payment confirmation).'
      };
    }

    const deviceId = getOrCreateDeviceId();

    let response;
    let payload = {};
    try {
      response = await fetch('/api/verify-razorpay-payment', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          paymentId: cleanPaymentId,
          email: currentUser.email,
          uid: currentUser.uid,
          deviceId,
          paymentLinkId,
          paymentLinkReferenceId,
          paymentLinkStatus,
          signature
        })
      });
      payload = await response.json().catch(() => ({}));
    } catch {
      return {
        ok: false,
        error: 'Could not reach payment verification server. Please check your connection and try again.'
      };
    }

    if (response.ok && payload?.verified && payload?.entitlementToken) {
      return activateRazorpayPremium({
        email: currentUser.email,
        uid: currentUser.uid,
        paymentId: payload.paymentId || cleanPaymentId,
        deviceId,
        entitlementToken: payload.entitlementToken,
        expiresAt: payload.expiresAt,
        expiresAtIso: payload.expiresAtIso
      });
    }

    if (payload?.pendingVerification) {
      savePendingPaymentSubmission({
        email: currentUser.email,
        paymentId: cleanPaymentId,
        deviceId
      });
      clearPendingRazorpayCheckout();
      if (auth.currentUser && auth.currentUser.uid === currentUser.uid) {
        await submitPendingPaymentInFirestore({
          uid: currentUser.uid,
          paymentId: cleanPaymentId,
          deviceId
        }).catch(() => {});
      }
      return {
        ok: false,
        pendingVerification: true,
        paymentId: cleanPaymentId,
        message:
          payload.message ||
          `Payment ID ${cleanPaymentId} submitted for verification. Premium activates once your payment is confirmed.`
      };
    }

    return {
      ok: false,
      error:
        payload?.error ||
        'Payment could not be verified yet. Please finish your Razorpay payment and try again.'
    };
  }

  const value = useMemo(
    () => ({
      user: currentUser,
      authReady,
      modalOpen,
      modalMode,
      authNotice,
      googleAuthAvailable: googleAuthDomainState.authorized,
      googleAuthChecked: googleAuthDomainState.checked,
      recheckGoogleAuthDomain,
      setModalMode,
      openAuthModal,
      closeAuthModal,
      signInWithGmail,
      signInWithEmail,
      signUpWithEmail,
      logoutUser,
      activateRazorpayForCurrentUser,
      mapFirebaseAuthError
    }),
    [currentUser, authReady, modalOpen, modalMode, authNotice, googleAuthDomainState]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside an AuthProvider');
  }
  return ctx;
}
