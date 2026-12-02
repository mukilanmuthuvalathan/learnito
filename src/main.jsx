import React, { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import {
  BookOpen,
  Brain,
  CheckCircle2,
  Copy,
  Highlighter,
  MonitorDown,
  Mail,
  Loader2,
  Plus,
  Save,
  Share2,
  Sparkles,
  Trash2
} from 'lucide-react';
import './styles.css';
import {
  activatePremiumCode,
  detectRazorpayPaymentFromUrl,
  getOrCreateDeviceId,
  getPendingRazorpayCheckout,
  getUsageStatus,
  incrementUsage,
  verifyAndActivateRazorpayPayment
} from './premium.js';
import FocusTimer from './FocusTimer.jsx';
import { AuthProvider, useAuth } from './AuthContext.jsx';
import { AuthModal, AuthTopbarControls } from './AuthModal.jsx';
import { RazorpayPaymentSection } from './PaymentSection.jsx';
import { PageLink } from './pages/PageLayout.jsx';
import {
  FOUNDER_PORTFOLIO_URL,
  HOME_HEADING,
  HOME_TITLE,
  MOXFORGE_URL,
  PAGE_ROUTES,
  PRIMARY_NAV_VIEWS,
  SUPPORT_MAIL_LINK,
  WHATSAPP_PREMIUM_LINK,
  buildRouteHref,
  getCanonicalUrl,
  getPageMeta,
  resolveViewFromPath
} from './routes.js';

const sampleText =
  'Photosynthesis is the process by which plants convert light energy into chemical energy. Chlorophyll absorbs sunlight, carbon dioxide enters through stomata, and water is absorbed by roots. In the chloroplasts, light-dependent reactions create ATP and NADPH, while the Calvin cycle uses carbon dioxide to produce glucose. Oxygen is released as a byproduct.';
const SHARE_URL = 'https://learnitoai.vercel.app/';
const SHARE_TEXT =
  'Try Learnito AI Study Notes Generator: summaries, concepts, and quiz questions from study material.';

const AdminPanel = lazy(() => import('./AdminPanel.jsx'));
const PAGE_COMPONENTS = {
  about: lazy(() => import('./pages/AboutPage.jsx')),
  aiStudyNotes: lazy(() => import('./pages/AiStudyNotesPage.jsx')),
  blog: lazy(() => import('./pages/BlogPage.jsx')),
  chat: lazy(() => import('./pages/LearnitoChatPage.jsx')),
  contact: lazy(() => import('./pages/ContactPage.jsx')),
  guideActiveRecall: lazy(() => import('./pages/guides/ActiveRecallQuizPage.jsx')),
  guideFocusSession: lazy(() => import('./pages/guides/FocusSessionPage.jsx')),
  guideGetStarted: lazy(() => import('./pages/guides/GetStartedPage.jsx')),
  guideLectureNotes: lazy(() => import('./pages/guides/TurnLectureNotesPage.jsx')),
  guidePhotosynthesisExample: lazy(() => import('./pages/guides/PhotosynthesisExamplePage.jsx')),
  guidePrepareSource: lazy(() => import('./pages/guides/PrepareSourceMaterialPage.jsx')),
  guideSaveRoutine: lazy(() => import('./pages/guides/SaveNotesRoutinePage.jsx')),
  guideSubjectWork: lazy(() => import('./pages/guides/SubjectWorkPage.jsx')),
  guideSummariesConcepts: lazy(() => import('./pages/guides/ReadSummariesPage.jsx')),
  guideTroubleshoot: lazy(() => import('./pages/guides/TroubleshootNotesPage.jsx')),
  howToUse: lazy(() => import('./pages/HowToUsePage.jsx')),
  notesSummarizer: lazy(() => import('./pages/NotesSummarizerPage.jsx')),
  practiceQuiz: lazy(() => import('./pages/PracticeQuizPage.jsx')),
  premium: lazy(() => import('./pages/PremiumPage.jsx')),
  privacyPolicy: lazy(() => import('./pages/PrivacyPolicyPage.jsx')),
  privacyTerms: lazy(() => import('./pages/PrivacyTermsPage.jsx')),
  studyGuides: lazy(() => import('./pages/StudyGuidesPage.jsx')),
  termsConditions: lazy(() => import('./pages/TermsConditionsPage.jsx'))
};

const ASSET_BASE = import.meta.env.BASE_URL;
const GA_MEASUREMENT_ID = 'G-5V26Y64H1J';

let learnitoSwRefreshing = false;
if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
  const hadController = Boolean(navigator.serviceWorker.controller);
  const triggerSafeReload = () => {
    if (learnitoSwRefreshing) return;
    learnitoSwRefreshing = true;
    window.location.reload();
  };

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController) return;
    triggerSafeReload();
  });

  navigator.serviceWorker.addEventListener('message', (event) => {
    if (event?.data?.type === 'LEARNITO_SW_ACTIVATED' && hadController) {
      if (!sessionStorage.getItem('learnito_sw_reloaded_v4')) {
        sessionStorage.setItem('learnito_sw_reloaded_v4', '1');
        triggerSafeReload();
      }
    }
  });
}

