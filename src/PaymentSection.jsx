import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  CreditCard,
  ExternalLink,
  Loader2,
  Mail,
  RefreshCw,
  Smartphone
} from 'lucide-react';
import { RAZORPAY_PREMIUM_LINK } from './routes.js';
import {
  buildRazorpayCheckoutUrl,
  checkAndSyncEmailDeviceLock,
  clearPendingRazorpayCheckout,
  getPendingRazorpayCheckout,
  getSavedPaymentEmail,
  isValidPaymentEmail,
  isValidRazorpayPaymentId,
  normalizeEmail,
  setSavedPaymentEmail,
  startRazorpayCheckout,
  verifyAndActivateRazorpayPayment
} from './premium.js';

export function RazorpayPaymentSection({
  usage,
  onActivated,
  onError,
  compact = false,
  returnView = 'app'
}) {
  const [checkoutPending, setCheckoutPending] = useState(() =>
    typeof window !== 'undefined' ? Boolean(getPendingRazorpayCheckout()) : false
  );
  const [emailInput, setEmailInput] = useState(() =>
    typeof window !== 'undefined'
      ? getSavedPaymentEmail() || getPendingRazorpayCheckout()?.email || ''
      : ''
  );
  const [paymentIdInput, setPaymentIdInput] = useState('');
  const [activating, setActivating] = useState(false);
  const [checkingStatus, setCheckingStatus] = useState(false);
  const [localError, setLocalError] = useState('');
  const [pendingNotice, setPendingNotice] = useState('');

  const onActivatedRef = useRef(onActivated);
  onActivatedRef.current = onActivated;
  const lastCheckTimestampRef = useRef(0);
  const inFlightCheckRef = useRef(false);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    if (usage?.premiumActive || usage?.deviceConflict) return undefined;

    let cancelled = false;
    const runSyncCheck = (force = false) => {
      const saved = getSavedPaymentEmail();
      if (!saved || !isValidPaymentEmail(saved)) return;
      const now = Date.now();
      if (inFlightCheckRef.current) return;
      if (!force && now - lastCheckTimestampRef.current < 10000) return;

      inFlightCheckRef.current = true;
      lastCheckTimestampRef.current = now;
      checkAndSyncEmailDeviceLock(saved)
        .then((res) => {
          if (cancelled) return;
          if (res?.unlocked && onActivatedRef.current) {
            onActivatedRef.current(
              `Payment verified for ${saved}! Premium is now active on this single device for 28 days.`
            );
          }
        })
        .finally(() => {
          inFlightCheckRef.current = false;
        });
    };

    runSyncCheck(false);

    const handleResume = () => {
      if (document.visibilityState === 'hidden') return;
      runSyncCheck(false);
    };

    document.addEventListener('visibilitychange', handleResume);
    window.addEventListener('focus', handleResume);
    window.addEventListener('pageshow', handleResume);

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', handleResume);
      window.removeEventListener('focus', handleResume);
      window.removeEventListener('pageshow', handleResume);
    };
  }, [usage?.premiumActive, usage?.deviceConflict]);

  function handleEmailChange(event) {
    const next = event.target.value;
    setEmailInput(next);
    if (localError) setLocalError('');
    if (onError) onError('');
  }

  function handleEmailBlur() {
    const normalized = normalizeEmail(emailInput);
    if (normalized && isValidPaymentEmail(normalized)) {
      setSavedPaymentEmail(normalized);
      if (!usage?.premiumActive && !usage?.deviceConflict) {
        checkAndSyncEmailDeviceLock(normalized).then((res) => {
          if (res?.unlocked && onActivated) {
            onActivated(
              `Payment verified for ${normalized}! Premium is now active on this single device for 28 days.`
            );
          }
        });
      }
    }
  }

  function handleRazorpayClick(event) {
    setLocalError('');
    setPendingNotice('');
    if (onError) onError('');

    const normalizedEmail = normalizeEmail(emailInput);
    if (!isValidPaymentEmail(normalizedEmail)) {
      event.preventDefault();
      setLocalError(
        'Enter your payment email address first so your payment is saved and locked to this single device.'
      );
      return;
    }

    const startRes = startRazorpayCheckout({ email: normalizedEmail, returnView });
    if (!startRes.ok) {
      event.preventDefault();
      setLocalError(startRes.error || '');
      return;
    }

    setCheckoutPending(true);
  }

  async function handleConfirmPaymentNow() {
    setLocalError('');
    setPendingNotice('');
    if (onError) onError('');

    const normalizedEmail = normalizeEmail(emailInput || usage?.pendingVerification?.email);
    if (!isValidPaymentEmail(normalizedEmail)) {
      setLocalError('Enter the valid email address used for your Razorpay payment.');
      return;
    }

    const trimmedPaymentId = paymentIdInput.trim();
    if (!isValidRazorpayPaymentId(trimmedPaymentId)) {
      setLocalError(
        'Enter your Razorpay Payment ID (starts with pay_, found on your Razorpay receipt/email) after finishing payment.'
      );
      return;
    }

    setActivating(true);
    const res = await verifyAndActivateRazorpayPayment({
      email: normalizedEmail,
      paymentId: trimmedPaymentId
    });
    setActivating(false);

    if (res.pendingVerification) {
      setCheckoutPending(false);
      setPaymentIdInput('');
      setPendingNotice(
        res.message ||
          `Payment ID ${trimmedPaymentId} (${normalizedEmail}) submitted for verification. Premium activates on this single device once confirmed.`
      );
      return;
    }

    if (!res.ok) {
      setLocalError(res.error || 'Could not verify payment.');
      return;
    }

    setCheckoutPending(false);
    setPaymentIdInput('');
    setLocalError('');
    if (onActivated) {
      onActivated(
        `Razorpay payment verified for ${normalizedEmail}! Premium is locked to this single device for 28 days.`
      );
    }
  }

  async function handleCheckVerificationStatus() {
    setLocalError('');
    if (onError) onError('');
    const targetEmail = normalizeEmail(
      emailInput || usage?.pendingVerification?.email || getSavedPaymentEmail()
    );
    if (!isValidPaymentEmail(targetEmail)) {
      setLocalError('Enter your payment email address to check verification status.');
      return;
    }

    setCheckingStatus(true);
    const res = await checkAndSyncEmailDeviceLock(targetEmail);
    setCheckingStatus(false);

    if (res?.deviceConflict) {
      setLocalError(
        res.error ||
          `Premium for ${targetEmail} is already locked to another device. Other devices cannot use it even with the same email.`
      );
      return;
    }

    if (res?.unlocked || res?.verified) {
      setPendingNotice('');
      if (onActivated) {
        onActivated(
          `Payment confirmed for ${targetEmail}! Premium is active on this single device for 28 days.`
        );
      }
      return;
    }

    setPendingNotice(
      `Still awaiting payment confirmation for ${targetEmail}. Once confirmed, Premium will unlock only on this single device.`
    );
  }

  if (usage?.deviceConflict) {
    return (
      <div className="razorpay-device-conflict" role="alert">
        <div className="conflict-head">
          <AlertTriangle size={18} />
          <strong>Single-Device Limit Reached</strong>
        </div>
        <p>
          Premium for <strong>{usage.boundEmail || 'this email'}</strong> is already locked to
          another device (<code>{usage.boundDeviceId}</code>). Other devices cannot use this
          license even with the same email.
        </p>
      </div>
    );
  }

  if (usage?.premiumActive) {
    return (
      <div className="razorpay-active-badge" role="status">
        <CheckCircle2 size={17} />
        <div>
          <strong>Premium Active on this device</strong>
          <span>
            {usage.boundEmail
              ? `Locked to this single device (${usage.boundEmail}) for 28 days`
              : 'Locked to this single device for 28 days'}
          </span>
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
  const validEmail = isValidPaymentEmail(emailInput) ? normalizeEmail(emailInput) : '';
  const checkoutHref = returnUrl || validEmail
    ? buildRazorpayCheckoutUrl(validEmail, returnUrl)
    : RAZORPAY_PREMIUM_LINK;
  const activePendingSubmission = usage?.pendingVerification;
  const emailFieldId = `razorpay-payment-email-${returnView}-${compact ? 'compact' : 'full'}`;

  return (
    <div className={compact ? 'razorpay-payment-box compact' : 'razorpay-payment-box'}>
      <div className="razorpay-box-header">
        <span className="razorpay-method-tag">
          <CreditCard size={14} />
          Online Payment (Razorpay)
        </span>
        <span className="razorpay-single-device-tag">
          <Smartphone size={12} />
          1 Email · 1 Device Only
        </span>
      </div>

      <div className="razorpay-email-field">
        <label className="razorpay-email-label" htmlFor={emailFieldId}>
          <Mail size={13} />
          Payment email (saved to lock this single device)
        </label>
        <input
          id={emailFieldId}
          type="email"
          value={emailInput}
          onChange={handleEmailChange}
          onBlur={handleEmailBlur}
          placeholder="you@example.com"
          aria-label="Payment email address"
          autoComplete="email"
        />
      </div>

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
        <div className="razorpay-pending-notice-wrap">
          <p className="razorpay-login-required-note" role="status">
            {pendingNotice ||
              `Payment ID ${activePendingSubmission.paymentId}${
                activePendingSubmission.email ? ` (${activePendingSubmission.email})` : ''
              } is submitted and awaiting verification. Premium unlocks only on this single device once confirmed.`}
          </p>
          <button
            type="button"
            className="razorpay-check-status-btn"
            onClick={handleCheckVerificationStatus}
            disabled={checkingStatus}
          >
            {checkingStatus ? <Loader2 size={14} className="spin" /> : <RefreshCw size={14} />}
            <span>Check Verification Status</span>
          </button>
        </div>
      )}

      <div className="razorpay-pending-card" role="region" aria-label="Razorpay payment verification">
        <p className="razorpay-pending-title">
          {checkoutPending
            ? 'Finish your payment on Razorpay, then enter your Razorpay Payment ID (starts with pay_) from your receipt to lock Premium to this device:'
            : 'Already paid on Razorpay? Enter the same email above and your Razorpay Payment ID (starts with pay_):'}
        </p>
        <div className="razorpay-pending-controls">
          <input
            type="text"
            value={paymentIdInput}
            onChange={(event) => {
              setPaymentIdInput(event.target.value);
              if (localError) setLocalError('');
              if (onError) onError('');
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
    </div>
  );
}
