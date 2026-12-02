import 'dotenv/config';
import fs from 'fs';
import path from 'path';
import express from 'express';
import {
  generateLearnitoChatReply,
  mapLearnitoApiError,
  type LearnitoChatRequest
} from './server/learnitoAi.ts';
import {
  handleRazorpayWebhookRequest,
  verifyRazorpayPaymentRequest,
  type VerifyPaymentInput
} from './server/razorpay.ts';

const PORT = Number(process.env.PORT) || 3000;
const ROOT_DIR = import.meta.dirname;
const DIST_DIR = path.resolve(ROOT_DIR, 'dist');
const DIST_INDEX = path.join(DIST_DIR, 'index.html');

async function startServer() {
  const app = express();

  app.post('/api/razorpay-webhook', express.raw({ type: 'application/json' }), async (req, res) => {
    try {
      const rawBody = Buffer.isBuffer(req.body) ? req.body.toString('utf8') : String(req.body || '');
      const signature = String(req.headers['x-razorpay-signature'] || '').trim();
      const result = await handleRazorpayWebhookRequest({ rawBody, signature });
      res.status(result.status).json(result);
    } catch {
      res.status(400).json({ ok: false, verified: false, error: 'Invalid webhook payload.' });
    }
  });

  app.use(express.json({ limit: '25mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.post('/api/verify-razorpay-payment', async (req, res) => {
    const body = (req.body || {}) as VerifyPaymentInput;
    try {
      const result = await verifyRazorpayPaymentRequest(body);
      res.status(result.status).json(result);
    } catch {
      res.status(400).json({
        ok: false,
        verified: false,
        error: 'Invalid payment verification request.'
      });
    }
  });

  app.post('/api/learnito-chat', async (req, res) => {
    const body = (req.body || {}) as LearnitoChatRequest;

    try {
      const result = await generateLearnitoChatReply(body);
      res.json(result);
    } catch (error) {
      const mapped = mapLearnitoApiError(error);
      res.status(mapped.status).json({ error: mapped.message });
    }
  });

  const useProdStatic =
    process.env.NODE_ENV === 'production' ||
    (process.env.LEARNITO_DEV !== 'true' && fs.existsSync(DIST_INDEX));

  if (useProdStatic) {
    app.use(express.static(DIST_DIR));
    app.use((req, res, next) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ error: 'API route not found.' });
        return;
      }
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        next();
        return;
      }
      res.sendFile(DIST_INDEX);
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true',
        watch: process.env.DISABLE_HMR === 'true' ? null : {}
      },
      appType: 'spa'
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Learnito server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((error) => {
  console.error('Failed to start Learnito server:', error);
  process.exit(1);
});
