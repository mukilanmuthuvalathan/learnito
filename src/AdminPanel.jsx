import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Copy,
  ExternalLink,
  KeyRound,
  LogOut,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  ShieldOff,
  Smartphone,
  Sparkles,
  UserCheck
} from 'lucide-react';
import { useAuth } from './AuthContext.jsx';
import {
  ADMIN_EMAIL,
  FIREBASE_PROJECT_ID,
  adminManagePaymentEmailLicense,
  adminUpdateUserSubscription,
  auth,
  isAdminEmail,
  isVerifiedCloudPaymentId,
  subscribeToAllUsersForAdmin,
  subscribeToPaymentEmailsForAdmin
} from './firebase';
import {
  FREE_MONTHLY_NOTE_LIMIT,
  createPremiumCode,
  getAdminSnapshot,
  getUsageStatus,
  setPremiumDevice
} from './premium.js';
import {
  RAZORPAY_PREMIUM_LINK,
  SUPPORT_EMAIL,
  SUPPORT_MAIL_LINK,
  WHATSAPP_PREMIUM_LINK
} from './routes.js';

const ADMIN_PASSWORD = 'Mukilan@2009';
const ADMIN_SESSION_KEY = 'learnito_admin_password';
const LOGO_UI_SRC = `${import.meta.env.BASE_URL}learnito-logo-small.png`;

function isUserPremiumActive(user) {
  if (!user?.premiumActive) return false;
  if (!isVerifiedCloudPaymentId(user.paymentId, user.paymentMethod)) return false;
  if (!user.premiumExpiresAt) return true;
  const exp = Date.parse(String(user.premiumExpiresAt));
  return Number.isNaN(exp) ? true : exp > Date.now();
}

function isLegacyUnverifiedUser(user) {
  return Boolean(user?.premiumActive) && !isVerifiedCloudPaymentId(user.paymentId, user.paymentMethod);
}

function formatShortDate(isoOrTimestamp) {
  if (!isoOrTimestamp) return '—';
  let date;
  if (typeof isoOrTimestamp === 'object' && typeof isoOrTimestamp.toDate === 'function') {
    date = isoOrTimestamp.toDate();
  } else {
    date = new Date(isoOrTimestamp);
  }
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric'
  });
}

function getInitials(name, email) {
  const source = String(name || email || 'U').trim();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

async function copyText(text) {
  if (!text) return false;
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', 'true');
    textarea.style.position = 'fixed';
    textarea.style.left = '-9999px';
    document.body.appendChild(textarea);
    textarea.select();
    document.execCommand('copy');
    document.body.removeChild(textarea);
    return true;
  } catch {
    return false;
  }
}

