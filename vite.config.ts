import fs from 'fs';
import path from 'path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import StudyOverview, { HOME_HEADING } from './src/StudyOverview.js';
import {
  PAGE_ROUTES,
  STATIC_PRERENDER_VIEWS,
  buildRouteHref,
  getCanonicalUrl
} from './src/routes.js';

const base = process.env.GITHUB_PAGES === 'true' ? '/learnito/' : '/';

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function studyContentPlugin() {
  return {
    name: 'render-visible-study-content',
    transformIndexHtml(html: string) {
      const content = renderToStaticMarkup(
        React.createElement(
          'main',
          { className: 'workspace' },
          React.createElement(
            'header',
            { className: 'topbar' },
            React.createElement(
              'div',
              null,
              React.createElement('p', { className: 'eyebrow' }, 'Learnito Study App'),
              React.createElement('h1', null, HOME_HEADING)
            )
          ),
          React.createElement(
            'p',
            { className: 'info-intro' },
            'Learnito AI is the official Learnito study notes generator for students. Paste lecture notes or textbook chapters to generate concise key summaries, important concepts, and practice quiz questions, ask Learnito AI Chat for topic explanations, and save Learnito study notes offline on your device.'
          ),
          React.createElement(
            StudyOverview as React.ComponentType<{ baseUrl?: string }>,
            { baseUrl: base }
          )
        )
      );
      return html.replace('<div id="root"></div>', `<div id="root">${content}</div>`);
    }
  };
}

function buildStaticPageHtml(baseHtml: string, view: string): string {
  const route = PAGE_ROUTES[view as keyof typeof PAGE_ROUTES];
  const canonicalUrl = getCanonicalUrl(view);
  const safeTitle = escapeHtml(route.title);
  const safeDesc = escapeHtml(route.description);
  const safeCanonical = escapeHtml(canonicalUrl);
  const homeHref = buildRouteHref('app', base);
  const robotsContent =
    view === 'admin' ? 'noindex, nofollow' : 'index, follow, max-image-preview:large, max-snippet:-1';

  const breadcrumbJsonLd =
    view === 'admin'
      ? ''
      : `\n    <script type="application/ld+json">${JSON.stringify({
          '@context': 'https://schema.org',
          '@type': 'BreadcrumbList',
          itemListElement: [
            {
              '@type': 'ListItem',
              position: 1,
              name: 'Learnito AI',
              item: 'https://learnitoai.vercel.app/'
            },
            {
              '@type': 'ListItem',
              position: 2,
              name: route.heading,
              item: canonicalUrl
            }
          ]
        })}</script>`;

  const fallbackMarkup = renderToStaticMarkup(
    React.createElement(
      'main',
      { className: 'info-page' },
      React.createElement(
        'section',
        { className: 'info-shell' },
        React.createElement(
          'header',
          { className: 'info-header' },
          React.createElement(
            'div',
            null,
            React.createElement('p', { className: 'eyebrow' }, route.eyebrow),
            React.createElement('h1', null, route.heading)
          ),
          React.createElement('a', { className: 'secondary-link', href: homeHref }, 'Back to app')
        ),
        React.createElement('p', { className: 'info-intro' }, route.description)
      )
    )
  );

  return baseHtml
    .replace(/<title>[^<]*<\/title>/, `<title>${safeTitle}</title>`)
    .replace(
      /<meta\s+name="description"[\s\S]*?\/>/,
      `<meta name="description" content="${safeDesc}" />`
    )
    .replace(
      /<meta\s+name="robots"[\s\S]*?\/>/,
      `<meta name="robots" content="${robotsContent}" />`
    )
    .replace(
      /<link\s+rel="canonical"[\s\S]*?\/>/,
      `<link rel="canonical" href="${safeCanonical}" />`
    )
    .replace(
      /<meta\s+property="og:url"[\s\S]*?\/>/,
      `<meta property="og:url" content="${safeCanonical}" />`
    )
    .replace(
      /<meta\s+property="og:title"[\s\S]*?\/>/,
      `<meta property="og:title" content="${safeTitle}" />`
    )
    .replace(
      /<meta\s+property="og:description"[\s\S]*?\/>/,
      `<meta property="og:description" content="${safeDesc}" />`
    )
    .replace(
      /<meta\s+name="twitter:title"[\s\S]*?\/>/,
      `<meta name="twitter:title" content="${safeTitle}" />`
    )
    .replace(
      /<meta\s+name="twitter:description"[\s\S]*?\/>/,
      `<meta name="twitter:description" content="${safeDesc}" />`
    )
    .replace('</head>', `${breadcrumbJsonLd}\n  </head>`)
    .replace(
      /<div id="root">[\s\S]*?<\/div>(\s*(?:<script|<\/body>))/,
      `<div id="root">${fallbackMarkup}</div>$1`
    );
}

