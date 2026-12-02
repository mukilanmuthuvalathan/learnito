import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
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

export function AuthTopbarControls() {
  const { user, openAuthModal, logoutUser } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef(null);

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
                    Email Account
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
                  <span>Sign in with your email</span>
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
    signInWithEmail,
    signUpWithEmail
  } = useAuth();

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [suggestSignUp, setSuggestSignUp] = useState(false);
  const [busy, setBusy] = useState(false);
  const emailInputRef = useRef(null);

  useEffect(() => {
    setError('');
    setSuggestSignUp(false);
  }, [modalMode, modalOpen]);

  useEffect(() => {
    if (!modalOpen) {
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

  async function handleFormSubmit(event) {
    event.preventDefault();
    setError('');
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
              placeholder="you@example.com"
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
