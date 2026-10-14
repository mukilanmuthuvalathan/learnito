import React from 'react';

export const HOME_HEADING = 'AI Study Notes, Summaries & Quiz Generator';
export const HOME_TITLE = `${HOME_HEADING} | Learnito`;

const sections = [
  {
    title: 'Turn lecture notes into a study guide',
    relatedLink: ['/how-to-use', 'Read the step-by-step guide'],
    body: 'Learnito AI is a study notes generator for students who want to organise lecture notes, textbook passages, and revision material. Paste the content you want to study, give the note a descriptive title, and select Generate. Your guide brings together key summaries, important concepts, and practice quiz questions in one place. Start with a single topic or chapter so you can compare the results with your original material and keep your revision focused.'
  },
  {
    title: 'Read summaries and review important concepts',
    body: 'The Key Summary section breaks down your material into short bullet points. Use these summaries to revisit the main ideas after class or before a test. The Important Concepts section highlights terms worth remembering. When a term is unfamiliar, return to your textbook or lecture notes for its full explanation. Keep the original source nearby: a short summary helps you revise, but it cannot replace the examples, context, and detail in your course material.'
  },
  {
    title: 'Use practice quiz questions for active recall',
    relatedLink: ['/practice-quiz-generator', 'Explore question and answer practice'],
    body: 'The quiz generator creates questions and short answers from the material you provide. Try answering each question before reading the supplied answer. Compare your response, identify the ideas you missed, and review those parts of the chapter again. You can repeat this process with another topic to build a regular revision routine. Review every generated answer against your source, especially for definitions, dates, formulas, and examples that your teacher expects you to know.'
  },
  {
    title: 'Save notes and build a focused study routine',
    body: 'Select Save offline to keep a generated guide in the Saved notes library on this browser and device. Open a saved note when you want to revisit it without generating a new guide. Saved notes are stored locally, so clearing browser data or changing devices can remove access to them. The Focus Timer adds a 25-minute study session with start, pause, and reset controls. Choose one topic for the session, then take a short break before returning to revision.'
  },
  {
    title: 'Get started with Learnito AI',
    body: 'Free users can generate 10 study notes per month on their device. Premium access enables unlimited generation for 28 days after activation. Read the usage guide for the steps, or visit the premium page for activation details. You can also learn more about the notes summarizer and practice quiz generator using the links below. For feedback or help using the app, use the Feedback link to email Learnito support.'
  },
  {
    title: 'Prepare clear source material',
    body: 'Choose a passage that explains the topic in complete sentences. Include the definitions, examples, and relationships you need to remember. Remove repeated page headers, footers, and unrelated text before pasting. If you copy from a document, check that words and sentences appear in the correct order. A list of isolated keywords gives the generator less context than a short explanation. Use a title such as Biology: Photosynthesis rather than an unclear label. A descriptive title also makes the saved guide easier to find during your next revision session.'
  },
  {
    title: 'Example: revise a photosynthesis chapter',
    body: 'Start by pasting a paragraph from your chapter about photosynthesis. Include the role of sunlight, chlorophyll, carbon dioxide, and water if these are covered in your lesson. Generate a guide and compare its summary with the paragraph. Explain the process aloud using your own words. Next, answer a practice question without looking at its answer. If you miss the role of an input or confuse a term, revisit that sentence in the chapter. Save the guide with a clear title and review it again after your next biology class.'
  },
  {
    title: 'Plan a complete focus session',
    body: 'Before starting the timer, choose a goal you can finish in one sitting. For example, aim to explain three concepts or answer five questions from a saved guide. Spend the first few minutes reading the summary. Use the middle of the session to practise recalling answers and checking them against your notes. Finish by writing down the ideas that still need attention. Pause the timer if you need to step away. When the session ends, take a break and choose a goal for your next session based on what you found difficult.'
  },
  {
    title: 'Use the guide alongside your subject work',
    body: 'Different subjects need different kinds of practice. For history, compare the summary with your source timeline and explain how events connect. For science, check definitions and describe each stage of a process. For mathematics, use the guide to review explanations, then solve the original exercises yourself. Keep diagrams, worked calculations, and other visual examples available in your textbook. Pasted text may not capture all of their detail. Your teacher\u2019s syllabus and marking guidance can help you decide which topics deserve more revision time before a test.'
  },
  {
    title: 'Troubleshoot a study guide or saved note',
    relatedLink: ['/privacy-policy', 'Read about saved-note privacy'],
    body: 'If the result is too brief, check whether you pasted enough explanation to describe the topic. Add relevant sentences from your source and generate a fresh guide. If a question seems unclear, read the original passage before using its answer. When a saved note is missing, check that you opened the same browser and device used to save it. Private browsing sessions may not retain notes after closing. Keep your original study material separately so you can recreate a guide if needed. For an app error, email support with the steps you followed and the message shown.'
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
  ['/terms-and-conditions', 'Terms and conditions'],
  ['/privacy-policy-terms', 'Privacy and terms overview']
];

// Shared by the build-time HTML and the interactive app, keeping the guide identical.
export default function StudyOverview() {
  return React.createElement('section', { className: 'study-overview', 'aria-label': 'Learnito AI study guide' },
    sections.map(({ title, body, relatedLink }) => React.createElement('article', { key: title },
      React.createElement('h2', null, title),
      React.createElement('p', null, body,
        relatedLink && React.createElement(React.Fragment, null, ' ',
          React.createElement('a', { className: 'study-section-link', href: relatedLink[0] }, relatedLink[1])
        )
      )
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
