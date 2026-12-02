import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  CreditCard,
  ExternalLink,
  Eye,
  EyeOff,
  Loader2,
  LogIn,
  LogOut,
  Mail,
  ShieldCheck,
  User,
  UserPlus,
  X
} from 'lucide-react';
import { useAuth } from './AuthContext.jsx';
import { RAZORPAY_PREMIUM_LINK } from './routes.js';
import {
  buildRazorpayCheckoutUrl,
  clearPendingRazorpayCheckout,
  getPendingRazorpayCheckout,
  getUsageStatus,
  isValidRazorpayPaymentId,
  startRazorpayCheckout
} from './premium.js';

function GmailIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
      className="gmail-svg-icon"
    >
      <path
        fill="#EA4335"
        d="M12 10.2v3.9h5.5c-.24 1.26-.96 2.33-2.04 3.05l3.3 2.56c1.92-1.77 3.03-4.38 3.03-7.47 0-.72-.06-1.41-.19-2.04H12z"
      />
      <path
        fill="#34A853"
        d="M12 22c2.75 0 5.06-.91 6.75-2.47l-3.3-2.56c-.91.61-2.08.98-3.45.98-2.65 0-4.9-1.79-5.7-4.2H2.89v2.64A10 10 0 0 0 12 22z"
      />
      <path
        fill="#FBBC05"
        d="M6.3 13.75A5.98 5.98 0 0 1 5.98 12c0-.61.11-1.2.32-1.75V7.61H2.89A10 10 0 0 0 2 12c0 1.61.39 3.14 1.08 4.39l3.22-2.64z"
      />
      <path
        fill="#4285F4"
        d="M12 6.05c1.5 0 2.84.52 3.9 1.53l2.92-2.92C17.05 3.02 14.75 2 12 2A10 10 0 0 0 2.89 7.61l3.41 2.64c.8-2.41 3.05-4.2 5.7-4.2z"
      />
    </svg>
  );
}