export default function AdminPanel({ onBack, onNavigate, onUsageChange }) {
  const {
    user: authUser,
    googleAuthAvailable,
    recheckGoogleAuthDomain,
    signInWithGmail,
    logoutUser,
    mapFirebaseAuthError
  } = useAuth();

  const isVerifiedAdminGmail = Boolean(
    auth.currentUser &&
      auth.currentUser.emailVerified &&
      isAdminEmail(auth.currentUser.email) &&
      isAdminEmail(authUser?.email)
  );

  const [password, setPassword] = useState(() => sessionStorage.getItem(ADMIN_SESSION_KEY) || '');
  const [passwordAuthorized, setPasswordAuthorized] = useState(
    () => sessionStorage.getItem(ADMIN_SESSION_KEY) === ADMIN_PASSWORD
  );
  const [activeTab, setActiveTab] = useState('accounts'); // 'accounts' | 'devices' | 'platform'
  const [snapshot, setSnapshot] = useState(getAdminSnapshot);

  // Cloud Firestore user directory & Razorpay payment-email licenses state
  const [cloudUsers, setCloudUsers] = useState([]);
  const [paymentLicenses, setPaymentLicenses] = useState([]);
  const [cloudLoading, setCloudLoading] = useState(false);
  const [cloudError, setCloudError] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'premium' | 'free' | 'razorpay' | 'unbound'
  const [busyUid, setBusyUid] = useState('');
  const [gmailSigningIn, setGmailSigningIn] = useState(false);

  // Device ID code generator state
  const [deviceId, setDeviceId] = useState('');
  const [generatedDeviceCode, setGeneratedDeviceCode] = useState('');
  const [generatedActivationLink, setGeneratedActivationLink] = useState('');
  const [copiedId, setCopiedId] = useState('');

  // Feedback alerts
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [needsDomainAllowlist, setNeedsDomainAllowlist] = useState(false);
  const [recheckingDomain, setRecheckingDomain] = useState(false);

  const authorized = passwordAuthorized || isVerifiedAdminGmail;
  const currentHost = typeof window !== 'undefined' ? window.location.hostname : 'learnitoai.vercel.app';
  const firebaseAuthSettingsUrl = `https://console.firebase.google.com/project/${FIREBASE_PROJECT_ID}/authentication/settings`;
  const showDomainSetupGuide = needsDomainAllowlist || !googleAuthAvailable;

  useEffect(() => {
    if (!authorized || !isVerifiedAdminGmail) {
      setCloudUsers([]);
      setPaymentLicenses([]);
      setCloudLoading(false);
      return undefined;
    }

    setCloudLoading(true);
    setCloudError('');
    const unsubscribeUsers = subscribeToAllUsersForAdmin(
      (users) => {
        setCloudUsers(users);
        setCloudLoading(false);
      },
      (err) => {
        setCloudLoading(false);
        setCloudError(err?.message || 'Could not load cloud user accounts from Firestore.');
      }
    );

    const unsubscribeLicenses = subscribeToPaymentEmailsForAdmin(
      (records) => {
        setPaymentLicenses(records);
      },
      () => {
        // Ignore non-fatal subscription error
      }
    );

    return () => {
      unsubscribeUsers();
      unsubscribeLicenses();
    };
  }, [authorized, isVerifiedAdminGmail]);

  const metrics = useMemo(() => {
    const activeCloudPremium = cloudUsers.filter(isUserPremiumActive);
    const activePaymentLicenses = paymentLicenses.filter((rec) => rec.status === 'verified');
    const pendingPaymentLicenses = paymentLicenses.filter((rec) => rec.status === 'pending');
    const pendingPayments = cloudUsers.filter((u) => Boolean(u.pendingPaymentId));
    const razorpayPremium = activeCloudPremium.filter((u) => u.paymentMethod === 'razorpay');
    const localPremiumDevices = snapshot.devices.filter((d) => d.premiumActive).length;
    const localMonthlyNotes = snapshot.usage.reduce((sum, row) => sum + row.count, 0);

    return {
      totalUsers: cloudUsers.length,
      activePremium: isVerifiedAdminGmail
        ? activeCloudPremium.length + activePaymentLicenses.length
        : localPremiumDevices,
      pendingCount: pendingPayments.length + pendingPaymentLicenses.length,
      razorpayCount: razorpayPremium.length + activePaymentLicenses.length,
      codesCount: snapshot.codes.length,
      localDevicesCount: snapshot.devices.length,
      localMonthlyNotes
    };
  }, [cloudUsers, paymentLicenses, isVerifiedAdminGmail, snapshot]);

  const filteredUsers = useMemo(() => {
    const queryText = searchQuery.trim().toLowerCase();
    return cloudUsers.filter((item) => {
      const active = isUserPremiumActive(item);
      if (statusFilter === 'pending' && !item.pendingPaymentId) return false;
      if (statusFilter === 'premium' && !active) return false;
      if (statusFilter === 'free' && active) return false;
      if (statusFilter === 'razorpay' && !(active && item.paymentMethod === 'razorpay')) return false;
      if (statusFilter === 'unbound' && !(active && item.activeDeviceId === 'unbound')) return false;

      if (!queryText) return true;
      return (
        item.displayName.toLowerCase().includes(queryText) ||
        item.email.toLowerCase().includes(queryText) ||
        item.paymentId.toLowerCase().includes(queryText) ||
        item.pendingPaymentId.toLowerCase().includes(queryText) ||
        item.activeDeviceId.toLowerCase().includes(queryText)
      );
    });
  }, [cloudUsers, searchQuery, statusFilter]);

  function refreshLocalSnapshot() {
    const nextSnapshot = getAdminSnapshot();
    setSnapshot(nextSnapshot);
    onUsageChange(getUsageStatus());
  }

  function handlePasswordLogin(event) {
    event.preventDefault();
    setError('');
    setMessage('');

    if (password !== ADMIN_PASSWORD) {
      setError('Incorrect admin password.');
      return;
    }

    sessionStorage.setItem(ADMIN_SESSION_KEY, password);
    setPasswordAuthorized(true);
    refreshLocalSnapshot();
  }

  async function handleRecheckDomain() {
    setRecheckingDomain(true);
    setError('');
    setMessage('');
    try {
      const status = await recheckGoogleAuthDomain();
      if (status.authorized) {
        setNeedsDomainAllowlist(false);
        setMessage(`"${currentHost}" is now authorized in Firebase! You can sign in with Admin Gmail.`);
      } else {
        setNeedsDomainAllowlist(true);
        setMessage(
          `"${currentHost}" is not listed under Firebase Authorized domains yet. Add it in Firebase Console, then click Re-check Domain.`
        );
      }
    } finally {
      setRecheckingDomain(false);
    }
  }

  async function handleAdminGmailSignIn() {
    setError('');
    setMessage('');
    setNeedsDomainAllowlist(false);
    setGmailSigningIn(true);
    try {
      const signedInUser = await signInWithGmail();
      if (!signedInUser || !isAdminEmail(signedInUser.email)) {
        setError(
          `Signed in as ${signedInUser?.email || 'another account'}. Please sign in with the Learnito AI admin Gmail (${ADMIN_EMAIL}) to access live cloud accounts.`
        );
      } else {
        setMessage(`Connected to Learnito AI Cloud as ${signedInUser.email}.`);
        refreshLocalSnapshot();
      }
    } catch (err) {
      if (String(err?.code || '') === 'auth/unauthorized-domain') {
        setNeedsDomainAllowlist(true);
      }
      setError(mapFirebaseAuthError ? mapFirebaseAuthError(err) : err?.message || 'Admin Gmail sign-in failed.');
    } finally {
      setGmailSigningIn(false);
    }
  }

  async function handleLogout() {
    sessionStorage.removeItem(ADMIN_SESSION_KEY);
    setPasswordAuthorized(false);
    setPassword('');
    setMessage('');
    setError('');
    if (isVerifiedAdminGmail) {
      await logoutUser().catch(() => {});
    }
  }

  async function handleCloudAction(targetUser, action) {
    setBusyUid(`${targetUser.uid}:${action}`);
    setError('');
    setMessage('');
    try {
      const res = await adminUpdateUserSubscription(targetUser, action);
      if (!res.ok) {
        setError(res.error || 'Could not update this user subscription.');
      } else {
        const labels = {
          grant_28d: `Verified and granted 28-day Premium to ${targetUser.email}.`,
          extend_28d: `Extended Premium by +28 days for ${targetUser.email}.`,
          reset_device: `Reset single-device lock for ${targetUser.email}. Their next login will bind automatically to their new device.`,
          revoke: `Revoked Premium access for ${targetUser.email}.`,
          reject_pending: `Cleared pending payment submission for ${targetUser.email}.`
        };
        setMessage(labels[action] || `Updated subscription for ${targetUser.email}.`);
      }
    } catch (err) {
      setError(err?.message || 'Could not update user subscription in Firestore.');
    } finally {
      setBusyUid('');
    }
  }

  async function handlePaymentLicenseAction(record, action) {
    setBusyUid(`${record.paymentId}:${action}`);
    setError('');
    setMessage('');
    try {
      const res = await adminManagePaymentEmailLicense(record, action);
      if (!res.ok) {
        setError(res.error || 'Could not update payment license.');
      } else {
        setMessage(
          action === 'approve'
            ? `Approved & locked ${record.email} (${record.paymentId}) to device ${record.activeDeviceId}.`
            : `Revoked single-device lock for ${record.email} (${record.paymentId}).`
        );
      }
    } catch (err) {
      setError(err?.message || 'Could not update payment email license.');
    } finally {
      setBusyUid('');
    }
  }

  async function handleCopyValue(id, value) {
    const ok = await copyText(value);
    if (ok) {
      setCopiedId(id);
      window.setTimeout(() => setCopiedId(''), 1600);
    }
  }

  function handleCreateCode() {
    const targetDeviceId =
      deviceId.trim() || (snapshot.devices.length === 1 ? snapshot.devices[0].deviceId : '');
    const result = createPremiumCode(targetDeviceId);

    if (!result.ok) {
      setMessage('');
      setGeneratedDeviceCode('');
      setGeneratedActivationLink('');
      setError(result.error);
      return;
    }

    const activationLink = `${window.location.origin}/?premiumDevice=${encodeURIComponent(
      targetDeviceId
    )}&premiumKey=${encodeURIComponent(result.code.code)}`;
    setGeneratedDeviceCode(result.code.code);
    setGeneratedActivationLink(activationLink);
    setMessage('One-device Premium code created. It works only on the matching Device ID.');
    setError('');
    refreshLocalSnapshot();
  }

  async function handleUpdateLocalDevice(active) {
    const targetDeviceId =
      deviceId.trim() || (snapshot.devices.length === 1 ? snapshot.devices[0].deviceId : '');

    if (!targetDeviceId) {
      setMessage('');
      setGeneratedDeviceCode('');
      setError('Device ID is required.');
      return;
    }

    if (active) {
      const result = createPremiumCode(targetDeviceId);
      if (!result.ok) {
        setMessage('');
        setGeneratedDeviceCode('');
        setGeneratedActivationLink('');
        setError(result.error);
        return;
      }

      const code = result.code.code;
      const activationLink = `${window.location.origin}/?premiumDevice=${encodeURIComponent(
        targetDeviceId
      )}&premiumKey=${encodeURIComponent(code)}`;
      setGeneratedDeviceCode(code);
      setGeneratedActivationLink(activationLink);
      setError('');
      const copied = await copyText(activationLink);
      setMessage(
        copied
          ? 'One-device activation link created and copied to clipboard.'
          : 'One-device activation link created. Copy and send it to the user.'
      );
      refreshLocalSnapshot();
      return;
    }

    const result = setPremiumDevice(targetDeviceId, false);
    if (!result.ok) {
      setMessage('');
      setGeneratedDeviceCode('');
      setError(result.error);
      return;
    }

    setError('');
    setGeneratedDeviceCode('');
    setGeneratedActivationLink('');
    setMessage('Local browser device deactivated.');
    refreshLocalSnapshot();
  }

  function navigateToView(targetView) {
    if (typeof onNavigate === 'function') {
      onNavigate(targetView);
    } else if (typeof onBack === 'function') {
      onBack();
    }
  }

  if (!authorized) {
    return (
      <main className="admin-page admin-login-page">
        <section className="admin-login-card">
          <div className="admin-login-brand">
            <img
              src={LOGO_UI_SRC}
              alt="Learnito AI logo"
              width="56"
              height="56"
              decoding="async"
              fetchPriority="high"
            />
            <div>
              <p className="eyebrow">Learnito AI</p>
              <h1>Admin Console</h1>
            </div>
          </div>

          <p className="admin-login-subtitle">
            Sign in to manage Learnito AI student accounts, 28-day Razorpay Premium subscriptions,
            single-device locks, and activation links.
          </p>

          <button
            type="button"
            className="admin-gmail-button"
            onClick={handleAdminGmailSignIn}
            disabled={gmailSigningIn}
          >
            <UserCheck size={18} />
            {gmailSigningIn ? 'Connecting Google Account...' : 'Sign in with Google'}
          </button>

          <div className="admin-login-divider" role="separator">
            <span>or use admin password</span>
          </div>

          <form onSubmit={handlePasswordLogin} className="admin-login-form">
            <label className="field-label" htmlFor="admin-password">
              Admin password
            </label>
            <input
              id="admin-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              type="password"
              placeholder="Enter admin password"
              autoComplete="current-password"
              required
            />
            <button type="submit" className="admin-primary-btn">
              Unlock Admin Console
            </button>
          </form>

          {error && (
            <p className="limit-alert" role="alert">
              {error}
            </p>
          )}
          {message && (
            <p className="premium-message" role="status" aria-live="polite">
              {message}
            </p>
          )}

          {showDomainSetupGuide && (
            <div className="admin-domain-fix-box">
              <span>
                To enable Gmail sign-in on <code className="admin-mono-inline">{currentHost}</code>,
                add it under Firebase Console → Authentication → Settings → Authorized domains:
              </span>
              <div className="admin-row-actions">
                <button
                  type="button"
                  className="admin-row-btn"
                  onClick={() => handleCopyValue('domain-host', currentHost)}
                >
                  {copiedId === 'domain-host' ? <Check size={14} /> : <Copy size={14} />}
                  {copiedId === 'domain-host' ? 'Copied domain' : `Copy ${currentHost}`}
                </button>
                <a
                  href={firebaseAuthSettingsUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="admin-row-btn primary"
                >
                  <ExternalLink size={14} />
                  Open Firebase Settings
                </a>
                <button
                  type="button"
                  className="admin-row-btn"
                  onClick={handleRecheckDomain}
                  disabled={recheckingDomain}
                >
                  <RefreshCw size={14} />
                  {recheckingDomain ? 'Checking...' : 'Re-check Domain'}
                </button>
              </div>
            </div>
          )}

          <button className="admin-ghost-link" type="button" onClick={onBack}>
            <ArrowLeft size={16} />
            Back to Learnito AI
          </button>
        </section>
      </main>
    );
  }

  return (
    <main className="admin-page">
      <div className="admin-shell">
        <header className="admin-topbar">
          <div className="admin-brand-lockup">
            <img
              src={LOGO_UI_SRC}
              alt="Learnito AI logo"
              width="48"
              height="48"
              decoding="async"
              fetchPriority="high"
            />
            <div className="admin-brand-title">
              <h1>Learnito AI Admin</h1>
              <span className="admin-breadcrumb">
                Console · {isVerifiedAdminGmail ? authUser?.email : 'Local admin session'}
              </span>
            </div>
          </div>

          <nav className="admin-segmented-nav" aria-label="Admin sections">
            <button
              type="button"
              className={activeTab === 'accounts' ? 'admin-tab active' : 'admin-tab'}
              onClick={() => setActiveTab('accounts')}
            >
              Accounts &amp; Premium
            </button>
            <button
              type="button"
              className={activeTab === 'devices' ? 'admin-tab active' : 'admin-tab'}
              onClick={() => setActiveTab('devices')}
            >
              Device Codes
            </button>
            <button
              type="button"
              className={activeTab === 'platform' ? 'admin-tab active' : 'admin-tab'}
              onClick={() => setActiveTab('platform')}
            >
              Platform
            </button>
          </nav>

          <div className="admin-topbar-actions">
            <button className="admin-secondary-btn" type="button" onClick={onBack}>
              <ArrowLeft size={16} />
              Back to app
            </button>
            <button className="admin-secondary-btn" type="button" onClick={handleLogout}>
              <LogOut size={16} />
              Logout
            </button>
          </div>
        </header>

        {(message || error || cloudError) && (
          <div className="admin-feedback">
            <p
              className={error || cloudError ? 'limit-alert' : 'premium-message'}
              role={error || cloudError ? 'alert' : 'status'}
              aria-live="polite"
            >
              {error || cloudError || message}
            </p>
            {needsDomainAllowlist && (
              <div className="admin-domain-fix-box">
                <span>
                  Add <code className="admin-mono-inline">{currentHost}</code> in Firebase Console →
                  Authentication → Settings → Authorized domains:
                </span>
                <div className="admin-row-actions">
                  <button
                    type="button"
                    className="admin-row-btn"
                    onClick={() => handleCopyValue('domain-host', currentHost)}
                  >
                    {copiedId === 'domain-host' ? <Check size={14} /> : <Copy size={14} />}
                    {copiedId === 'domain-host' ? 'Copied domain' : `Copy ${currentHost}`}
                  </button>
                  <a
                    href={firebaseAuthSettingsUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="admin-row-btn primary"
                  >
                    <ExternalLink size={14} />
                    Open Firebase Settings
                  </a>
                </div>
              </div>
            )}
          </div>
        )}

        <section className="admin-stats" aria-label="Learnito AI key metrics">
          <StatCard
            label="Registered Users"
            value={isVerifiedAdminGmail ? metrics.totalUsers : '—'}
            detail={isVerifiedAdminGmail ? 'Synced from Firebase' : 'Connect Admin Gmail'}
          />
          <StatCard
            label="Active Premium"
            value={metrics.activePremium}
            detail="28-day single-device licenses"
          />
          <StatCard
            label="Razorpay Active"
            value={isVerifiedAdminGmail ? metrics.razorpayCount : '—'}
            detail="Instant online checkout"
          />
          <StatCard
            label="Device Codes"
            value={metrics.codesCount}
            detail={`${metrics.localMonthlyNotes} notes this month on browser`}
          />
        </section>

        {activeTab === 'accounts' && (
          <section className="admin-panel-section" aria-label="Learnito AI User Accounts">
            {!isVerifiedAdminGmail ? (
              <div className="admin-cloud-connect">
                <div>
                  <h2>Connect Google Admin for live user management</h2>
                  <p className="muted">
                    Sign in with <strong>{ADMIN_EMAIL}</strong> via Google Login to view registered
                    Learnito AI accounts, verify Razorpay payments, grant or extend 28-day Premium,
                    and reset single-device locks in real time.
                  </p>
                </div>
                <div className="admin-row-actions">
                  <button
                    type="button"
                    className="admin-primary-btn"
                    onClick={handleAdminGmailSignIn}
                    disabled={gmailSigningIn}
                  >
                    <UserCheck size={17} />
                    {gmailSigningIn ? 'Connecting...' : 'Sign in with Google'}
                  </button>
                  {!googleAuthAvailable && (
                    <a
                      href={firebaseAuthSettingsUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="admin-row-btn"
                    >
                      <ExternalLink size={14} />
                      Authorize {currentHost}
                    </a>
                  )}
                </div>
              </div>
            ) : (
              <>
                <div className="admin-toolbar">
                  <div className="admin-search-wrap">
                    <Search size={16} aria-hidden="true" />
                    <input
                      type="search"
                      aria-label="Search Learnito AI users"
                      placeholder="Search by name, email, payment ID, or device ID..."
                      value={searchQuery}
                      onChange={(event) => setSearchQuery(event.target.value)}
                    />
                  </div>

                  <div className="admin-filter-group" role="group" aria-label="Filter accounts">
                    {[
                      { id: 'all', label: 'All' },
                      {
                        id: 'pending',
                        label: metrics.pendingCount ? `Pending (${metrics.pendingCount})` : 'Pending'
                      },
                      { id: 'premium', label: 'Premium' },
                      { id: 'free', label: 'Free' },
                      { id: 'razorpay', label: 'Razorpay' },
                      { id: 'unbound', label: 'Unbound' }
                    ].map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        className={statusFilter === item.id ? 'admin-filter-btn active' : 'admin-filter-btn'}
                        onClick={() => setStatusFilter(item.id)}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                </div>

                {cloudLoading ? (
                  <div className="admin-empty-state">
                    <p className="muted">Loading Learnito AI user accounts...</p>
                  </div>
                ) : filteredUsers.length === 0 ? (
                  <div className="admin-empty-state">
                    <h3>No matching accounts found</h3>
                    <p className="muted">
                      {cloudUsers.length === 0
                        ? 'Registered Gmail and email accounts will appear here automatically once users sign in to Learnito AI.'
                        : 'Try clearing your search or switching the account filter.'}
                    </p>
                    {(searchQuery || statusFilter !== 'all') && (
                      <button
                        type="button"
                        className="admin-secondary-btn"
                        onClick={() => {
                          setSearchQuery('');
                          setStatusFilter('all');
                        }}
                      >
                        Reset filters
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="admin-table-wrap">
                    <table className="admin-users-table">
                      <thead>
                        <tr>
                          <th>User</th>
                          <th>Plan Status</th>
                          <th>Payment &amp; Device Lock</th>
                          <th className="admin-th-actions">Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredUsers.map((account) => {
                          const active = isUserPremiumActive(account);
                          const legacyUnverified = isLegacyUnverifiedUser(account);
                          const isUnbound = active && account.activeDeviceId === 'unbound';
                          const isRowBusy = busyUid.startsWith(`${account.uid}:`);

                          return (
                            <tr key={account.uid}>
                              <td>
                                <div className="admin-user-cell">
                                  {account.photoURL ? (
                                    <img
                                      src={account.photoURL}
                                      alt={account.displayName}
                                      className="admin-user-avatar"
                                      referrerPolicy="no-referrer"
                                    />
                                  ) : (
                                    <span className="admin-user-initials" aria-hidden="true">
                                      {getInitials(account.displayName, account.email)}
                                    </span>
                                  )}
                                  <div className="admin-user-identity">
                                    <strong>{account.displayName}</strong>
                                    <span className="admin-user-meta">
                                      {account.email} · {account.provider === 'google.com' ? 'Gmail' : 'Email'}
                                    </span>
                                  </div>
                                </div>
                              </td>
                              <td>
                                <div className="admin-status-cell">
                                  <strong
                                    className={
                                      active
                                        ? 'status-text-active'
                                        : account.pendingPaymentId || legacyUnverified
                                          ? 'status-text-warn'
                                          : 'status-text-free'
                                    }
                                  >
                                    {active
                                      ? 'Premium active'
                                      : legacyUnverified
                                        ? 'Free (unverified legacy)'
                                        : account.pendingPaymentId
                                          ? 'Pending payment check'
                                          : 'Free plan'}
                                  </strong>
                                  <span className="admin-user-meta tabular-nums">
                                    {active
                                      ? `Expires ${formatShortDate(account.premiumExpiresAt)}`
                                      : legacyUnverified
                                        ? 'Old unverified flag blocked'
                                        : account.pendingPaymentId
                                          ? `Submitted ${formatShortDate(account.pendingPaymentAt)}`
                                          : `Updated ${formatShortDate(account.updatedAt)}`}
                                  </span>
                                </div>
                              </td>
                              <td>
                                <div className="admin-device-cell">
                                  <span className="admin-user-meta">
                                    {account.paymentMethod === 'razorpay'
                                      ? 'Razorpay'
                                      : account.paymentMethod === 'whatsapp'
                                        ? 'WhatsApp / Code'
                                        : account.pendingPaymentId
                                          ? `Pending Razorpay · ${account.pendingPaymentId}`
                                          : 'No payment'}
                                    {account.paymentId ? ` · ${account.paymentId}` : ''}
                                  </span>
                                  {active ? (
                                    isUnbound ? (
                                      <span className="status-text-warn">
                                        Device lock reset — binds on next login
                                      </span>
                                    ) : (
                                      <button
                                        type="button"
                                        className="admin-copy-mono"
                                        onClick={() => handleCopyValue(account.uid, account.activeDeviceId)}
                                        title="Click to copy bound Device ID"
                                      >
                                        <Smartphone size={13} />
                                        <span>{account.activeDeviceId}</span>
                                        {copiedId === account.uid ? <Check size={13} /> : <Copy size={13} />}
                                      </button>
                                    )
                                  ) : account.pendingDeviceId ? (
                                    <span className="admin-user-meta">
                                      Device {account.pendingDeviceId}
                                    </span>
                                  ) : (
                                    <span className="admin-user-meta">No bound device</span>
                                  )}
                                </div>
                              </td>
                              <td className="admin-td-actions">
                                <div className="admin-row-actions">
                                  {!active ? (
                                    <>
                                      <button
                                        type="button"
                                        className="admin-row-btn primary"
                                        disabled={isRowBusy}
                                        onClick={() => handleCloudAction(account, 'grant_28d')}
                                      >
                                        <ShieldCheck size={14} />
                                        {account.pendingPaymentId ? 'Approve & Grant 28d' : 'Grant 28d'}
                                      </button>
                                      {(account.pendingPaymentId || legacyUnverified) && (
                                        <button
                                          type="button"
                                          className="admin-row-btn danger"
                                          disabled={isRowBusy}
                                          onClick={() =>
                                            handleCloudAction(
                                              account,
                                              legacyUnverified ? 'revoke' : 'reject_pending'
                                            )
                                          }
                                        >
                                          <ShieldOff size={14} />
                                          {legacyUnverified ? 'Clear Legacy' : 'Reject'}
                                        </button>
                                      )}
                                    </>
                                  ) : (
                                    <>
                                      <button
                                        type="button"
                                        className="admin-row-btn"
                                        disabled={isRowBusy}
                                        onClick={() => handleCloudAction(account, 'extend_28d')}
                                      >
                                        <Sparkles size={14} />
                                        +28d
                                      </button>
                                      {!isUnbound && (
                                        <button
                                          type="button"
                                          className="admin-row-btn"
                                          disabled={isRowBusy}
                                          onClick={() => handleCloudAction(account, 'reset_device')}
                                        >
                                          <RotateCcw size={14} />
                                          Reset Device
                                        </button>
                                      )}
                                      <button
                                        type="button"
                                        className="admin-row-btn danger"
                                        disabled={isRowBusy}
                                        onClick={() => handleCloudAction(account, 'revoke')}
                                      >
                                        <ShieldOff size={14} />
                                        Revoke
                                      </button>
                                    </>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}

                <div className="admin-card-clean admin-payment-licenses-card">
                  <div className="admin-payment-licenses-head">
                    <div>
                      <h2>Razorpay Payment Emails &amp; Single-Device Locks</h2>
                      <p className="muted">
                        Saved payer emails from {RAZORPAY_PREMIUM_LINK}. Each verified email is
                        strictly locked to one device ID and blocked on all other devices.
                      </p>
                    </div>
                  </div>
                  {paymentLicenses.length === 0 ? (
                    <p className="muted">
                      No standalone Razorpay payment email submissions recorded yet.
                    </p>
                  ) : (
                    <div className="admin-table-wrap">
                      <table className="admin-users-table">
                        <thead>
                          <tr>
                            <th>Payer Email</th>
                            <th>Payment ID &amp; Status</th>
                            <th>Locked Device ID</th>
                            <th className="admin-th-actions">Actions</th>
                          </tr>
                        </thead>
                        <tbody>
                          {paymentLicenses.map((license) => {
                            const isBusy = busyUid.startsWith(`${license.paymentId}:`);
                            const isVerified = license.status === 'verified';
                            return (
                              <tr key={license.paymentId}>
                                <td>
                                  <div className="admin-user-identity">
                                    <strong>{license.email || 'Unknown email'}</strong>
                                    <span className="admin-user-meta">
                                      Updated {formatShortDate(license.updatedAt || license.createdAt)}
                                    </span>
                                  </div>
                                </td>
                                <td>
                                  <div className="admin-status-cell">
                                    <strong
                                      className={
                                        isVerified
                                          ? 'status-text-active'
                                          : license.status === 'rejected'
                                            ? 'status-text-free'
                                            : 'status-text-warn'
                                      }
                                    >
                                      {isVerified
                                        ? 'Verified & Locked'
                                        : license.status === 'rejected'
                                          ? 'Revoked'
                                          : 'Pending confirmation'}
                                    </strong>
                                    <span className="admin-user-meta">{license.paymentId}</span>
                                  </div>
                                </td>
                                <td>
                                  <button
                                    type="button"
                                    className="admin-copy-mono"
                                    onClick={() =>
                                      handleCopyValue(`lic-${license.paymentId}`, license.activeDeviceId)
                                    }
                                    title="Click to copy locked Device ID"
                                  >
                                    <Smartphone size={13} />
                                    <span>{license.activeDeviceId}</span>
                                    {copiedId === `lic-${license.paymentId}` ? (
                                      <Check size={13} />
                                    ) : (
                                      <Copy size={13} />
                                    )}
                                  </button>
                                </td>
                                <td className="admin-td-actions">
                                  <div className="admin-row-actions">
                                    {!isVerified ? (
                                      <button
                                        type="button"
                                        className="admin-row-btn primary"
                                        disabled={isBusy}
                                        onClick={() => handlePaymentLicenseAction(license, 'approve')}
                                      >
                                        <ShieldCheck size={14} />
                                        Approve &amp; Lock Device
                                      </button>
                                    ) : null}
                                    {license.status !== 'rejected' && (
                                      <button
                                        type="button"
                                        className="admin-row-btn danger"
                                        disabled={isBusy}
                                        onClick={() => handlePaymentLicenseAction(license, 'revoke')}
                                      >
                                        <ShieldOff size={14} />
                                        Revoke Lock
                                      </button>
                                    )}
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </>
            )}
          </section>
        )}

        {activeTab === 'devices' && (
          <section className="admin-devices-view" aria-label="Device ID Activation Codes">
            <div className="admin-grid">
              <div className="admin-card-clean">
                <div className="admin-card-head">
                  <h2>Generate Device ID Activation Link</h2>
                  <p className="muted">
                    Enter a student&apos;s Device ID to generate a single-device 28-day activation code
                    and direct activation link.
                  </p>
                </div>

                <div className="admin-device-field">
                  <input
                    id="admin-device-id"
                    aria-label="Device ID"
                    value={deviceId}
                    onChange={(event) => setDeviceId(event.target.value)}
                    placeholder="Paste or select Device ID"
                  />
                  <button
                    type="button"
                    className="admin-primary-btn"
                    onClick={() => handleUpdateLocalDevice(true)}
                  >
                    <KeyRound size={16} />
                    Create Link
                  </button>
                  <button
                    type="button"
                    className="admin-secondary-btn"
                    onClick={handleCreateCode}
                  >
                    Code Only
                  </button>
                  <button
                    type="button"
                    className="admin-danger-btn"
                    onClick={() => handleUpdateLocalDevice(false)}
                  >
                    Deactivate
                  </button>
                </div>

                {generatedActivationLink && (
                  <div className="generated-code-box">
                    <div className="generated-code-top">
                      <span>One-device Premium activation</span>
                      <button
                        type="button"
                        className="admin-row-btn"
                        onClick={() => handleCopyValue('gen-link', generatedActivationLink)}
                      >
                        {copiedId === 'gen-link' ? <Check size={14} /> : <Copy size={14} />}
                        {copiedId === 'gen-link' ? 'Copied' : 'Copy link'}
                      </button>
                    </div>
                    {generatedDeviceCode && <code className="admin-mono-code">{generatedDeviceCode}</code>}
                    <strong className="admin-generated-url">{generatedActivationLink}</strong>
                    <small>Works only on the matching Device ID for 28 days.</small>
                  </div>
                )}
              </div>

              <div className="admin-card-clean">
                <div className="admin-card-head">
                  <h2>Local Browser Devices</h2>
                  <p className="muted">
                    Click any device below to populate its Device ID for instant code creation.
                  </p>
                </div>

                <div className="admin-sublist">
                  {snapshot.devices.length === 0 ? (
                    <p className="muted">No local browser devices recorded yet.</p>
                  ) : (
                    snapshot.devices.map((device) => (
                      <button
                        className="code-row selectable-row"
                        key={device.deviceId}
                        type="button"
                        onClick={() => setDeviceId(device.deviceId)}
                        aria-label={`Select device ${device.deviceId}`}
                      >
                        <strong className="admin-mono-inline">{device.deviceId}</strong>
                        <span>
                          {device.premiumActive ? 'Premium active' : 'Free tier'} ·{' '}
                          <span className="tabular-nums">{device.usageCount} notes this month</span>
                        </span>
                      </button>
                    ))
                  )}
                </div>
              </div>
            </div>

            <section className="code-table">
              <div className="admin-table-header-row">
                <h2>Generated Premium Codes</h2>
                <button type="button" className="admin-row-btn" onClick={refreshLocalSnapshot}>
                  <RefreshCw size={14} />
                  Refresh
                </button>
              </div>
              {snapshot.codes.length === 0 ? (
                <p className="muted">No device codes generated in this browser yet.</p>
              ) : (
                snapshot.codes.map((code) => (
                  <article className="code-row admin-code-record" key={code.id}>
                    <div>
                      <strong className="admin-mono-inline">{code.code}</strong>
                      <span>
                        {code.active ? 'Active' : 'Used / Inactive'}
                        {code.deviceId ? ` · Device ${code.deviceId}` : ''}
                      </span>
                    </div>
                    <div className="admin-code-record-right">
                      <small className="tabular-nums">
                        {code.expiresAt ? `Expires ${formatShortDate(code.expiresAt)}` : 'No expiry'}
                      </small>
                      <button
                        type="button"
                        className="admin-row-btn"
                        onClick={() => handleCopyValue(code.id, code.code)}
                      >
                        {copiedId === code.id ? <Check size={14} /> : <Copy size={14} />}
                        {copiedId === code.id ? 'Copied' : 'Copy'}
                      </button>
                    </div>
                  </article>
                ))
              )}
            </section>
          </section>
        )}

        {activeTab === 'platform' && (
          <section className="admin-platform-grid" aria-label="Learnito AI Platform Configuration">
            <article className="admin-card-clean">
              <div className="admin-card-head">
                <h2>Learnito AI Plan Rules</h2>
                <p className="muted">Active limits and subscription terms enforced across the app.</p>
              </div>
              <dl className="admin-kv-list">
                <div>
                  <dt>Free monthly quota</dt>
                  <dd className="tabular-nums">{FREE_MONTHLY_NOTE_LIMIT} study guides / month</dd>
                </div>
                <div>
                  <dt>Premium duration</dt>
                  <dd className="tabular-nums">28 days · Unlimited notes + Learnito AI Chat</dd>
                </div>
                <div>
                  <dt>Device enforcement</dt>
                  <dd>Single active device per email (admin can reset lock)</dd>
                </div>
                <div>
                  <dt>Admin owner email</dt>
                  <dd className="admin-mono-inline">{ADMIN_EMAIL}</dd>
                </div>
                <div>
                  <dt>Support email</dt>
                  <dd>
                    <a href={SUPPORT_MAIL_LINK} className="admin-inline-link">
                      {SUPPORT_EMAIL}
                    </a>
                  </dd>
                </div>
              </dl>
            </article>

            <article className="admin-card-clean">
              <div className="admin-card-head">
                <h2>Payment Links &amp; Quick Navigation</h2>
                <p className="muted">Direct shortcuts to Learnito AI checkout and core pages.</p>
              </div>

              <div className="admin-link-stack">
                <div className="admin-link-row">
                  <div>
                    <strong>Razorpay Checkout Link</strong>
                    <span className="admin-mono-inline">{RAZORPAY_PREMIUM_LINK}</span>
                  </div>
                  <div className="admin-row-actions">
                    <button
                      type="button"
                      className="admin-row-btn"
                      onClick={() => handleCopyValue('rzp-url', RAZORPAY_PREMIUM_LINK)}
                    >
                      {copiedId === 'rzp-url' ? <Check size={14} /> : <Copy size={14} />}
                      {copiedId === 'rzp-url' ? 'Copied' : 'Copy'}
                    </button>
                    <a
                      href={RAZORPAY_PREMIUM_LINK}
                      target="_blank"
                      rel="noreferrer"
                      className="admin-row-btn"
                    >
                      <ExternalLink size={14} />
                      Open
                    </a>
                  </div>
                </div>

                <div className="admin-link-row">
                  <div>
                    <strong>WhatsApp Support Link</strong>
                    <span className="admin-user-meta">Backup manual support channel</span>
                  </div>
                  <a
                    href={WHATSAPP_PREMIUM_LINK}
                    target="_blank"
                    rel="noreferrer"
                    className="admin-row-btn"
                  >
                    <ExternalLink size={14} />
                    Open
                  </a>
                </div>
              </div>

              <div className="admin-quick-nav">
                <button type="button" className="admin-secondary-btn" onClick={() => navigateToView('app')}>
                  Study Generator
                </button>
                <button type="button" className="admin-secondary-btn" onClick={() => navigateToView('chat')}>
                  Learnito AI Chat
                </button>
                <button type="button" className="admin-secondary-btn" onClick={() => navigateToView('premium')}>
                  Premium Page
                </button>
                <button type="button" className="admin-secondary-btn" onClick={() => navigateToView('studyGuides')}>
                  Study Guides
                </button>
              </div>
            </article>
          </section>
        )}
      </div>
    </main>
  );
}

function StatCard({ label, value, detail }) {
  return (
    <article className="stat-card">
      <span className="stat-card-label">{label}</span>
      <strong className="tabular-nums">{value}</strong>
      <small className="stat-card-detail">{detail}</small>
    </article>
  );
}