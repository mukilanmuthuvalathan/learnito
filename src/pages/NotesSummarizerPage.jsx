import React from 'react';
import PageLayout, { PageLink } from './PageLayout.jsx';

const SECTIONS = [
  {
    title: 'Student-friendly summaries',
    body: 'The key summary is short, direct, and based on the pasted material.'
  },
  {
    title: 'Less reading, better revision',
    body: 'Students can use the summary to review important ideas faster before class, homework, or exams.'
  },
  {
    title: 'Works with lecture notes',
    body: 'Paste classroom notes, textbook paragraphs, or revision content and turn them into a study-ready format.'
  },
  {
    title: 'Save for offline study',
    body: 'Generated notes can be saved locally, making Learnito useful for daily revision.'
  }
];

export default function NotesSummarizerPage({ onNavigate }) {
  return (
    <PageLayout
      view="notesSummarizer"
      eyebrow="Study tool guide"
      title="Notes Summarizer for Students"
      intro="Learnito summarizes study material into clean bullet points so students can revise without reading everything again."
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
        <h2>Related study pages</h2>
        <div className="related-page-links">
          <PageLink view="aiStudyNotes" onNavigate={onNavigate} className="related-pill-link">
            AI Study Notes Generator
          </PageLink>
          <PageLink view="practiceQuiz" onNavigate={onNavigate} className="related-pill-link">
            Practice Quiz Generator
          </PageLink>
          <PageLink view="howToUse" onNavigate={onNavigate} className="related-pill-link">
            How to Use Learnito AI
          </PageLink>
          <PageLink view="blog" onNavigate={onNavigate} className="related-pill-link">
            Study Tips Blog
          </PageLink>
        </div>
      </section>
    </PageLayout>
  );
}
