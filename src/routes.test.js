import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ALL_PUBLIC_PAGE_VIEWS,
  LEGAL_VIEWS,
  PAGE_ROUTES,
  PRIMARY_NAV_VIEWS,
  STATIC_PRERENDER_VIEWS,
  STUDY_GUIDE_VIEWS,
  STUDY_TOOL_VIEWS,
  buildRouteHref,
  getCanonicalUrl,
  getPageMeta,
  resolveViewFromPath
} from './routes.js';
import { STUDY_OVERVIEW_LINKS } from './StudyOverview.js';
import { STUDY_GUIDES } from './studyGuidesData.js';

test('every route has a unique path, title, heading, and description', () => {
  const paths = new Set();
  const titles = new Set();

  for (const [view, route] of Object.entries(PAGE_ROUTES)) {
    assert.equal(route.view, view);
    assert.ok(route.path.startsWith('/'), `${view} path must start with /`);
    assert.ok(route.title.length > 5, `${view} must have a title`);
    assert.ok(route.heading.length > 3, `${view} must have a heading`);
    assert.ok(route.description.length > 10, `${view} must have a description`);
    assert.ok(!paths.has(route.path), `duplicate route path: ${route.path}`);
    assert.ok(!titles.has(route.title), `duplicate route title: ${route.title}`);
    paths.add(route.path);
    titles.add(route.title);
  }
});

test('resolveViewFromPath handles root, trailing slashes, index.html, and GitHub Pages base', () => {
  assert.equal(resolveViewFromPath('/'), 'app');
  assert.equal(resolveViewFromPath('/about'), 'about');
  assert.equal(resolveViewFromPath('/about/'), 'about');
  assert.equal(resolveViewFromPath('/how-to-use/index.html'), 'howToUse');
  assert.equal(resolveViewFromPath('/study-guides'), 'studyGuides');
  assert.equal(resolveViewFromPath('/learnito/study-guides/', '/learnito/'), 'studyGuides');
  assert.equal(resolveViewFromPath('/turn-lecture-notes-into-a-study-guide'), 'guideLectureNotes');
  assert.equal(resolveViewFromPath('/learnito/troubleshoot-study-guide-saved-note/', '/learnito/'), 'guideTroubleshoot');
  assert.equal(resolveViewFromPath('/learnito/premium/', '/learnito/'), 'premium');
  assert.equal(resolveViewFromPath('/learnito/', '/learnito/'), 'app');
  assert.equal(resolveViewFromPath('/learnito/privacy-policy/index.html', '/learnito/'), 'privacyPolicy');
  assert.equal(resolveViewFromPath('/unknown-path'), 'app');
});

test('buildRouteHref generates clean base-aware hrefs for Vercel and GitHub Pages', () => {
  assert.equal(buildRouteHref('app', '/'), '/');
  assert.equal(buildRouteHref('about', '/'), '/about');
  assert.equal(buildRouteHref('studyGuides', '/'), '/study-guides');
  assert.equal(buildRouteHref('studyGuides', '/learnito/'), '/learnito/study-guides');
  assert.equal(buildRouteHref('guideLectureNotes', '/'), '/turn-lecture-notes-into-a-study-guide');
  assert.equal(buildRouteHref('app', '/learnito/'), '/learnito/');
  assert.equal(buildRouteHref('howToUse', '/learnito/'), '/learnito/how-to-use');
  assert.equal(buildRouteHref('contact', '/learnito/'), '/learnito/contact-received');
});

test('every StudyOverview, study guide, primary nav, study tool, and legal link resolves to a registered separate page', () => {
  assert.equal(STUDY_GUIDES.length, 10);
  assert.equal(STUDY_GUIDE_VIEWS.length, 10);

  const allLinkedViews = new Set([
    ...PRIMARY_NAV_VIEWS,
    ...STUDY_TOOL_VIEWS,
    ...LEGAL_VIEWS,
    ...STUDY_GUIDE_VIEWS,
    ...STUDY_OVERVIEW_LINKS.map(([view]) => view)
  ]);

  for (const view of allLinkedViews) {
    const meta = getPageMeta(view);
    assert.equal(meta.view, view, `missing route metadata for ${view}`);
    assert.equal(resolveViewFromPath(meta.path), view, `path ${meta.path} did not resolve back to ${view}`);
    if (view !== 'app') {
      assert.ok(
        STATIC_PRERENDER_VIEWS.includes(view),
        `${view} must be included in STATIC_PRERENDER_VIEWS for static HTML output`
      );
      assert.ok(
        ALL_PUBLIC_PAGE_VIEWS.includes(view),
        `${view} must be included in ALL_PUBLIC_PAGE_VIEWS`
      );
    }
  }
});

test('canonical URLs match learnitoai.vercel.app domain and route path', () => {
  assert.equal(getCanonicalUrl('app'), 'https://learnitoai.vercel.app/');
  assert.equal(getCanonicalUrl('chat'), 'https://learnitoai.vercel.app/learnito-ai-chat');
  assert.equal(getCanonicalUrl('practiceQuiz'), 'https://learnitoai.vercel.app/practice-quiz-generator');
  assert.equal(getCanonicalUrl('guideFocusSession'), 'https://learnitoai.vercel.app/plan-a-complete-focus-session');
  assert.equal(getCanonicalUrl('termsConditions'), 'https://learnitoai.vercel.app/terms-and-conditions');
});

test('Learnito AI Chat is located second in primary navigation right next to Study Generator and avoids third-party model branding', () => {
  assert.equal(PRIMARY_NAV_VIEWS[0], 'app');
  assert.equal(PRIMARY_NAV_VIEWS[1], 'chat');
  assert.equal(PAGE_ROUTES.chat.label, 'Learnito AI Chat');
  assert.equal(resolveViewFromPath('/learnito-ai-chat'), 'chat');
  assert.equal(resolveViewFromPath('/learnito/learnito-ai-chat/', '/learnito/'), 'chat');
  assert.equal(buildRouteHref('chat', '/'), '/learnito-ai-chat');
  assert.equal(buildRouteHref('chat', '/learnito/'), '/learnito/learnito-ai-chat');

  for (const route of Object.values(PAGE_ROUTES)) {
    const combined = `${route.label} ${route.heading} ${route.title} ${route.description}`;
    assert.ok(!/gemini/i.test(combined), `route ${route.view} must not mention Gemini`);
  }
});
