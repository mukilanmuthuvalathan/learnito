import { STUDY_GUIDES } from './studyGuidesData.js';

export const HOME_HEADING = 'AI Study Notes, Summaries & Quiz Generator';
export const HOME_TITLE = `${HOME_HEADING} | Learnito`;

export const SITE_ORIGIN = 'https://learnitoai.vercel.app';
export const SUPPORT_EMAIL = 'learnitoai@gmail.com';
export const SUPPORT_MAIL_LINK = 'mailto:learnitoai@gmail.com?subject=Learnito%20AI%20Feedback%20and%20Support';
export const RAZORPAY_PREMIUM_LINK = 'https://rzp.io/rzp/GHEvibw9';
export const WHATSAPP_PREMIUM_LINK = 'https://wa.me/message/6FSCTMUBFVESK1?src=qr';
export const FOUNDER_PORTFOLIO_URL = 'https://mukilangenai.vercel.app/';
export const MOXFORGE_URL = 'https://moxforge.vercel.app/';

const GUIDE_ROUTES = Object.fromEntries(
  STUDY_GUIDES.map((guide) => [
    guide.view,
    {
      view: guide.view,
      path: guide.path,
      label: guide.title,
      eyebrow: guide.eyebrow,
      heading: guide.title,
      title: guide.metaTitle,
      description: guide.description
    }
  ])
);

export const PAGE_ROUTES = {
  app: {
    view: 'app',
    path: '/',
    label: 'Study Generator',
    eyebrow: 'PWA Study Tool',
    heading: HOME_HEADING,
    title: HOME_TITLE,
    description:
      'Generate exact key summaries, important concepts, and practice quiz questions from study material. Save notes offline with Learnito AI.'
  },
  chat: {
    view: 'chat',
    path: '/learnito-ai-chat',
    label: 'Learnito AI Chat',
    eyebrow: 'Interactive Study Tutor',
    heading: 'Learnito AI Chat',
    title: 'Learnito AI Chat — Topic Explanations, Saved Notes & PDF/JPG Study Help',
    description:
      'Chat with Learnito AI for clear topic explanations, ask questions about your saved notes, and upload PDF or JPG study materials for instant revision help.'
  },
  studyGuides: {
    view: 'studyGuides',
    path: '/study-guides',
    label: 'Study Guides',
    eyebrow: 'Study Guides',
    heading: '10 Learnito AI Study Guides',
    title: '10 Study Guides for Students | Learnito AI',
    description:
      'Browse all 10 Learnito AI study guides for turning lecture notes into summaries, active recall quizzes, focus sessions, and offline revision.'
  },
  howToUse: {
    view: 'howToUse',
    path: '/how-to-use',
    label: 'How to Use',
    eyebrow: 'How to use',
    heading: 'How to use Learnito AI',
    title: 'How to Use Learnito AI',
    description:
      'Learn how to paste notes, generate summaries, practice quiz questions, and save study notes offline in Learnito AI.'
  },
  aiStudyNotes: {
    view: 'aiStudyNotes',
    path: '/ai-study-notes-generator',
    label: 'AI Study Notes Generator',
    eyebrow: 'Study tool guide',
    heading: 'AI Study Notes Generator',
    title: 'AI Study Notes Generator | Learnito',
    description:
      'Use Learnito AI to convert study material into exact bullet notes, important concepts, and practice questions.'
  },
  notesSummarizer: {
    view: 'notesSummarizer',
    path: '/notes-summarizer-for-students',
    label: 'Notes Summarizer',
    eyebrow: 'Study tool guide',
    heading: 'Notes Summarizer for Students',
    title: 'Notes Summarizer for Students | Learnito',
    description:
      'Summarize lecture notes and textbook content into short exact bullet points for faster revision with Learnito AI.'
  },
  practiceQuiz: {
    view: 'practiceQuiz',
    path: '/practice-quiz-generator',
    label: 'Practice Quiz Generator',
    eyebrow: 'Study tool guide',
    heading: 'Practice Quiz Generator',
    title: 'Practice Quiz Generator for Students | Learnito',
    description:
      'Generate practice quiz questions with short, simple answers from your study material using Learnito AI.'
  },
  premium: {
    view: 'premium',
    path: '/premium',
    label: 'Premium Access',
    eyebrow: 'Premium',
    heading: 'Learnito AI Premium',
    title: 'Learnito AI Premium Access',
    description:
      'Learnito AI premium gives unlimited note generation for 28 days after admin activation by device ID.'
  },
  blog: {
    view: 'blog',
    path: '/blog',
    label: 'Study Tips & Blog',
    eyebrow: 'Blog & Study Guides',
    heading: 'Learnito AI Blog',
    title: 'Learnito AI Blog for Students',
    description:
      'Study tips and dedicated guides for AI study notes, practice quiz generation, and notes summarizing for students.'
  },
  about: {
    view: 'about',
    path: '/about',
    label: 'About',
    eyebrow: 'About Learnito',
    heading: 'About Learnito AI',
    title: 'About Learnito AI',
    description:
      'Learn about Learnito AI, founded by Mukilan Muthuvalathan to help students create smarter notes, summaries, and quizzes.'
  },
  privacyPolicy: {
    view: 'privacyPolicy',
    path: '/privacy-policy',
    label: 'Privacy Policy',
    eyebrow: 'Legal',
    heading: 'Privacy Policy',
    title: 'Learnito AI Privacy Policy',
    description:
      'Read the Learnito AI privacy policy covering saved notes, analytics, cookies, and student-friendly data protection.'
  },
  termsConditions: {
    view: 'termsConditions',
    path: '/terms-and-conditions',
    label: 'Terms & Conditions',
    eyebrow: 'Legal',
    heading: 'Terms & Conditions',
    title: 'Learnito AI Terms and Conditions',
    description:
      'Read Learnito AI terms for educational use, user responsibilities, premium access, payments, and liability limits.'
  },
  privacyTerms: {
    view: 'privacyTerms',
    path: '/privacy-policy-terms',
    label: 'Privacy & Terms Overview',
    eyebrow: 'Privacy and terms',
    heading: 'Privacy Policy and Terms',
    title: 'Learnito AI Privacy Policy and Terms',
    description:
      'Simple student-friendly privacy and terms overview for using Learnito AI study notes generator.'
  },
  contact: {
    view: 'contact',
    path: '/contact-received',
    label: 'Contact & Support',
    eyebrow: 'Contact & Support',
    heading: 'Contact Learnito AI',
    title: 'Learnito AI Contact & Support',
    description:
      'Contact Learnito AI support for feedback, troubleshooting, or premium activation assistance.'
  },
  ...GUIDE_ROUTES,
  admin: {
    view: 'admin',
    path: '/admin',
    label: 'Admin',
    eyebrow: 'Admin',
    heading: 'Premium dashboard',
    title: 'Learnito AI Admin',
    description: 'Private Learnito AI admin panel.'
  }
};

