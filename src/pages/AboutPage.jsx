import React from 'react';
import PageLayout, { PageLink } from './PageLayout.jsx';
import { FOUNDER_PORTFOLIO_URL } from '../routes.js';

const SECTIONS = [
  {
    title: 'What Learnito does',
    body: 'Students paste study material and Learnito creates key summaries, important concepts, and practice quiz questions with simple answers.'
  },
  {
    title: 'Founder',
    body: 'Learnito was founded by Mukilan Muthuvalathan, Founder and CEO of Learnito.'
  },
  {
    title: 'Mission',
    body: 'The mission of Learnito is to make studying faster, easier, and more useful for students on phone, tablet, laptop, and desktop.'
  },
  {
    title: 'Offline-first study',
    body: 'Learnito supports offline saved notes on the same device, so students can continue revision without needing to reload everything.'
  }
];

export default function AboutPage({ onNavigate }) {
  return (
    <PageLayout
      view="about"
      eyebrow="About Learnito"
      title="About Learnito AI"
      intro="Learnito AI Study Notes Generator helps students revise faster by converting study material into clear notes and practice questions."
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
        <h2>Explore Learnito pages</h2>
        <p>
          Visit the founder&apos;s portfolio at{' '}
          <a className="study-section-link" href={FOUNDER_PORTFOLIO_URL} target="_blank" rel="noopener noreferrer">
            mukilangenai.vercel.app
          </a>
          , follow the{' '}
          <PageLink view="howToUse" onNavigate={onNavigate} className="study-section-link">
            step-by-step usage guide
          </PageLink>
          , or review{' '}
          <PageLink view="premium" onNavigate={onNavigate} className="study-section-link">
            Premium access details
          </PageLink>
          .
        </p>
      </section>
    </PageLayout>
  );
}
