import React from 'react';
import {
  HOME_HEADING,
  HOME_TITLE,
  buildRouteHref,
  shouldInterceptNavigation
} from './routes.js';

export { HOME_HEADING, HOME_TITLE };

export const STUDY_OVERVIEW_LINKS = [
  ['chat', 'Learnito AI chat'],
  ['studyGuides', 'Learnito study guides'],
  ['howToUse', 'How to use Learnito AI'],
  ['aiStudyNotes', 'Learnito study notes generator'],
  ['notesSummarizer', 'Learnito notes summarizer'],
  ['practiceQuiz', 'Practice quiz generator'],
  ['premium', 'Premium access'],
  ['about', 'About Learnito AI'],
  ['blog', 'Learnito study tips'],
  ['privacyPolicy', 'Privacy policy'],
  ['termsConditions', 'Terms and conditions'],
  ['privacyTerms', 'Privacy and terms overview'],
  ['contact', 'Contact and support']
];

export default function StudyOverview({ onNavigate, baseUrl = '/', showLinks = true } = {}) {
  if (!showLinks) return null;

  function makeLinkProps(view, className) {
    const href = buildRouteHref(view, baseUrl);
    const props = { href };
    if (className) props.className = className;
    if (onNavigate) {
      props.onClick = (event) => {
        if (!shouldInterceptNavigation(event)) return;
        event.preventDefault();
        onNavigate(view);
      };
    }
    return props;
  }

  return React.createElement(
    'section',
    { className: 'study-overview study-overview-compact', 'aria-label': 'Learnito AI pages' },
    React.createElement(
      'nav',
      { className: 'study-links', 'aria-label': 'Learnito AI guides and information' },
      STUDY_OVERVIEW_LINKS.map(([view, label]) =>
        React.createElement('a', { ...makeLinkProps(view), key: view }, label)
      )
    )
  );
}
