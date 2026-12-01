import React from 'react';
import PageLayout, { PageLink } from './PageLayout.jsx';

const SECTIONS = [
  {
    title: 'Generate notes from any subject',
    body: 'Paste textbook content, lecture notes, class notes, or revision material and get structured study notes in seconds.'
  },
  {
    title: 'Exact key summaries',
    body: 'Learnito focuses on exact bullet points from the source material, so the summary stays useful and easy to revise.'
  },
  {
    title: 'Important concepts',
    body: 'The app highlights key terms and concepts that students should remember before exams.'
  },
  {
    title: 'Offline saved notes',
    body: 'Saved notes stay available on the same device, helping students continue revision even without internet.'
  }
];

export default function AiStudyNotesPage({ onNavigate }) {
  return (
    <PageLayout
      view="aiStudyNotes"
      eyebrow="Learnito Study Tool"
      title="Learnito Study Notes Generator"
      intro="Learnito AI helps students convert long lecture notes and textbook chapters into clear Learnito study notes, key concepts, and practice quizzes for faster revision."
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
          <PageLink view="notesSummarizer" onNavigate={onNavigate} className="related-pill-link">
            Notes Summarizer for Students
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
