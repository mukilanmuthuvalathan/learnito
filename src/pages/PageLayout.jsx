import React from 'react';
import {
  FOUNDER_PORTFOLIO_URL,
  LEGAL_VIEWS,
  MOXFORGE_URL,
  PAGE_ROUTES,
  PRIMARY_NAV_VIEWS,
  STUDY_TOOL_VIEWS,
  SUPPORT_MAIL_LINK,
  buildRouteHref,
  shouldInterceptNavigation
} from '../routes.js';
import { AuthTopbarControls } from '../AuthModal.jsx';

const ASSET_BASE = import.meta.env.BASE_URL;

export function PageLink({ view, onNavigate, className, children, ariaCurrent, ...rest }) {
  const href = buildRouteHref(view, ASSET_BASE);

  function handleClick(event) {
    if (!onNavigate || !shouldInterceptNavigation(event)) return;
    event.preventDefault();
    onNavigate(view);
  }

  return (
    <a
      href={href}
      className={className}
      aria-current={ariaCurrent}
      onClick={handleClick}
      {...rest}
    >
      {children}
    </a>
  );
}

export default function PageLayout({
  view,
  eyebrow,
  title,
  intro,
  onNavigate,
  actions,
  children
}) {
  return (
    <main className="info-page">
      <section className="info-shell">
        <header className="info-header">
          <PageLink view="app" onNavigate={onNavigate} className="brand-heading brand-home-link">
            <img
              src={`${ASSET_BASE}learnito-logo-small.png`}
              alt="Learnito AI logo"
              width="72"
              height="72"
              decoding="async"
            />
            <div>
              <p className="eyebrow">{eyebrow}</p>
              <h1>{title}</h1>
            </div>
          </PageLink>
          <div className="info-header-actions">
            <AuthTopbarControls />
            <PageLink view="app" onNavigate={onNavigate} className="secondary-link">
              Back to app
            </PageLink>
          </div>
        </header>

        <nav className="page-top-nav" aria-label="Primary pages">
          {PRIMARY_NAV_VIEWS.map((navView) => (
            <PageLink
              key={navView}
              view={navView}
              onNavigate={onNavigate}
              className={navView === view ? 'page-nav-link active' : 'page-nav-link'}
              ariaCurrent={navView === view ? 'page' : undefined}
            >
              {PAGE_ROUTES[navView].label}
            </PageLink>
          ))}
        </nav>

        {intro && <p className="info-intro">{intro}</p>}

        {children}

        {actions !== null && (
          <div className="info-actions">
            {actions || (
              <>
                <PageLink view="app" onNavigate={onNavigate} className="primary-info-link">
                  Start using Learnito
                </PageLink>
                <PageLink view="contact" onNavigate={onNavigate} className="secondary-info-button">
                  Contact &amp; support
                </PageLink>
                <a className="secondary-info-button" href={SUPPORT_MAIL_LINK}>
                  Email learnitoai@gmail.com
                </a>
              </>
            )}
          </div>
        )}

        <footer className="page-footer">
          <div className="page-footer-groups">
            <div className="page-footer-group">
              <h3>Study tools</h3>
              <nav aria-label="Study tool pages">
                {STUDY_TOOL_VIEWS.map((toolView) => (
                  <PageLink
                    key={toolView}
                    view={toolView}
                    onNavigate={onNavigate}
                    className={toolView === view ? 'active' : undefined}
                    ariaCurrent={toolView === view ? 'page' : undefined}
                  >
                    {PAGE_ROUTES[toolView].label}
                  </PageLink>
                ))}
              </nav>
            </div>

            <div className="page-footer-group">
              <h3>Learnito</h3>
              <nav aria-label="Learnito information pages">
                {PRIMARY_NAV_VIEWS.map((navView) => (
                  <PageLink
                    key={navView}
                    view={navView}
                    onNavigate={onNavigate}
                    className={navView === view ? 'active' : undefined}
                    ariaCurrent={navView === view ? 'page' : undefined}
                  >
                    {PAGE_ROUTES[navView].label}
                  </PageLink>
                ))}
              </nav>
            </div>

            <div className="page-footer-group">
              <h3>Legal</h3>
              <nav aria-label="Legal pages">
                {LEGAL_VIEWS.map((legalView) => (
                  <PageLink
                    key={legalView}
                    view={legalView}
                    onNavigate={onNavigate}
                    className={legalView === view ? 'active' : undefined}
                    ariaCurrent={legalView === view ? 'page' : undefined}
                  >
                    {PAGE_ROUTES[legalView].label}
                  </PageLink>
                ))}
              </nav>
            </div>
          </div>

          <div className="page-footer-credit">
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
          </div>
        </footer>
      </section>
    </main>
  );
}
