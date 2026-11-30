import React from 'react';
import PageLayout, { PageLink } from './PageLayout.jsx';
import { SUPPORT_EMAIL, SUPPORT_MAIL_LINK, WHATSAPP_PREMIUM_LINK } from '../routes.js';

export default function ContactPage({ onNavigate }) {
  return (
    <PageLayout
      view="contact"
      eyebrow="Contact & Support"
      title="Contact Learnito AI"
      intro="Have feedback, need help with offline notes, or want assistance activating Premium? Reach Learnito support directly."
      onNavigate={onNavigate}
      actions={null}
    >
      <div className="info-grid">
        <article className="info-card">
          <h2>Email feedback &amp; support</h2>
          <p>
            For bug reports, feature suggestions, or general questions, send an email to{' '}
            <strong>{SUPPORT_EMAIL}</strong>.
          </p>
          <div className="info-actions">
            <a className="primary-info-link" href={SUPPORT_MAIL_LINK}>
              Email Learnito support
            </a>
          </div>
        </article>

        <article className="info-card">
          <h2>Premium activation support</h2>
          <p>
            Need unlimited note generation for 28 days? Copy your Device ID from the{' '}
            <PageLink view="premium" onNavigate={onNavigate} className="study-section-link">
              Premium page
            </PageLink>{' '}
            and message our official WhatsApp support.
          </p>
          <div className="info-actions">
            <a
              className="secondary-info-button"
              href={WHATSAPP_PREMIUM_LINK}
              target="_blank"
              rel="noreferrer"
            >
              WhatsApp Premium support
            </a>
          </div>
        </article>
      </div>

      <section className="info-card info-spotlight">
        <h2>Thank you for contacting Learnito</h2>
        <p>
          If you recently submitted a request, we review student messages as quickly as possible. Meanwhile, you can return to the{' '}
          <PageLink view="app" onNavigate={onNavigate} className="study-section-link">
            Study Generator
          </PageLink>{' '}
          or read the{' '}
          <PageLink view="howToUse" onNavigate={onNavigate} className="study-section-link">
            How to Use guide
          </PageLink>
          .
        </p>
      </section>
    </PageLayout>
  );
}
