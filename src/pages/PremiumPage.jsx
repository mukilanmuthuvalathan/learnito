import React, { useState } from 'react';
import { Copy } from 'lucide-react';
import PageLayout, { PageLink } from './PageLayout.jsx';
import { WHATSAPP_PREMIUM_LINK } from '../routes.js';
import { activatePremiumCode, getOrCreateDeviceId, getUsageStatus } from '../premium.js';

const SECTIONS = [
  {
    title: 'Free plan',
    body: 'Every device can generate 10 free notes each month.'
  },
  {
    title: 'Premium access',
    body: 'Premium unlocks unlimited note generation and Learnito AI Chat for 28 days on the activated device ID.'
  },
  {
    title: 'WhatsApp payment',
    body: 'Premium support and payment guidance happen through WhatsApp for a simple and safe activation process.'
  },
  {
    title: 'Safe and secure',
    body: 'Send your device ID only through the official Access Premium WhatsApp button shown in the app.'
  }
];

export default function PremiumPage({ onNavigate, onUsageChange }) {
  const [deviceId] = useState(() => (typeof window !== 'undefined' ? getOrCreateDeviceId() : ''));
  const [usage, setUsage] = useState(() =>
    typeof window !== 'undefined' ? getUsageStatus() : { count: 0, limit: 10, premiumActive: false }
  );
  const [code, setCode] = useState('');
  const [copied, setCopied] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  async function handleCopyDeviceId() {
    if (!deviceId) return;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(deviceId);
      }
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1400);
    } catch {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1400);
    }
  }

  function handleActivate(event) {
    event.preventDefault();
    setError('');
    setMessage('');

    const result = activatePremiumCode(code);
    if (!result.ok) {
      setError(result.error);
      return;
    }

    const nextUsage = getUsageStatus();
    setCode('');
    setUsage(nextUsage);
    if (onUsageChange) onUsageChange(nextUsage);
    setMessage('Premium is activated on this device for 28 days.');
  }

  return (
    <PageLayout
      view="premium"
      eyebrow="Premium"
      title="Learnito AI Premium"
      intro="Premium is simple: 10 free notes per month, then unlimited note generation for 28 days after activation."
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
        <div className="premium-page-grid">
          <div>
            <p className="eyebrow">{usage.premiumActive ? 'Active status' : 'Activate on this device'}</p>
            <h2 id="premium-activate-heading">
              {usage.premiumActive ? 'Premium is active on this device' : 'Activate your 28-day Premium access'}
            </h2>
            <p>
              {usage.premiumActive
                ? 'Unlimited note generation is enabled on this browser and device.'
                : `${usage.count}/${usage.limit} free generated notes used this month. Copy your Device ID and send it on WhatsApp, or enter your activation code below.`}
            </p>
            {!usage.premiumActive && (
              <a
                className="premium-access-button"
                href={WHATSAPP_PREMIUM_LINK}
                rel="noreferrer"
                target="_blank"
              >
                Access Premium via WhatsApp
              </a>
            )}
          </div>

          <div className="premium-page-controls">
            <div className="device-box compact-top">
              <span>Your device ID</span>
              <div>
                <input id="premium-page-device-id" aria-label="Your device ID" readOnly value={deviceId} />
                <button
                  className="copy-device-button"
                  type="button"
                  onClick={handleCopyDeviceId}
                  aria-label="Copy device ID"
                >
                  <Copy size={16} />
                  {copied ? 'Copied' : 'Copy'}
                </button>
              </div>
            </div>

            <form onSubmit={handleActivate}>
              <label className="field-label compact" htmlFor="premium-page-code">
                Premium code
              </label>
              <div className="premium-form">
                <input
                  id="premium-page-code"
                  value={code}
                  onChange={(event) => setCode(event.target.value)}
                  placeholder="LA-..."
                />
                <button type="submit">Activate</button>
              </div>
            </form>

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