export function RazorpayPaymentSection({
  usage,
  onActivated,
  onError,
  compact = false,
  returnView = 'app'
}) {
  const { user, openAuthModal, activateRazorpayForCurrentUser } = useAuth();
  const [checkoutPending, setCheckoutPending] = useState(() =>
    typeof window !== 'undefined' ? Boolean(getPendingRazorpayCheckout()) : false
  );
  const [paymentIdInput, setPaymentIdInput] = useState('');
  const [activating, setActivating] = useState(false);
  const [localError, setLocalError] = useState('');
  const [pendingNotice, setPendingNotice] = useState('');

  async function handleRazorpayClick(event) {
    setLocalError('');
    setPendingNotice('');
    if (!user?.email) {
      event.preventDefault();
      openAuthModal('signin');
      return;
    }

    const startRes = startRazorpayCheckout({
      email: user.email,
      uid: user.uid,
      returnView
    });

    if (!startRes.ok) {
      event.preventDefault();
      setLocalError(startRes.error || '');
      if (onError) onError(startRes.error);
      return;
    }

    setCheckoutPending(true);
  }

  async function handleConfirmPaymentNow() {
    setLocalError('');
    setPendingNotice('');

    if (!user?.email) {
      openAuthModal('signin');
      return;
    }

    const trimmedPaymentId = paymentIdInput.trim();
    if (!isValidRazorpayPaymentId(trimmedPaymentId)) {
      const msg =
        'Enter your Razorpay Payment ID (starts with pay_, found on your Razorpay receipt/email) after finishing payment.';
      setLocalError(msg);
      if (onError) onError(msg);
      return;
    }

    setActivating(true);
    const res = await activateRazorpayForCurrentUser({
      paymentId: trimmedPaymentId
    });
    setActivating(false);

    if (res.pendingVerification) {
      setCheckoutPending(false);
      setPaymentIdInput('');
      setPendingNotice(
        res.message ||
          `Payment ID ${trimmedPaymentId} submitted for verification. Premium activates once your payment is confirmed.`
      );
      if (onError) onError('');
      return;
    }

    if (!res.ok) {
      setLocalError(res.error || 'Could not verify payment.');
      if (onError) onError(res.error);
      return;
    }

    setCheckoutPending(false);
    setPaymentIdInput('');
    setLocalError('');
    if (onActivated) {
      onActivated(
        `Razorpay payment verified! Premium is now active for ${user.email} on this device only.`
      );
    }
  }

  if (usage?.deviceConflict) {
    return (
      <div className="razorpay-device-conflict" role="alert">
        <div className="conflict-head">
          <AlertTriangle size={18} />
          <strong>Single-Device Limit Reached</strong>
        </div>
        <p>
          Premium for <strong>{usage.boundEmail}</strong> is already locked to another device (
          <code>{usage.boundDeviceId}</code>). Only one device can use Premium with this email at
          the same time.
        </p>
      </div>
    );
  }

  if (usage?.premiumActive) {
    return (
      <div className="razorpay-active-badge" role="status">
        <CheckCircle2 size={17} />
        <div>
          <strong>
            Premium Active {usage.boundEmail ? `for ${usage.boundEmail}` : 'on this device'}
          </strong>
          <span>Unlimited access active for 28 days</span>
        </div>
      </div>
    );
  }

  const isEmbeddedIframe =
    typeof window !== 'undefined' && window.self !== window.top;
  const returnPath = returnView === 'chat' ? '/learnito-ai-chat' : '/';
  const returnUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}${returnPath}`
      : '';
  const checkoutHref = user?.email
    ? buildRazorpayCheckoutUrl(user.email, returnUrl)
    : RAZORPAY_PREMIUM_LINK;
  const activePendingSubmission = usage?.pendingVerification;

  return (
    <div className={compact ? 'razorpay-payment-box compact' : 'razorpay-payment-box'}>
      <div className="razorpay-box-header">
        <span className="razorpay-method-tag">
          <CreditCard size={14} />
          Online Payment (Razorpay)
        </span>
      </div>

      {usage?.requiresLoginForEmail && !user?.email && (
        <p className="razorpay-login-required-note" role="status">
          Premium on this device is linked to <strong>{usage.requiresLoginForEmail}</strong>. Sign
          in with that email to use Premium.
        </p>
      )}

      {user?.email && (
        <div className="razorpay-account-pill">
          <ShieldCheck size={15} />
          <span>
            Paying as <strong>{user.email}</strong>
          </span>
        </div>
      )}

      <a
        href={checkoutHref}
        target={isEmbeddedIframe ? '_blank' : '_self'}
        rel={isEmbeddedIframe ? 'noreferrer' : undefined}
        className="razorpay-pay-button"
        onClick={handleRazorpayClick}
        aria-label="Pay with Razorpay to unlock Premium"
      >
        <CreditCard size={17} />
        <span>Pay with Razorpay</span>
        <ExternalLink size={15} />
      </a>

      {(pendingNotice || activePendingSubmission) && (
        <p className="razorpay-login-required-note" role="status">
          {pendingNotice ||
            `Payment ID ${activePendingSubmission.paymentId} is submitted and awaiting verification. Premium unlocks on this device as soon as payment is confirmed.`}
        </p>
      )}

      {user?.email && (
        <div className="razorpay-pending-card" role="region" aria-label="Razorpay payment verification">
          <p className="razorpay-pending-title">
            {checkoutPending
              ? 'Finish your payment on Razorpay, then enter your Razorpay Payment ID (starts with pay_) from your receipt to verify and unlock Premium:'
              : 'Already finished your Razorpay payment? Enter your Razorpay Payment ID (starts with pay_) to verify:'}
          </p>
          <div className="razorpay-pending-controls">
            <input
              type="text"
              value={paymentIdInput}
              onChange={(event) => {
                setPaymentIdInput(event.target.value);
                if (localError) setLocalError('');
              }}
              placeholder="Enter Razorpay Payment ID (pay_...)"
              aria-label="Razorpay Payment ID"
            />
            <button
              type="button"
              className="razorpay-confirm-btn"
              onClick={handleConfirmPaymentNow}
              disabled={activating}
            >
              {activating ? <Loader2 size={15} className="spin" /> : <CheckCircle2 size={15} />}
              <span>Verify Payment &amp; Unlock</span>
            </button>
          </div>
          {localError && (
            <p className="limit-alert" role="alert">
              {localError}
            </p>
          )}
          {checkoutPending && (
            <button
              type="button"
              className="razorpay-cancel-pending"
              onClick={() => {
                clearPendingRazorpayCheckout();
                setCheckoutPending(false);
                setLocalError('');
              }}
            >
              Cancel checkout
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export function AuthTopbarControls() {
  const { user, openAuthModal, logoutUser } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const [usage, setUsage] = useState(() =>
    typeof window !== 'undefined' ? getUsageStatus() : { premiumActive: false }
  );
  const menuRef = useRef(null);

  useEffect(() => {
    function refreshUsage() {
      setUsage(getUsageStatus());
    }
    window.addEventListener('learnito-premium-updated', refreshUsage);
    return () => window.removeEventListener('learnito-premium-updated', refreshUsage);
  }, []);

  useEffect(() => {
    if (!menuOpen) return undefined;

    function handleOutsideClick(event) {
      if (menuRef.current && !menuRef.current.contains(event.target)) {
        setMenuOpen(false);
      }
    }

    function handleKeyDown(event) {
      if (event.key === 'Escape') {
        setMenuOpen(false);
      }
    }

    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [menuOpen]);

  const initial = user
    ? (user.displayName || user.email || 'U').trim().charAt(0).toUpperCase()
    : '';

  return (
    <div className="profile-menu-container" ref={menuRef}>
      <button
        type="button"
        className={menuOpen ? 'profile-icon-trigger open' : 'profile-icon-trigger'}
        onClick={() => setMenuOpen((prev) => !prev)}
        aria-haspopup="menu"
        aria-expanded={menuOpen}
        aria-label={user ? `Account profile menu for ${user.displayName}` : 'Open account profile menu'}
        title={user ? `${user.displayName} (${user.email})` : 'Account'}
      >
        {user ? (
          user.photoURL ? (
            <img
              src={user.photoURL}
              alt={user.displayName}
              className="profile-trigger-avatar"
              referrerPolicy="no-referrer"
            />
          ) : (
            <span className="profile-trigger-initial" aria-hidden="true">
              {initial}
            </span>
          )
        ) : (
          <span className="profile-trigger-guest" aria-hidden="true">
            <User size={19} />
          </span>
        )}
        <ChevronDown size={14} className="profile-trigger-chevron" aria-hidden="true" />
      </button>

      {menuOpen && (
        <div className="profile-dropdown-card" role="menu" aria-label="Account profile menu">
          {user ? (
            <>
              <div className="profile-dropdown-header">
                {user.photoURL ? (
                  <img
                    src={user.photoURL}
                    alt={user.displayName}
                    className="profile-dropdown-avatar"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <span className="profile-dropdown-initial" aria-hidden="true">
                    {initial}
                  </span>
                )}
                <div className="profile-dropdown-identity">
                  <strong>{user.displayName}</strong>
                  <span>{user.email}</span>
                  <span className="profile-provider-badge">
                    <ShieldCheck size={12} />
                    {usage?.premiumActive
                      ? 'Premium Active'
                      : user.provider === 'google.com'
                        ? 'Google Account'
                        : 'Email Account'}
                  </span>
                </div>
              </div>

              <div className="profile-dropdown-divider" />

              <button
                type="button"
                role="menuitem"
                className="profile-dropdown-item danger"
                onClick={async () => {
                  setMenuOpen(false);
                  await logoutUser();
                }}
              >
                <LogOut size={16} />
                <span>Log out</span>
              </button>
            </>
          ) : (
            <>
              <div className="profile-dropdown-header guest">
                <span className="profile-dropdown-initial guest" aria-hidden="true">
                  <User size={20} />
                </span>
                <div className="profile-dropdown-identity">
                  <strong>Welcome to Learnito AI</strong>
                  <span>Sign in with Google or email</span>
                </div>
              </div>

              <div className="profile-dropdown-divider" />

              <button
                type="button"
                role="menuitem"
                className="profile-dropdown-item primary"
                onClick={() => {
                  setMenuOpen(false);
                  openAuthModal('signin');
                }}
              >
                <LogIn size={16} />
                <span>Sign In</span>
              </button>

              <button
                type="button"
                role="menuitem"
                className="profile-dropdown-item"
                onClick={() => {
                  setMenuOpen(false);
                  openAuthModal('signup');
                }}
              >
                <UserPlus size={16} />
                <span>Sign Up</span>
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}

export function AuthModal() {
  const {
    modalOpen,
    modalMode,
    authNotice,
    setModalMode,
    closeAuthModal,
    signInWithGmail,
    signInWithEmail,
    signUpWithEmail,
    mapFirebaseAuthError
  } = useAuth();

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [googleNotice, setGoogleNotice] = useState('');
  const [suggestSignUp, setSuggestSignUp] = useState(false);
  const [busy, setBusy] = useState(false);
  const emailInputRef = useRef(null);

  useEffect(() => {
    setError('');
    setSuggestSignUp(false);
  }, [modalMode, modalOpen]);

  useEffect(() => {
    if (!modalOpen) {
      setGoogleNotice('');
      setShowPassword(false);
      return undefined;
    }
    function onKeyDown(event) {
      if (event.key === 'Escape') {
        closeAuthModal();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [modalOpen, closeAuthModal]);

  if (!modalOpen) return null;

  const isSignUp = modalMode === 'signup';

  async function handleGoogleClick() {
    setError('');
    setGoogleNotice('');
    setSuggestSignUp(false);
    setBusy(true);
    try {
      await signInWithGmail();
    } catch (err) {
      if (String(err?.code || '') === 'auth/unauthorized-domain') {
        setGoogleNotice(
          'Google sign-in is being activated on this domain. Use Email & Password below to sign in right away.'
        );
        window.setTimeout(() => {
          emailInputRef.current?.focus();
        }, 50);
      } else {
        setError(mapFirebaseAuthError(err));
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleFormSubmit(event) {
    event.preventDefault();
    setError('');
    setGoogleNotice('');
    setSuggestSignUp(false);
    setBusy(true);
    try {
      if (isSignUp) {
        await signUpWithEmail({ name, email, password });
      } else {
        await signInWithEmail({ email, password });
      }
      setName('');
      setEmail('');
      setPassword('');
      setShowPassword(false);
    } catch (err) {
      const msg = err?.message || 'Could not complete authentication.';
      setError(msg);
      if (!isSignUp && /sign up/i.test(msg)) {
        setSuggestSignUp(true);
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="auth-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-heading"
      onClick={(e) => {
        if (e.target === e.currentTarget) closeAuthModal();
      }}
    >
      <div className="auth-modal-card">
        <div className="auth-modal-header">
          <div>
            <p className="eyebrow">Learnito Account</p>
            <h2 id="auth-modal-heading">
              {isSignUp ? 'Create your account' : 'Sign in to Learnito AI'}
            </h2>
          </div>
          <button
            type="button"
            className="auth-modal-close"
            onClick={closeAuthModal}
            aria-label="Close authentication modal"
          >
            <X size={18} />
          </button>
        </div>

        {authNotice && (
          <p className="auth-info-notice" role="status">
            {authNotice}
          </p>
        )}

        <div className="auth-mode-tabs" role="tablist" aria-label="Sign In or Sign Up">
          <button
            type="button"
            role="tab"
            aria-selected={!isSignUp}
            className={!isSignUp ? 'auth-tab active' : 'auth-tab'}
            onClick={() => setModalMode('signin')}
          >
            Sign In
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={isSignUp}
            className={isSignUp ? 'auth-tab active' : 'auth-tab'}
            onClick={() => setModalMode('signup')}
          >
            Sign Up
          </button>
        </div>

        <button
          type="button"
          className="auth-gmail-button"
          onClick={handleGoogleClick}
          disabled={busy}
        >
          {busy ? <Loader2 size={18} className="spin" /> : <GmailIcon />}
          <span>{isSignUp ? 'Sign up with Google' : 'Continue with Google'}</span>
        </button>

        {googleNotice && (
          <p className="auth-info-notice auth-google-notice" role="status">
            {googleNotice}
          </p>
        )}

        <div className="auth-divider">
          <span>or {isSignUp ? 'sign up with email' : 'continue with email'}</span>
        </div>

        <form className="auth-form" onSubmit={handleFormSubmit} noValidate>
          {isSignUp && (
            <div className="auth-field">
              <label htmlFor="auth-full-name">Full name</label>
              <input
                id="auth-full-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Enter your full name"
                maxLength={100}
                autoComplete="name"
                required
              />
            </div>
          )}

          <div className="auth-field">
            <label htmlFor="auth-email-input">Email address</label>
            <input
              ref={emailInputRef}
              id="auth-email-input"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@gmail.com"
              maxLength={254}
              autoComplete="email"
              required
            />
          </div>

          <div className="auth-field">
            <label htmlFor="auth-password-input">Password</label>
            <div className="auth-password-wrap">
              <input
                id="auth-password-input"
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={isSignUp ? 'Create a password (min 6 chars)' : 'Enter your password'}
                autoComplete={isSignUp ? 'new-password' : 'current-password'}
                required
              />
              <button
                type="button"
                className="auth-password-toggle"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
              </button>
            </div>
          </div>

          {error && (
            <div className="auth-error-msg" role="alert">
              <span>{error}</span>
              {suggestSignUp && (
                <button
                  type="button"
                  className="auth-inline-action"
                  onClick={() => setModalMode('signup')}
                >
                  Create account now
                </button>
              )}
            </div>
          )}

          <button type="submit" className="auth-submit-btn" disabled={busy}>
            {busy ? (
              <Loader2 size={18} className="spin" />
            ) : isSignUp ? (
              <UserPlus size={18} />
            ) : (
              <Mail size={18} />
            )}
            <span>{isSignUp ? 'Create Account' : 'Sign In'}</span>
          </button>
        </form>

        <p className="auth-switch-copy">
          {isSignUp ? 'Already have an account?' : "Don't have an account yet?"}{' '}
          <button
            type="button"
            className="auth-switch-link"
            onClick={() => setModalMode(isSignUp ? 'signin' : 'signup')}
          >
            {isSignUp ? 'Sign In' : 'Sign Up'}
          </button>
        </p>
      </div>
    </div>
  );
}