export const PRIMARY_NAV_VIEWS = [
  'app',
  'chat',
  'studyGuides',
  'howToUse',
  'blog',
  'premium',
  'about',
  'contact'
];

export const STUDY_TOOL_VIEWS = ['aiStudyNotes', 'notesSummarizer', 'practiceQuiz'];

export const LEGAL_VIEWS = ['privacyPolicy', 'termsConditions', 'privacyTerms'];

export const STUDY_GUIDE_VIEWS = STUDY_GUIDES.map((guide) => guide.view);

export const ALL_PUBLIC_PAGE_VIEWS = [
  'chat',
  'studyGuides',
  'howToUse',
  'aiStudyNotes',
  'notesSummarizer',
  'practiceQuiz',
  'premium',
  'blog',
  'about',
  'privacyPolicy',
  'termsConditions',
  'privacyTerms',
  'contact',
  ...STUDY_GUIDE_VIEWS
];

export const STATIC_PRERENDER_VIEWS = [...ALL_PUBLIC_PAGE_VIEWS, 'admin'];

export function normalizeBaseUrl(baseUrl = '/') {
  if (!baseUrl || baseUrl === '/') return '/';
  const withLeading = baseUrl.startsWith('/') ? baseUrl : `/${baseUrl}`;
  return withLeading.endsWith('/') ? withLeading : `${withLeading}/`;
}

export function normalizePathname(pathname = '/', baseUrl = '/') {
  const cleanBase = normalizeBaseUrl(baseUrl);
  let rawPath = String(pathname || '/').split(/[?#]/)[0] || '/';

  if (cleanBase !== '/' && rawPath.startsWith(cleanBase.slice(0, -1))) {
    rawPath = rawPath.slice(cleanBase.length - 1) || '/';
  }

  rawPath = rawPath.replace(/\/index\.html$/i, '') || '/';

  if (rawPath.length > 1 && rawPath.endsWith('/')) {
    rawPath = rawPath.slice(0, -1);
  }

  return rawPath.startsWith('/') ? rawPath : `/${rawPath}`;
}

export function resolveViewFromPath(pathname = '/', baseUrl = '/') {
  const normalized = normalizePathname(pathname, baseUrl);
  const match = Object.values(PAGE_ROUTES).find((route) => route.path === normalized);
  return match ? match.view : 'app';
}

export function buildRouteHref(view, baseUrl = '/') {
  const route = PAGE_ROUTES[view] || PAGE_ROUTES.app;
  const cleanBase = normalizeBaseUrl(baseUrl);

  if (route.path === '/') {
    return cleanBase;
  }

  return `${cleanBase}${route.path.replace(/^\//, '')}`;
}

export function getPageMeta(view) {
  return PAGE_ROUTES[view] || PAGE_ROUTES.app;
}

export function getCanonicalUrl(view) {
  const route = getPageMeta(view);
  return `${SITE_ORIGIN}${route.path}`;
}

export function shouldInterceptNavigation(event) {
  if (!event) return false;
  if (event.defaultPrevented) return false;
  if (event.button !== 0) return false;
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return false;
  return true;
}