const updateServiceWorker = registerSW({
  immediate: true,
  onNeedRefresh() {
    window.dispatchEvent(new Event('learnito-update-ready'));
    updateServiceWorker(true).catch(() => {});
  },
  onRegisteredSW(_, registration) {
    if (!registration) return;

    const checkSwUpdate = () => {
      registration.update().catch(() => {});
      if (registration.waiting) {
        registration.waiting.postMessage({ type: 'SKIP_WAITING' });
      }
    };

    checkSwUpdate();

    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        checkSwUpdate();
      }
    });

    window.addEventListener('pageshow', checkSwUpdate);
    window.addEventListener('focus', checkSwUpdate);
    window.addEventListener('online', checkSwUpdate);

    window.setInterval(checkSwUpdate, 15 * 60 * 1000);
  }
});

function loadStudyAi() {
  return import('./studyAi.js');
}

function loadStorage() {
  return import('./storage.js');
}

function loadAnalyticsWhenReady() {
  if (typeof window === 'undefined' || window.__learnitoAnalyticsLoaded) return;

  window.__learnitoAnalyticsLoaded = true;

  const loadAnalytics = () => {
    window.dataLayer = window.dataLayer || [];
    window.gtag = function gtag() {
      window.dataLayer.push(arguments);
    };
    window.gtag('js', new Date());
    window.gtag('config', GA_MEASUREMENT_ID);

    const script = document.createElement('script');
    script.async = true;
    script.src = `https://www.googletagmanager.com/gtag/js?id=${GA_MEASUREMENT_ID}`;
    document.head.appendChild(script);
  };

  const interactionEvents = ['pointerdown', 'keydown', 'touchstart'];
  const cleanup = () => {
    interactionEvents.forEach((eventName) => {
      window.removeEventListener(eventName, loadOnce);
    });
  };

  const loadOnce = () => {
    cleanup();
    loadAnalytics();
  };

  interactionEvents.forEach((eventName) => {
    window.addEventListener(eventName, loadOnce, { once: true, passive: true });
  });
}

function updatePageMeta(view) {
  if (typeof document === 'undefined') return;

  const meta = getPageMeta(view);
  const canonicalUrl = getCanonicalUrl(view);
  document.title = meta.title;

  const setMeta = (selector, attr, value) => {
    const node = document.querySelector(selector);
    if (node) node.setAttribute(attr, value);
  };

  setMeta('meta[name="description"]', 'content', meta.description);
  setMeta(
    'meta[name="robots"]',
    'content',
    view === 'admin' ? 'noindex, nofollow' : 'index, follow, max-image-preview:large, max-snippet:-1'
  );
  setMeta('link[rel="canonical"]', 'href', canonicalUrl);
  setMeta('meta[property="og:title"]', 'content', meta.title);
  setMeta('meta[property="og:description"]', 'content', meta.description);
  setMeta('meta[property="og:url"]', 'content', canonicalUrl);
  setMeta('meta[name="twitter:title"]', 'content', meta.title);
  setMeta('meta[name="twitter:description"]', 'content', meta.description);
}

