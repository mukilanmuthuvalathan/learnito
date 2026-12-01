import { STUDY_GUIDES } from './studyGuidesData.js';

export const HOME_HEADING = 'Learnito AI Study Notes Generator';
export const HOME_TITLE = 'Learnito AI — Study Notes Generator, Summaries & Quiz';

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
    eyebrow: 'Learnito Study App',
    heading: HOME_HEADING,
    title: HOME_TITLE,
    description:
      'Learnito AI is the official Learnito study notes generator. Turn lecture notes into summaries, key concepts, and practice quizzes you can save offline.'
  },
  chat: {
    view: 'chat',
    path: '/learnito-ai-chat',
    label: 'Learnito AI Chat',
    eyebrow: 'Interactive Study Tutor',
    heading: 'Learnito AI Chat',
    title: 'Learnito AI Chat — Study Tutor, Saved Notes & PDF Help',
    description:
      'Chat with Learnito AI for clear topic explanations, ask questions about your saved Learnito study notes, and upload PDF or JPG files for instant revision help.'
  },
  studyGuides: {
    view: 'studyGuides',
    path: '/study-guides',
    label: 'Study Guides',
    eyebrow: 'Study Guides',
    heading: '10 Learnito AI Study Guides',
    title: 'Learnito Study Guides for Students | Learnito AI',
    description:
      'Browse all 10 Learnito AI study guides for turning lecture notes into summaries, active recall quizzes, focus sessions, and offline revision.'
  },
  howToUse: {
    view: 'howToUse',
    path: '/how-to-use',
    label: 'How to Use',
    eyebrow: 'How to use',
    heading: 'How to use Learnito AI',
    title: 'How to Use Learnito AI Study Notes Generator',
    description:
      'Learn how to paste lecture notes, generate Learnito study notes, practice quiz questions, and save notes offline in Learnito AI.'
  },
  aiStudyNotes: {
    view: 'aiStudyNotes',
    path: '/ai-study-notes-generator',
    label: 'AI Study Notes Generator',
    eyebrow: 'Learnito Study Tool',
    heading: 'Learnito Study Notes Generator',
    title: 'Learnito Study Notes Generator — Free AI Notes | Learnito AI',
    description:
      'Use the Learnito AI study notes generator to convert lecture notes and textbook chapters into exact bullet summaries, key concepts, and practice quizzes.'
  },
  notesSummarizer: {
    view: 'notesSummarizer',
    path: '/notes-summarizer-for-students',
    label: 'Notes Summarizer',
    eyebrow: 'Learnito Study Tool',
    heading: 'Notes Summarizer for Students',
    title: 'Learnito Study Notes Summarizer for Students | Learnito AI',
    description:
      'Summarize lecture notes and textbook content into short exact bullet points for faster revision with Learnito AI.'
  },
  practiceQuiz: {
    view: 'practiceQuiz',
    path: '/practice-quiz-generator',
    label: 'Practice Quiz Generator',
    eyebrow: 'Learnito Study Tool',
    heading: 'Practice Quiz Generator',
    title: 'Learnito Study Practice Quiz Generator | Learnito AI',
    description:
      'Generate practice quiz questions with short, simple answers from your study material using Learnito AI.'
  },
  premium: {
    view: 'premium',
    path: '/premium',
    label: 'Premium Access',
    eyebrow: 'Premium',
    heading: 'Learnito AI Premium',
    title: 'Learnito AI Premium Access — Unlimited Study Notes',
    description:
      'Learnito AI Premium unlocks unlimited study notes generation and Learnito AI Chat for 28 days on the device from which you complete payment.'
  },
  blog: {
    view: 'blog',
    path: '/blog',
    label: 'Study Tips & Blog',
    eyebrow: 'Blog & Study Guides',
    heading: 'Learnito AI Blog',
    title: 'Learnito Study Tips & AI Notes Blog | Learnito AI',
    description:
      'Learnito study tips and dedicated guides for AI study notes, practice quiz generation, and notes summarizing for students.'
  },
  about: {
    view: 'about',
    path: '/about',
    label: 'About',
    eyebrow: 'About Learnito',
    heading: 'About Learnito AI',
    title: 'About Learnito AI — Learnito Study Notes App',
    description:
      'Learn about Learnito AI, the student study notes generator founded by Mukilan Muthuvalathan to help students create smarter notes, summaries, and quizzes.'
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
