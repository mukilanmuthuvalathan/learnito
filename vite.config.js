import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import StudyOverview, { HOME_HEADING } from './src/StudyOverview.js';

const base = process.env.GITHUB_PAGES === 'true' ? '/learnito/' : '/';

function studyContentPlugin() {
  return {
    name: 'render-visible-study-content',
    transformIndexHtml(html) {
      const content = renderToStaticMarkup(React.createElement('main', { className: 'workspace' },
        React.createElement('header', { className: 'topbar' },
          React.createElement('div', null,
            React.createElement('p', { className: 'eyebrow' }, 'Learnito AI'),
            React.createElement('h1', null, HOME_HEADING)
          )
        ),
        React.createElement(StudyOverview)
      ));
      return html.replace('<div id="root"></div>', `<div id="root">${content}</div>`);
    }
  };
}

function inlineCssPlugin() {
  return {
    name: 'inline-css-for-pagespeed',
    enforce: 'post',
    generateBundle(_, bundle) {
      const htmlAsset = Object.values(bundle).find((asset) => asset.type === 'asset' && asset.fileName === 'index.html');
      const cssAsset = Object.values(bundle).find((asset) => asset.type === 'asset' && asset.fileName.endsWith('.css'));

      if (!htmlAsset || !cssAsset) return;

      htmlAsset.source = String(htmlAsset.source).replace(
        /<link rel="stylesheet" crossorigin href="\/(assets\/[^\"]+\.css)">/,
        `<style>${cssAsset.source}</style>`
      );
      delete bundle[cssAsset.fileName];
    }
  };
}

export default defineConfig({
  base,
  plugins: [
    react(),
    studyContentPlugin(),
    inlineCssPlugin(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['learnito-logo.png', 'learnito-logo-ui.png', 'learnito-logo-small.png', 'whatsapp-qr.jpeg'],
      devOptions: {
        enabled: true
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
        globPatterns: ['**/*.{js,css,html,svg,png,jpg,jpeg,ico}'],
        runtimeCaching: [
          {
            urlPattern: ({ request }) => request.destination === 'document',
            handler: 'NetworkFirst',
            options: {
              cacheName: 'study-notes-pages'
            }
          }
        ]
      }
    })
  ]
});