function App() {
  const { user, authReady } = useAuth();
  const [sourceText, setSourceText] = useState(sampleText);
  const [title, setTitle] = useState('Photosynthesis review');
  const [notes, setNotes] = useState([]);
  const [activeNoteId, setActiveNoteId] = useState(null);
  const [guide, setGuide] = useState(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [deviceId, setDeviceId] = useState('');
  const [premiumCode, setPremiumCode] = useState('');
  const [usage, setUsage] = useState({ count: 0, limit: 10, premiumActive: false });
  const [status, setStatus] = useState('Ready offline');
  const [copied, setCopied] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [installPrompt, setInstallPrompt] = useState(null);
  const [installReady, setInstallReady] = useState(false);
  const [installHelp, setInstallHelp] = useState('');
  const [updateAvailable, setUpdateAvailable] = useState(false);
  const [view, setView] = useState(() => resolveViewFromPath(window.location.pathname, ASSET_BASE));
  const limitReached = !usage.premiumActive && usage.count >= usage.limit;

  useEffect(() => {
    function handlePremiumSync() {
      setUsage(getUsageStatus());
    }
    window.addEventListener('learnito-premium-updated', handlePremiumSync);
    window.addEventListener('storage', handlePremiumSync);
    return () => {
      window.removeEventListener('learnito-premium-updated', handlePremiumSync);
      window.removeEventListener('storage', handlePremiumSync);
    };
  }, []);

  useEffect(() => {
    setUsage(getUsageStatus(user?.email || ''));
  }, [user?.email]);

  useEffect(() => {
    const pending = getPendingRazorpayCheckout();
    const detected = detectRazorpayPaymentFromUrl(window.location.search);
    if (!detected.detected) return;

    const targetView = pending?.returnView === 'chat' ? 'chat' : 'app';
    const targetHref = buildRouteHref(targetView, ASSET_BASE);
    window.history.replaceState({}, '', targetHref);

    verifyAndActivateRazorpayPayment({
      paymentId: detected.paymentId,
      paymentLinkId: detected.paymentLinkId,
      paymentLinkReferenceId: detected.paymentLinkReferenceId,
      paymentLinkStatus: detected.paymentLinkStatus,
      signature: detected.signature
    }).then((res) => {
      setUsage(getUsageStatus());
      if (res.ok) {
        setView(targetView);
        setMessage('Razorpay payment verified! Premium is now active on this device for 28 days.');
        setError('');
        setStatus('Premium is activated');
      } else if (res.pendingVerification) {
        setMessage(
          res.message ||
            `Payment ID ${detected.paymentId} submitted for verification. Premium activates once confirmed.`
        );
        setError('');
        setStatus('Payment verification pending');
      } else if (res.error) {
        setError(res.error);
        setStatus('Premium activation blocked');
      }
    });
  }, []);

  useEffect(() => {
    loadAnalyticsWhenReady();
    const currentDeviceId = getOrCreateDeviceId();
    setDeviceId(currentDeviceId);
    setUsage(getUsageStatus());
    handlePremiumActivationLink(currentDeviceId);

    const loadSavedNotes = () => {
      loadStorage()
        .then(({ getNotes }) => getNotes())
        .then((storedNotes) => {
          setNotes(storedNotes);
          if (storedNotes[0]) {
            openNote(storedNotes[0]);
          }
        });
    };

    if ('requestIdleCallback' in window) {
      window.requestIdleCallback(loadSavedNotes, { timeout: 2500 });
    } else {
      window.setTimeout(loadSavedNotes, 900);
    }
  }, []);

  useEffect(() => {
    updatePageMeta(view);
  }, [view]);

  useEffect(() => {
    function handlePopState() {
      setView(resolveViewFromPath(window.location.pathname, ASSET_BASE));
      window.scrollTo(0, 0);
    }

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  useEffect(() => {
    function handleBeforeInstallPrompt(event) {
      event.preventDefault();
      setInstallPrompt(event);
      setInstallReady(true);
      setInstallHelp('');
    }

    function handleInstalled() {
      setInstallPrompt(null);
      setInstallReady(false);
      setStatus('Learnito app installed');
    }

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleInstalled);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleInstalled);
    };
  }, []);

  useEffect(() => {
    function handleUpdateReady() {
      setUpdateAvailable(true);
      setStatus('New Learnito update ready');
    }

    window.addEventListener('learnito-update-ready', handleUpdateReady);
    return () => window.removeEventListener('learnito-update-ready', handleUpdateReady);
  }, []);

  const wordCount = useMemo(() => {
    return sourceText.trim() ? sourceText.trim().split(/\s+/).length : 0;
  }, [sourceText]);

  async function handleGenerate() {
    if (!sourceText.trim()) {
      setStatus('Paste study material first');
      return;
    }

    if (limitReached) {
      setError('Free limit reached. Activate premium to create more notes.');
      setStatus('Free limit reached');
      return;
    }

    setIsGenerating(true);
    setError('');
    setMessage('');
    setStatus('Generating study guide...');

    try {
      const { generateStudyGuide } = await loadStudyAi();
      const generatedGuide = await generateStudyGuide(sourceText);
      setGuide(generatedGuide);
      if (!usage.premiumActive) {
        setUsage(incrementUsage());
      }
      setStatus('Summary, concepts, and quiz ready');
    } catch {
      setError('Could not generate the study guide. Please try again.');
      setStatus('Generation failed');
    } finally {
      setIsGenerating(false);
    }
  }

  async function handleSave() {
    if (!sourceText.trim()) {
      setStatus('Paste study material before saving');
      return;
    }

    if (!guide && limitReached) {
      setError('Free limit reached. Activate premium to create more notes.');
      setStatus('Free limit reached');
      return;
    }

    setIsGenerating(true);
    setError('');
    setMessage('');
    setStatus(guide ? 'Saving note...' : 'Generating and saving note...');

    try {
      const { generateStudyGuide } = guide ? { generateStudyGuide: null } : await loadStudyAi();
      const { saveNote, getNotes } = await loadStorage();
      const guideToSave = guide || (await generateStudyGuide(sourceText));
      const noteId = activeNoteId || createNoteId();
      const saved = await saveNote({
        id: noteId,
        title: title.trim() || 'Untitled study note',
        sourceText,
        guide: guideToSave,
        updatedAt: new Date().toISOString()
      });

      if (!guide) {
        setGuide(guideToSave);
        if (!usage.premiumActive) {
          setUsage(incrementUsage());
        }
      }

      const storedNotes = await getNotes();
      setNotes(storedNotes);
      setActiveNoteId(saved.id);
      setStatus('Saved for offline study');
    } catch {
      setError('Could not save this note. Please try again.');
      setStatus('Save failed');
    } finally {
      setIsGenerating(false);
    }
  }

  async function handleDelete(id) {
    const { deleteNote, getNotes } = await loadStorage();
    await deleteNote(id);
    const storedNotes = await getNotes();
    setNotes(storedNotes);

    if (activeNoteId === id) {
      setActiveNoteId(null);
      setGuide(null);
      setTitle('New study note');
      setSourceText('');
    }

    setStatus('Note deleted');
  }

  function openNote(note) {
    setActiveNoteId(note.id);
    setTitle(note.title);
    setSourceText(note.sourceText);
    setGuide(note.guide);
    setStatus('Loaded from offline storage');
  }

  function startNewNote() {
    setActiveNoteId(null);
    setTitle('New study note');
    setSourceText('');
    setGuide(null);
    setStatus('New note ready');
  }

  function handlePremiumActivationLink(currentDeviceId) {
    const params = new URLSearchParams(window.location.search);
    const premiumDeviceId = params.get('premiumDevice');
    const premiumKey = params.get('premiumKey');

    if (!premiumDeviceId || !premiumKey) return;

    const cleanUrl = window.location.pathname || ASSET_BASE;
    window.history.replaceState({}, '', cleanUrl);

    if (premiumDeviceId !== currentDeviceId) {
      setError('This premium link is for another device. Copy this device ID and ask admin for a new link.');
      setStatus('Premium link device mismatch');
      return;
    }

    const result = activatePremiumCode(premiumKey);

    if (!result.ok) {
      setError(result.error);
      setStatus(result.error);
      return;
    }

    setPremiumCode('');
    setUsage(getUsageStatus());
    setMessage('Premium is activated on this device.');
    setStatus('Premium is activated');
  }

  function activatePremium() {
    setError('');
    setMessage('');

    const result = activatePremiumCode(premiumCode);

    if (!result.ok) {
      setError(result.error);
      setStatus(result.error);
      return;
    }

    setPremiumCode('');
    setUsage(getUsageStatus());
    setMessage('Premium is activated.');
    setStatus('Premium is activated');
  }

  async function copyDeviceId() {
    if (!deviceId) return;

    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(deviceId);
      } else {
        fallbackCopy(deviceId);
      }
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1400);
    } catch {
      fallbackCopy(deviceId);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1400);
    }
  }

  function navigate(nextView) {
    const targetView = PAGE_ROUTES[nextView] ? nextView : 'app';
    const nextHref = buildRouteHref(targetView, ASSET_BASE);
    if (window.location.pathname !== nextHref) {
      window.history.pushState({}, '', nextHref);
    }
    setView(targetView);
    window.scrollTo(0, 0);
  }

  async function shareLearnito() {
    const shareData = {
      text: SHARE_TEXT,
      title: HOME_TITLE,
      url: SHARE_URL
    };

    try {
      if (navigator.share) {
        await navigator.share(shareData);
        setStatus('Share opened');
        return;
      }

      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(SHARE_URL);
      } else {
        fallbackCopy(SHARE_URL);
      }
      setStatus('Learnito link copied');
    } catch {
      fallbackCopy(SHARE_URL);
      setStatus('Learnito link copied');
    }
  }

  async function handleAppUpdate() {
    setStatus('Updating Learnito...');
    setUpdateAvailable(false);
    await updateServiceWorker(true);
    window.location.reload();
  }

  async function installApp() {
    if (window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone) {
      setStatus('Learnito app is already installed');
      setInstallHelp('');
      return;
    }

    if (!installPrompt) {
      setStatus('Install from browser menu');
      setInstallHelp('Open the browser menu, then choose Install app or Add to home screen.');
      return;
    }

    installPrompt.prompt();
    const choice = await installPrompt.userChoice;
    setInstallPrompt(null);
    setInstallReady(false);
    setInstallHelp(
      choice.outcome === 'accepted'
        ? ''
        : 'Install was cancelled. Tap Install again or use the browser menu.'
    );
    setStatus(choice.outcome === 'accepted' ? 'Learnito app install started' : 'Install cancelled');
  }

  if (view === 'admin') {
    return (
      <Suspense
        fallback={
          <main className="admin-page">
            <section className="admin-login-card">
              <p>Loading admin...</p>
            </section>
          </main>
        }
      >
        <AdminPanel
          onBack={() => navigate('app')}
          onNavigate={navigate}
          onUsageChange={setUsage}
        />
      </Suspense>
    );
  }

  const DedicatedPage = PAGE_COMPONENTS[view];
  if (DedicatedPage) {
    return (
      <Suspense
        fallback={
          <main className="info-page">
            <section className="info-shell">
              <p>Loading page...</p>
            </section>
          </main>
        }
      >
        <DedicatedPage
          onNavigate={navigate}
          onUsageChange={setUsage}
          notes={notes}
          onNotesChange={setNotes}
          onOpenNote={(note) => {
            openNote(note);
            navigate('app');
          }}
        />
      </Suspense>
    );
  }

  return (
    <>
      <a className="skip-link" href="#main-content">
        Skip to main content
      </a>
      {updateAvailable && (
        <div className="update-banner" role="status" aria-live="polite">
          <span>New Learnito update is ready on this device.</span>
          <button type="button" onClick={handleAppUpdate}>
            Update app
          </button>
        </div>
      )}
      <main id="main-content" className="app-shell">
        <section className="workspace">
          <header className="topbar">
            <div className="brand-heading">
              <img
                src={`${ASSET_BASE}learnito-logo-small.png`}
                alt="Learnito AI logo"
                width="82"
                height="82"
                decoding="async"
                fetchPriority="high"
              />

              <div>
                <p className="eyebrow">Learnito Study App</p>
                <h1>{HOME_HEADING}</h1>
              </div>
            </div>
            <div className="topbar-actions">
              <AuthTopbarControls />
              <button className="utility-button" type="button" onClick={shareLearnito}>
                <Share2 size={17} />
                Share
              </button>
              <a className="utility-button" href={SUPPORT_MAIL_LINK}>
                <Mail size={17} />
                Feedback
              </a>
              <button
                aria-label="Install Learnito app"
                className="install-button"
                type="button"
                onClick={installApp}
              >
                <MonitorDown size={17} />
                {installReady ? 'Install App' : 'Install'}
              </button>
              <div className="status-pill" role="status" aria-live="polite">
                <CheckCircle2 size={16} />
                {status}
              </div>
              {installHelp && <p className="install-help">{installHelp}</p>}
            </div>
          </header>

          <nav className="page-top-nav home-page-nav" aria-label="Learnito primary pages">
            {PRIMARY_NAV_VIEWS.map((navView) => (
              <PageLink
                key={navView}
                view={navView}
                onNavigate={navigate}
                className={navView === 'app' ? 'page-nav-link active' : 'page-nav-link'}
                ariaCurrent={navView === 'app' ? 'page' : undefined}
              >
                {PAGE_ROUTES[navView].label}
              </PageLink>
            ))}
          </nav>

          <div className="editor-grid">
            <section className="input-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Source Material</p>
                  <h2>Paste lecture notes</h2>
                </div>
                <span>{wordCount} words</span>
              </div>

              <label className="field-label" htmlFor="note-title">
                Note title
              </label>
              <input
                id="note-title"
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                placeholder="Biology chapter 3"
              />

              <label className="field-label" htmlFor="source-text">
                Study material
              </label>
              <textarea
                id="source-text"
                value={sourceText}
                onChange={(event) => setSourceText(event.target.value)}
                onFocus={() => {
                  if (sourceText === sampleText) {
                    setSourceText('');
                  }
                }}
                placeholder="Paste textbook content, class notes, or revision material..."
              />

              <div className="actions">
                <button type="button" onClick={handleGenerate} disabled={isGenerating}>
                  {isGenerating ? <Loader2 className="spin" size={18} /> : <Sparkles size={18} />}
                  Generate
                </button>
                <button className="secondary" type="button" onClick={handleSave}>
                  <Save size={18} />
                  Save offline
                </button>
              </div>
            </section>

            <section className="results-panel">
              {!guide ? (
                <div className="empty-state">
                  <Brain size={44} />
                  <h2>Your study guide appears here</h2>
                  <p>Generate concise summaries, highlighted concepts, and practice questions.</p>
                </div>
              ) : (
                <StudyGuide guide={guide} />
              )}
            </section>
          </div>
        </section>

        <aside className="library">
          <FocusTimer />
          <div className="premium-panel">
            <h2>{usage.premiumActive ? 'Premium active' : 'Premium access'}</h2>
            <p className="muted">
              {usage.premiumActive
                ? 'Premium active on this single device. Unlimited note generation and Learnito AI Chat are available for 28 days.'
                : `${usage.count}/${usage.limit} free generated notes used this month. Free users get 10 notes per month.`}
            </p>
            {!usage.premiumActive && (
              <ul className="premium-benefits">
                <li>10 free notes every month</li>
                <li>Premium gives unlimited notes + Learnito AI Chat for 28 days</li>
                <li>Verified Razorpay payment only</li>
                <li>Locked to your single paid device</li>
              </ul>
            )}

            {message && (
              <p className="premium-message" role="status" aria-live="polite">
                {message}
              </p>
            )}
            {error && (
              <p className="limit-alert" role="alert">
                {error}
              </p>
            )}

            <RazorpayPaymentSection
              usage={usage}
              onActivated={(msg) => {
                setUsage(getUsageStatus());
                setMessage(msg);
                setError('');
                setStatus('Premium is activated');
              }}
              onError={(err) => {
                setError(err);
                setMessage('');
              }}
            />

            <div className="first-payment-method-box" hidden aria-hidden="true">
              <p className="payment-method-subtitle">
                Alternative Payment Method (WhatsApp &amp; Device ID Code)
              </p>
              <div className="device-box">
                <span>Your device ID</span>
                <div>
                  <input id="device-id" aria-label="Your device ID" readOnly value={deviceId} />
                  <button
                    className="copy-device-button"
                    type="button"
                    onClick={copyDeviceId}
                    aria-label="Copy device ID"
                  >
                    <Copy size={16} />
                    {copied ? 'Copied' : 'Copy'}
                  </button>
                </div>
              </div>

              <label className="field-label compact" htmlFor="premium-code">
                Premium code
              </label>
              <div className="premium-form">
                <input
                  id="premium-code"
                  value={premiumCode}
                  onChange={(event) => setPremiumCode(event.target.value)}
                  placeholder="LA-..."
                />
                <button type="button" onClick={activatePremium}>
                  Activate
                </button>
              </div>

              {!usage.premiumActive && (
                <a
                  className="premium-access-button secondary-whatsapp-button"
                  href={WHATSAPP_PREMIUM_LINK}
                  rel="noreferrer"
                  target="_blank"
                >
                  Access Premium via WhatsApp
                </a>
              )}
            </div>

            <p className="sidebar-page-link-wrap">
              <PageLink view="premium" onNavigate={navigate} className="study-section-link">
                Open full Premium details page
              </PageLink>
            </p>

            {limitReached && (
              <div className="whatsapp-payment-card" hidden aria-hidden="true">
                <img src={`${ASSET_BASE}whatsapp-qr.jpeg`} alt="WhatsApp premium payment QR code" />
                <h3>Free trial finished</h3>
                <p>You used 10 free note generations this month.</p>
                <p>
                  Sign in with your email and pay via Razorpay above for instant activation, or scan
                  this WhatsApp QR and send your device ID.
                </p>
                <a
                  className="premium-access-button"
                  href={WHATSAPP_PREMIUM_LINK}
                  rel="noreferrer"
                  target="_blank"
                >
                  Access Premium via WhatsApp
                </a>
                <strong>Safe and secure Razorpay &amp; WhatsApp payment support.</strong>
              </div>
            )}
          </div>

          <div className="library-header">
            <div>
              <p className="eyebrow">Offline Library</p>
              <h2>Saved notes</h2>
            </div>
            <button
              className="icon-button"
              type="button"
              onClick={startNewNote}
              aria-label="Create note"
            >
              <Plus size={18} />
            </button>
          </div>

          <div className="note-list">
            {notes.length === 0 ? (
              <p className="muted">Saved notes will be available here, even offline.</p>
            ) : (
              notes.map((note) => (
                <article
                  className={note.id === activeNoteId ? 'note-card active' : 'note-card'}
                  key={note.id}
                >
                  <button
                    type="button"
                    onClick={() => openNote(note)}
                    aria-label={`Open ${note.title}`}
                  >
                    <strong>{note.title}</strong>
                    <span>{new Date(note.updatedAt).toLocaleString()}</span>
                  </button>
                  <button
                    className="delete-button"
                    type="button"
                    onClick={() => handleDelete(note.id)}
                    aria-label={`Delete ${note.title}`}
                  >
                    <Trash2 size={16} />
                  </button>
                </article>
              ))
            )}
          </div>
        </aside>

        <footer className="app-footer">
          <p className="footer-copyright">&copy; 2026 LEARNITO AI. All rights reserved</p>
          <div className="footer-founder-credit">
            <strong>
              <a
                href={FOUNDER_PORTFOLIO_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="footer-hidden-link"
              >
                Mukilan Muthuvalathan
              </a>
            </strong>
            <span>
              Founder &amp; CEO,{' '}
              <a
                href={MOXFORGE_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="footer-hidden-link"
              >
                Moxforge
              </a>
            </span>
          </div>
        </footer>
      </main>
    </>
  );
}

function StudyGuide({ guide }) {
  return (
    <div className="study-guide">
      <GuideSection icon={<BookOpen />} title="Key Summary">
        <ul>
          {guide.summary.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </GuideSection>

      <GuideSection icon={<Highlighter />} title="Important Concepts">
        <div className="concepts">
          {guide.concepts.map((concept) => (
            <span key={concept}>{concept}</span>
          ))}
        </div>
      </GuideSection>

      <GuideSection icon={<Brain />} title="Practice Quiz">
        <ol>
          {guide.quiz.map((question) => (
            <li key={question.question}>
              <strong>{question.question}</strong>
              <p>{question.answer}</p>
            </li>
          ))}
        </ol>
      </GuideSection>
    </div>
  );
}

function GuideSection({ children, icon, title }) {
  return (
    <section className="guide-section">
      <h2>
        {React.cloneElement(icon, { size: 20 })}
        {title}
      </h2>
      {children}
    </section>
  );
}

function fallbackCopy(value) {
  const textarea = document.createElement('textarea');
  textarea.value = value;
  textarea.setAttribute('readonly', 'true');
  textarea.style.position = 'fixed';
  textarea.style.left = '-9999px';
  document.body.appendChild(textarea);
  textarea.select();
  document.execCommand('copy');
  document.body.removeChild(textarea);
}

function createNoteId() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID();
  }

  return `note-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

createRoot(document.getElementById('root')).render(
  <AuthProvider>
    <App />
    <AuthModal />
  </AuthProvider>
);
