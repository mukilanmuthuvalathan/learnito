import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  CreditCard,
  ExternalLink,
  Loader2
} from 'lucide-react';
import { RAZORPAY_PREMIUM_LINK } from './routes.js';
import {
  buildRazorpayCheckoutUrl,
  clearPendingRazorpayCheckout,
  getPendingRazorpayCheckout,
  isValidRazorpayPaymentId,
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
  const [paymentIdInput, setPaymentIdInput] = useState('');
  const [activating, setActivating] = useState(false);
  const [localError, setLocalError] = useState('');
  const [pendingNotice, setPendingNotice] = useState('');

  function handleRazorpayClick(event) {
    setLocalError('');
    setPendingNotice('');

    const startRes = startRazorpayCheckout({ returnView });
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

    const trimmedPaymentId = paymentIdInput.trim();
    if (!isValidRazorpayPaymentId(trimmedPaymentId)) {
      const msg =
        'Enter your Razorpay Payment ID (starts with pay_, found on your Razorpay receipt/email) after finishing payment.';
      setLocalError(msg);
      if (onError) onError(msg);
      return;
    }

    setActivating(true);
    const res = await verifyAndActivateRazorpayPayment({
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
      onActivated('Razorpay payment verified! Premium is now active on this device for 28 days.');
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
          Premium for <strong>{usage.boundEmail || 'this license'}</strong> is already locked to
          another device (<code>{usage.boundDeviceId}</code>). Only one device can use this license
          at the same time.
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
  const checkoutHref = returnUrl
    ? buildRazorpayCheckoutUrl('', returnUrl)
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
    </div>
  );
}
