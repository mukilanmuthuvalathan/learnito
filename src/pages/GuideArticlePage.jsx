import React from 'react';
import PageLayout, { PageLink } from './PageLayout.jsx';
import { STUDY_GUIDES, STUDY_GUIDES_BY_VIEW } from '../studyGuidesData.js';

export default function GuideArticlePage({ view, onNavigate }) {
  const guide = STUDY_GUIDES_BY_VIEW[view];
  const currentIndex = STUDY_GUIDES.findIndex((item) => item.view === view);
  const prevGuide = currentIndex > 0 ? STUDY_GUIDES[currentIndex - 1] : null;
  const nextGuide =
    currentIndex >= 0 && currentIndex < STUDY_GUIDES.length - 1
      ? STUDY_GUIDES[currentIndex + 1]
      : null;

  if (!guide) return null;

  return (
    <PageLayout
      view={guide.view}
      eyebrow={guide.eyebrow}
      title={guide.title}
      intro={guide.description}
      onNavigate={onNavigate}
    >
      <article className="info-card guide-article-card">
        <h2>Full guide</h2>
        <p className="guide-article-body">{guide.body}</p>
        {guide.relatedView && (
          <div className="related-page-links">
            <PageLink
              view={guide.relatedView}
              onNavigate={onNavigate}
              className="related-pill-link"
            >
              {guide.relatedLabel}
            </PageLink>
            <PageLink view="studyGuides" onNavigate={onNavigate} className="related-pill-link">
              All 10 Study Guides
            </PageLink>
            <PageLink view="app" onNavigate={onNavigate} className="related-pill-link">
              Try this in Study Generator
            </PageLink>
          </div>
        )}
      </article>

      <section className="info-card info-spotlight">
        <h2>Key revision tips</h2>
        <ul className="guide-tips-list">
          {guide.tips.map((tip) => (
            <li key={tip}>{tip}</li>
          ))}
        </ul>
      </section>

      <nav className="guide-pager" aria-label="Adjacent study guides">
        {prevGuide ? (
          <PageLink view={prevGuide.view} onNavigate={onNavigate} className="guide-pager-link">
            <span className="eyebrow">Previous guide</span>
            <strong>&larr; {prevGuide.title}</strong>
          </PageLink>
        ) : (
          <PageLink view="studyGuides" onNavigate={onNavigate} className="guide-pager-link">
            <span className="eyebrow">All guides</span>
            <strong>&larr; Back to 10 Study Guides</strong>
          </PageLink>
        )}

        {nextGuide ? (
          <PageLink
            view={nextGuide.view}
            onNavigate={onNavigate}
            className="guide-pager-link guide-pager-next"
          >
            <span className="eyebrow">Next guide</span>
            <strong>{nextGuide.title} &rarr;</strong>
          </PageLink>
        ) : (
          <PageLink
            view="app"
            onNavigate={onNavigate}
            className="guide-pager-link guide-pager-next"
          >
            <span className="eyebrow">Ready to study</span>
            <strong>Open Study Generator &rarr;</strong>
          </PageLink>
        )}
      </nav>
    </PageLayout>
  );
}
