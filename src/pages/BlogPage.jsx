import React from 'react';
import PageLayout, { PageLink } from './PageLayout.jsx';
import { STUDY_GUIDES } from '../studyGuidesData.js';

const ARTICLES = [
  {
    view: 'aiStudyNotes',
    tag: 'Notes Guide',
    title: 'AI Study Notes Generator',
    body: 'Learn how AI can turn long study material into clear revision notes with highlighted key concepts and offline access.'
  },
  {
    view: 'practiceQuiz',
    tag: 'Active Recall',
    title: 'Practice Quiz Generator',
    body: 'Use practice quizzes with short, simple answers to test memory and find weak areas before exams.'
  },
  {
    view: 'notesSummarizer',
    tag: 'Fast Revision',
    title: 'Notes Summarizer for Students',
    body: 'Summarize class notes and textbook content into student-friendly bullet points for daily revision.'
  },
  {
    view: 'howToUse',
    tag: 'Workflow',
    title: 'How to Use Learnito AI',
    body: 'Follow the step-by-step workflow to paste material, generate study guides, run 25-minute focus sessions, and save notes offline.'
  }
];

export default function BlogPage({ onNavigate }) {
  return (
    <PageLayout
      view="blog"
      eyebrow="Blog & Study Guides"
      title="Learnito AI Blog"
      intro="Study tips and dedicated guides for students who want faster revision with Learnito AI."
      onNavigate={onNavigate}
    >
      <div className="info-grid">
        {ARTICLES.map((article) => (
          <article className="info-card blog-article-card" key={article.view}>
            <p className="eyebrow">{article.tag}</p>
            <h2>{article.title}</h2>
            <p>{article.body}</p>
            <PageLink view={article.view} onNavigate={onNavigate} className="card-page-link">
              Read full page &rarr;
            </PageLink>
          </article>
        ))}
      </div>

      <h2 className="blog-section-heading">Step-by-step study guides</h2>
      <div className="info-grid">
        {STUDY_GUIDES.map((guide) => (
          <article className="info-card blog-article-card" key={guide.view}>
            <p className="eyebrow">{guide.eyebrow}</p>
            <h2>{guide.title}</h2>
            <p>{guide.description}</p>
            <PageLink view={guide.view} onNavigate={onNavigate} className="card-page-link">
              Read full page &rarr;
            </PageLink>
          </article>
        ))}
      </div>
    </PageLayout>
  );
}
