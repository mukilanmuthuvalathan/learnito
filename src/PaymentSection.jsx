import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  CreditCard,
  ExternalLink,
  Smartphone
} from 'lucide-react';
import { RAZORPAY_PREMIUM_LINK } from './routes.js';
import {
  buildRazorpayCheckoutUrl,
  checkAndSyncDeviceStatus,
  getOrCreateDeviceId,
  getPendingRazorpayCheckout,
  startRazorpayCheckout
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
  const [syncingStatus, setSyncingStatus] = useState(false);

  const onActivatedRef = useRef(onActivated);
  onActivatedRef.current = onActivated;
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;
  const lastCheckTimestampRef = useRef(0);
  const inFlightCheckRef = useRef(false);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    if (usage?.premiumActive || usage?.deviceConflict) return undefined;

    let cancelled = false;
    const runSyncCheck = (force = false) => {
      const now = Date.now();
      if (inFlightCheckRef.current) return;
      if (!force && now - lastCheckTimestampRef.current < 10000) return;

      const hasPendingCheckout = Boolean(getPendingRazorpayCheckout());
      inFlightCheckRef.current = true;
      lastCheckTimestampRef.current = now;
      if (hasPendingCheckout) {
        setSyncingStatus(true);
      }

      checkAndSyncDeviceStatus({ forceSync: hasPendingCheckout })
        .then((res) => {
          if (cancelled) return;
          if (res?.unlocked && onActivatedRef.current) {
            setCheckoutPending(false);
            onActivatedRef.current('Payment verified! Premium is now active on this device for 28 days.');
          } else if (res?.deviceConflict && onErrorRef.current) {
            onErrorRef.current(res.error || 'This payment is already activated on another device.');
          }
        })
        .finally(() => {
          if (!cancelled) {
            setSyncingStatus(false);
          }
          inFlightCheckRef.current = false;
        });
    };

    runSyncCheck(false);

    const handleResume = () => {
      if (document.visibilityState === 'hidden') return;
      runSyncCheck(Boolean(getPendingRazorpayCheckout()));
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

  const returnPath = returnView === 'chat' ? '/learnito-ai-chat' : '/';
  const returnUrl =
    typeof window !== 'undefined' ? `${window.location.origin}${returnPath}` : '';

  function handleRazorpayClick() {
    if (onErrorRef.current) onErrorRef.current('');
    startRazorpayCheckout({ returnView, returnUrl });
    setCheckoutPending(true);
  }

  if (usage?.deviceConflict) {
    return (
      <div className="razorpay-device-conflict" role="alert">
        <div className="conflict-head">
          <AlertTriangle size={18} />
          <strong>Single-Device Limit Reached</strong>
        </div>
        <p>
          This payment is already activated on another device. Other devices cannot use it.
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
          <span>Unlimited notes and Learnito AI Chat enabled for 28 days</span>
        </div>
      </div>
    );
  }

  const isEmbeddedIframe =
    typeof window !== 'undefined' && window.self !== window.top;
  const silentDeviceId = typeof window !== 'undefined' ? getOrCreateDeviceId() : '';
  const checkoutHref =
    returnUrl || silentDeviceId
      ? buildRazorpayCheckoutUrl(returnUrl, silentDeviceId)
      : RAZORPAY_PREMIUM_LINK;
  const hasPendingBackendCheck = Boolean(usage?.pendingVerification || checkoutPending || syncingStatus);

  return (
    <div className={compact ? 'razorpay-payment-box compact' : 'razorpay-payment-box'}>
      <div className="razorpay-box-header">
        <span className="razorpay-method-tag">
          <CreditCard size={14} />
          Online Payment (Razorpay)
        </span>
        <span className="razorpay-single-device-tag">
          <Smartphone size={12} />
          This Device Only · 28 Days
        </span>
      </div>

      <a
        href={checkoutHref}
        target={isEmbeddedIframe ? '_blank' : '_self'}
        rel={isEmbeddedIframe ? 'noopener noreferrer' : undefined}
        className="razorpay-pay-button"
        onClick={handleRazorpayClick}
        aria-label="Pay with Razorpay to unlock Premium on this device"
      >
        <CreditCard size={17} />
        <span>Pay with Razorpay</span>
        <ExternalLink size={15} />
      </a>

      <p className="razorpay-pending-title" role={hasPendingBackendCheck ? 'status' : undefined}>
        {hasPendingBackendCheck
          ? 'Verifying payment for this device automatically. Return here after paying to unlock Premium.'
          : 'Unlocks unlimited study notes and Learnito AI Chat automatically on this paid device.'}
      </p>
    </div>
  );
}
