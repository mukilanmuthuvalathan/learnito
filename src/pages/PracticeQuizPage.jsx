import React from 'react';
import PageLayout, { PageLink } from './PageLayout.jsx';

const SECTIONS = [
  {
    title: 'Questions from your notes',
    body: 'The quiz is based on the content students paste, so practice stays connected to the exact chapter or topic.'
  },
  {
    title: 'Short answers',
    body: 'Answers are written in simple points so students can understand quickly and revise faster.'
  },
  {
    title: 'Useful for exam revision',
    body: 'Practice questions help students check what they remember and find weak areas before tests.'
  },
  {
    title: 'Up to 50 questions',
    body: 'For longer study material, Learnito can create more practice questions to support deeper preparation.'
  }
];

export default function PracticeQuizPage({ onNavigate }) {
  return (
    <PageLayout
      view="practiceQuiz"
      eyebrow="Study tool guide"
      title="Practice Quiz Generator"
      intro="Learnito creates practice quiz questions from study material with short, easy answers for quick learning."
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
          <PageLink view="notesSummarizer" onNavigate={onNavigate} className="related-pill-link">
            Notes Summarizer for Students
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
