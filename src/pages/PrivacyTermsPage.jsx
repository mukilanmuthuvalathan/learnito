import React from 'react';
import PageLayout, { PageLink } from './PageLayout.jsx';

const SECTIONS = [
  {
    title: 'Privacy Policy',
    body: 'Learnito stores saved notes locally on your device using browser storage. Your saved notes are not uploaded to a Learnito account database.'
  },
  {
    title: 'Study material',
    body: 'Only paste study material you are allowed to use. Do not paste private, sensitive, or illegal content.'
  },
  {
    title: 'Device ID and premium',
    body: 'Learnito creates a device ID in your browser so premium access can be activated for one device. Admin activation links work only for the matching device ID.'
  },
  {
    title: 'Payments and learning device',
    body: 'Please complete your Premium payment directly from the device you intend to use for learning. Premium access lasts 28 days after activation and runs only on the device from which it is paid. Always confirm payment details before paying.'
  },
  {
    title: 'Terms of use',
    body: 'Learnito is a study helper. Users should review generated notes and answers before depending on them for exams, homework, or official work.'
  },
  {
    title: 'Contact',
    body: 'For feedback and contact support, email learnitoai@gmail.com.'
  }
];

export default function PrivacyTermsPage({ onNavigate }) {
  return (
    <PageLayout
      view="privacyTerms"
      eyebrow="Privacy and terms"
      title="Privacy Policy and Terms"
      intro="Learnito is built for students. These simple rules explain how the app works and what users should know before using it."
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
        <h2>Read full individual documents</h2>
        <div className="related-page-links">
          <PageLink view="privacyPolicy" onNavigate={onNavigate} className="related-pill-link">
            Full Privacy Policy Page
          </PageLink>
          <PageLink view="termsConditions" onNavigate={onNavigate} className="related-pill-link">
            Full Terms &amp; Conditions Page
          </PageLink>
          <PageLink view="contact" onNavigate={onNavigate} className="related-pill-link">
            Contact &amp; Support Page
          </PageLink>
        </div>
      </section>
    </PageLayout>
  );
}
