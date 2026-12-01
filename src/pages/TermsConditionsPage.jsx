import React from 'react';
import PageLayout, { PageLink } from './PageLayout.jsx';

const SECTIONS = [
  {
    title: 'Educational use only',
    body: 'Learnito AI is a study helper for notes, summaries, and practice questions. It should be used for learning and revision.'
  },
  {
    title: 'User responsibilities',
    body: 'Users are responsible for the content they paste and should review generated answers before using them for exams or homework.'
  },
  {
    title: 'Premium payment terms',
    body: 'Free users get 10 note generations per month. Premium unlocks unlimited study notes and Learnito AI Chat for 28 days. Please make the payment from the same device you will use for learning, as Premium access runs only on the device from which it is paid.'
  },
  {
    title: 'Limitation of liability',
    body: 'Learnito AI is provided as a learning aid. We are not responsible for mistakes, exam results, or decisions made from generated content.'
  }
];

export default function TermsConditionsPage({ onNavigate }) {
  return (
    <PageLayout
      view="termsConditions"
      eyebrow="Terms & Conditions"
      title="Terms & Conditions"
      intro="These terms keep Learnito AI safe, useful, and focused on education."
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
          <PageLink view="privacyPolicy" onNavigate={onNavigate} className="related-pill-link">
            Privacy Policy
          </PageLink>
          <PageLink view="privacyTerms" onNavigate={onNavigate} className="related-pill-link">
            Privacy &amp; Terms Overview
          </PageLink>
          <PageLink view="premium" onNavigate={onNavigate} className="related-pill-link">
            Premium Access
          </PageLink>
        </div>
      </section>
    </PageLayout>
  );
}
