import React from 'react';
import PageLayout, { PageLink } from './PageLayout.jsx';
import { STUDY_GUIDES } from '../studyGuidesData.js';

export default function StudyGuidesPage({ onNavigate }) {
  return (
    <PageLayout
      view="studyGuides"
      eyebrow="Study Guides"
      title="10 Learnito AI Study Guides"
      intro="Explore all 10 Learnito AI study guides covering note preparation, summaries, active recall quizzes, focus sessions, subject tips, and troubleshooting."
      onNavigate={onNavigate}
    >
      <div className="info-grid">
        {STUDY_GUIDES.map((guide) => (
          <article className="info-card blog-article-card" key={guide.view}>
            <p className="eyebrow">{guide.eyebrow}</p>
            <h2>{guide.title}</h2>
            <p>{guide.description}</p>
            <PageLink view={guide.view} onNavigate={onNavigate} className="card-page-link">
              Read full guide &rarr;
            </PageLink>
          </article>
        ))}
      </div>
    </PageLayout>
  );
}
