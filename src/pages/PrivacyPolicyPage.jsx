import React from 'react';
import PageLayout, { PageLink } from './PageLayout.jsx';

const SECTIONS = [
  {
    title: 'Data collection',
    body: 'Learnito stores saved notes locally on your device. Your offline notes are kept in your browser storage, not in a public account.'
  },
  {
    title: 'Cookies and local storage',
    body: 'The app uses browser storage for saved notes, device ID, monthly usage count, premium status, and app settings.'
  },
  {
    title: 'Analytics',
    body: 'Learnito may use Google Analytics to understand visits and improve the website. Analytics is loaded after the page is usable for better performance.'
  },
  {
    title: 'Privacy protection',
    body: 'Do not paste private or sensitive information. Learnito is designed for educational study material, notes, summaries, and quizzes.'
  }
];

export default function PrivacyPolicyPage({ onNavigate }) {
  return (
    <PageLayout
      view="privacyPolicy"
      eyebrow="Privacy Policy"
      title="Privacy Policy"
      intro="Learnito AI explains privacy in simple student-friendly language so users know how their study data is handled."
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

      <section className="info-card info-spotlight">
        <h2>Related legal pages</h2>
        <div className="related-page-links">
          <PageLink view="termsConditions" onNavigate={onNavigate} className="related-pill-link">
            Terms &amp; Conditions
          </PageLink>
          <PageLink view="privacyTerms" onNavigate={onNavigate} className="related-pill-link">
            Privacy &amp; Terms Overview
          </PageLink>
          <PageLink view="contact" onNavigate={onNavigate} className="related-pill-link">
            Contact &amp; Support
          </PageLink>
        </div>
      </section>
    </PageLayout>
  );
}
