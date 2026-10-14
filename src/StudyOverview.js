import React from 'react';

export const HOME_HEADING = 'AI Study Notes, Summaries & Quiz Generator';
export const HOME_TITLE = `${HOME_HEADING} | Learnito`;

const sections = [
  {
    title: 'Turn lecture notes into a study guide',
    body: 'Learnito AI is a study notes generator for students who want to organise lecture notes, textbook passages, and revision material. Paste the content you want to study, give the note a descriptive title, and select Generate. Your guide brings together key summaries, important concepts, and practice quiz questions in one place. Start with a single topic or chapter so you can compare the results with your original material and keep your revision focused.'
  },
  {
    title: 'Read summaries and review important concepts',
    body: 'The Key Summary section breaks down your material into short bullet points. Use these summaries to revisit the main ideas after class or before a test. The Important Concepts section highlights terms worth remembering. When a term is unfamiliar, return to your textbook or lecture notes for its full explanation. Keep the original source nearby: a short summary helps you revise, but it cannot replace the examples, context, and detail in your course material.'
  },
  {
    title: 'Use practice quiz questions for active recall',
    body: 'The quiz generator creates questions and short answers from the material you provide. Try answering each question before reading the supplied answer. Compare your response, identify the ideas you missed, and review those parts of the chapter again. You can repeat this process with another topic to build a regular revision routine. Review every generated answer against your source, especially for definitions, dates, formulas, and examples that your teacher expects you to know.'
  },
  {
    title: 'Save notes and build a focused study routine',
    body: 'Select Save offline to keep a generated guide in the Saved notes library on this browser and device. Open a saved note when you want to revisit it without generating a new guide. Saved notes are stored locally, so clearing browser data or changing devices can remove access to them. The Focus Timer adds a 25-minute study session with start, pause, and reset controls. Choose one topic for the session, then take a short break before returning to revision.'
  },
  {
    title: 'Get started with Learnito AI',
    body: 'Free users can generate 10 study notes per month on their device. Premium access enables unlimited generation for 28 days after activation. Read the usage guide for the steps, or visit the premium page for activation details. You can also learn more about the notes summarizer and practice quiz generator using the links below. For feedback or help using the app, use the Feedback link to email Learnito support.'
  }
];

const links = [
  ['/how-to-use', 'How to use Learnito AI'],
  ['/ai-study-notes-generator', 'AI study notes generator'],
  ['/notes-summarizer-for-students', 'Notes summarizer'],
  ['/practice-quiz-generator', 'Practice quiz generator'],
  ['/premium', 'Premium access'],
  ['/about', 'About Learnito AI'],
  ['/blog', 'Study tips'],
  ['/privacy-policy', 'Privacy policy'],
  ['/terms-and-conditions', 'Terms and conditions']
];

// Shared by the build-time HTML and the interactive app, keeping the guide identical.
export default function StudyOverview() {
  return React.createElement('section', { className: 'study-overview', 'aria-label': 'Learnito AI study guide' },
    sections.map(({ title, body }) => React.createElement('article', { key: title },
      React.createElement('h2', null, title),
      React.createElement('p', null, body)
    )),
    React.createElement('nav', { className: 'study-links', 'aria-label': 'Learnito AI guides and information' },
      links.map(([href, label]) => React.createElement('a', { href, key: href }, label))
    ),
    React.createElement('p', { className: 'study-creator' },
      'Learnito AI was founded by ',
      React.createElement('a', { href: 'https://mukilangenai.vercel.app/' }, 'Mukilan Muthuvalathan'),
      '. Visit the founder\u2019s portfolio to learn more about his projects.'
    )
  );
}
