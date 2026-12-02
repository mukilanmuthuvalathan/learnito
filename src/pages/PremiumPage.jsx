import React, { useEffect, useState } from 'react';
import PageLayout, { PageLink } from './PageLayout.jsx';
import { getUsageStatus } from '../premium.js';
import { RazorpayPaymentSection } from '../PaymentSection.jsx';

const SECTIONS = [
  {
    title: 'Free plan',
    body: 'Every device can generate 10 free notes each month.'
  },
  {
    title: 'Premium access',
    body: 'Premium unlocks unlimited note generation and Learnito AI Chat for 28 days.'
  },
  {
    title: 'Verified Razorpay payment',
    body: 'Pay directly via Razorpay without needing to sign in. Once paid, backend verification unlocks 28-day Premium automatically on this device.'
  },
  {
    title: 'Single-device access',
    body: 'Premium access stays strictly locked to the paid device only. Other devices cannot reuse the same payment.'
  }
];

export default function PremiumPage({ onNavigate, onUsageChange }) {
  const [usage, setUsage] = useState(() =>
    typeof window !== 'undefined' ? getUsageStatus() : { count: 0, limit: 10, premiumActive: false }
  );
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    function syncUsage() {
      const next = getUsageStatus();
      setUsage(next);
      if (onUsageChange) onUsageChange(next);
    }
    window.addEventListener('learnito-premium-updated', syncUsage);
    return () => window.removeEventListener('learnito-premium-updated', syncUsage);
  }, [onUsageChange]);

  return (
    <PageLayout
      view="premium"
      eyebrow="Premium"
      title="Learnito AI Premium"
      intro="Premium unlocks unlimited note generation and Learnito AI Chat for 28 days. Account login is separate — pay directly via Razorpay on this device."
      onNavigate={onNavigate}
    >
      <div className="info-grid">
        {SECTIONS.map((section) => (
          <article className="info-card" key={section.title}>
            <h2>{section.title}</h2>
            <p>{section.body}</p>
          </article>
        ))}
      </div>

      <section className="info-card info-spotlight premium-page-box" aria-labelledby="premium-activate-heading">
        <div className="premium-page-grid single-column">
          <div>
            <p className="eyebrow">{usage.premiumActive ? 'Active status' : 'Razorpay Checkout'}</p>
            <h2 id="premium-activate-heading">
              {usage.premiumActive
                ? 'Premium is active on this device'
                : 'Unlock Premium on This Device'}
            </h2>
            <p>
              {usage.premiumActive
                ? 'Unlimited note generation and Learnito AI Chat are enabled on this device.'
                : `${usage.count}/${usage.limit} free generated notes used this month. Complete Razorpay payment below to unlock Premium automatically on this device.`}
            </p>

            <RazorpayPaymentSection
              usage={usage}
              returnView="app"
              onActivated={(msg) => {
                const next = getUsageStatus();
                setUsage(next);
                if (onUsageChange) onUsageChange(next);
                setMessage(msg);
                setError('');
                if (onNavigate) onNavigate('app');
              }}
              onError={(err) => {
                setError(err);
                setMessage('');
              }}
            />

            {message && (
              <p className="premium-message" role="status" aria-live="polite">
                {message}
              </p>
            )}
            {error && (
              <p className="limit-alert" role="alert">
                {error}
              </p>
            )}
          </div>
        </div>

        <p className="premium-legal-note">
          Review{' '}
          <PageLink view="termsConditions" onNavigate={onNavigate} className="study-section-link">
            Terms &amp; Conditions
          </PageLink>{' '}
          and{' '}
          <PageLink view="privacyPolicy" onNavigate={onNavigate} className="study-section-link">
            Privacy Policy
          </PageLink>{' '}
          before purchasing.
        </p>
      </section>
    </PageLayout>
  );
}
