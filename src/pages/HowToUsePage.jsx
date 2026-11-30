import React from 'react';
import PageLayout, { PageLink } from './PageLayout.jsx';

const STEPS = [
  {
    title: '1. Paste your study material',
    body: 'Copy lecture notes, textbook content, revision material, or class notes and paste them into the Study material box.'
  },
  {
    title: '2. Generate study notes',
    body: 'Click Generate. Learnito creates exact key bullet points, important concepts, and practice questions based on your content.'
  },
  {
    title: '3. Practice faster',
    body: 'Read the short answers in the Practice Quiz section. The answers are written in simple points for quick revision.'
  },
  {
    title: '4. Save offline',
    body: 'Click Save offline to keep your notes on the same device. Saved notes can be opened again even when you are offline.'
  },
  {
    title: '5. Use the 25-minute Focus Timer',
    body: 'Pick one topic, start the Focus Timer in the study companion sidebar, and revise without distractions before taking a short break.'
  },
  {
    title: '6. Premium access',
    body: 'Every device gets 10 free note generations per month. Premium unlocks unlimited generation for 28 days on the activated device.'
  }
];

export default function HowToUsePage({ onNavigate }) {
  return (
    <PageLayout
      view="howToUse"
      eyebrow="How to use"
      title="How to use Learnito AI"
      intro="Learnito helps students turn study material into short summaries, important concepts, and practice quiz questions."
      onNavigate={onNavigate}
    >
      <div className="info-grid">
        {STEPS.map((step) => (
          <article className="info-card" key={step.title}>
            <h2>{step.title}</h2>
            <p>{step.body}</p>
          </article>
        ))}
      </div>

      <section className="info-card info-spotlight">
        <h2>Explore each study tool</h2>
        <div className="related-page-links">
          <PageLink view="aiStudyNotes" onNavigate={onNavigate} className="related-pill-link">
            AI Study Notes Generator
          </PageLink>
          <PageLink view="notesSummarizer" onNavigate={onNavigate} className="related-pill-link">
            Notes Summarizer
          </PageLink>
          <PageLink view="practiceQuiz" onNavigate={onNavigate} className="related-pill-link">
            Practice Quiz Generator
          </PageLink>
          <PageLink view="premium" onNavigate={onNavigate} className="related-pill-link">
            Premium Access
          </PageLink>
        </div>
      </section>
    </PageLayout>
  );
}