function inlineCssAndEmitSeparatePagesPlugin(): Plugin {
  return {
    name: 'inline-css-and-emit-separate-pages',
    enforce: 'post',
    generateBundle(_options, bundle) {
      const htmlAsset = Object.values(bundle).find(
        (asset) => asset.type === 'asset' && asset.fileName === 'index.html'
      );
      if (!htmlAsset || htmlAsset.type !== 'asset') return;

      const cssAsset = Object.values(bundle).find(
        (asset) => asset.type === 'asset' && asset.fileName.endsWith('.css')
      );

      if (cssAsset && cssAsset.type === 'asset') {
        const escapedBase = base.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const cssLinkPattern = new RegExp(
          `<link rel="stylesheet" crossorigin href="${escapedBase}(assets/[^"]+\\.css)">`
        );
        const replaced = String(htmlAsset.source).replace(
          cssLinkPattern,
          `<style>${cssAsset.source}</style>`
        );
        if (replaced !== String(htmlAsset.source)) {
          htmlAsset.source = replaced;
          delete bundle[cssAsset.fileName];
        }
      }

      const finalHomeHtml = String(htmlAsset.source);
      for (const view of STATIC_PRERENDER_VIEWS) {
        const route = PAGE_ROUTES[view as keyof typeof PAGE_ROUTES];
        if (!route || route.path === '/') continue;
        const slug = route.path.replace(/^\//, '');
        this.emitFile({
          type: 'asset',
          fileName: `${slug}/index.html`,
          source: buildStaticPageHtml(finalHomeHtml, view)
        });
      }
    }
  };
}

export default defineConfig({
  base,
  plugins: [
    react(),
    studyContentPlugin(),
    inlineCssAndEmitSeparatePagesPlugin(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: [
        'learnito-logo.png',
        'learnito-logo-ui.png',
        'learnito-logo-small.png',
        'whatsapp-qr.jpeg'
      ],
      devOptions: {
        enabled: false
      },
      manifest: {
        name: 'Learnito AI Study Notes Generator',
        short_name: 'Learnito AI',
        description: 'Generate summaries, concepts, and quizzes from study material.',
        theme_color: '#2563eb',
        background_color: '#f8fafc',
        display: 'standalone',
        scope: base,
        start_url: base,
        icons: [
          {
            src: `${base}learnito-logo.png`,
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any maskable'
          },
          {
            src: `${base}learnito-logo-ui.png`,
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any maskable'
          }
        ]
      },
      workbox: {
        clientsClaim: true,
        skipWaiting: true,
        cleanupOutdatedCaches: true,
        navigateFallback: null,
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
        importScripts: ['sw-refresh.js'],
        globPatterns: ['**/*.{js,css,svg,png,jpg,jpeg,ico}'],
        globIgnores: ['**/assets/aistudio/**', 'sw-refresh.js'],
        runtimeCaching: [
          {
            urlPattern: ({ request }) => request.mode === 'navigate' || request.destination === 'document',
            handler: 'NetworkFirst',
            options: {
              cacheName: 'study-notes-pages-v2',
              networkTimeoutSeconds: 3
            }
          }
        ]
      }
    }),
    {
      name: 'copy-unbundled-src-assets',
      apply: 'build',
      closeBundle(error?: Error): void {
        if (error) return;
        const distDir = path.resolve(import.meta.dirname, 'dist');
        const srcAssets = path.resolve(import.meta.dirname, 'src/assets');
        const distAssets = path.resolve(distDir, 'src/assets');
        if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
          fs.cpSync(srcAssets, distAssets, { recursive: true, force: true });
        }
      }
    }
  ],
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, '.')
    }
  },
  server: {
    host: '0.0.0.0',
    port: 3000,
    allowedHosts: true,
    hmr: process.env.DISABLE_HMR !== 'true',
    watch: process.env.DISABLE_HMR === 'true' ? null : {}
  }
});
