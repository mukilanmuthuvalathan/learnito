import { handleRazorpayWebhookRequest } from '../server/razorpay.js';

export const config = {
  api: {
    bodyParser: false
  }
};

async function readRawBody(req: any): Promise<string> {
  if (typeof req.body === 'string') return req.body;
  if (Buffer.isBuffer(req.body)) return req.body.toString('utf8');
  if (req.body && typeof req.body === 'object' && !req.readable) {
    return JSON.stringify(req.body);
  }

  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return Buffer.concat(chunks).toString('utf8');
}

export default async function handler(req: any, res: any) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ ok: false, error: 'Method not allowed.' });
  }

  try {
    const rawBody = await readRawBody(req);
    const signature = String(req.headers?.['x-razorpay-signature'] || '').trim();
    const result = await handleRazorpayWebhookRequest({ rawBody, signature });
    return res.status(result.status).json(result);
  } catch {
    return res.status(400).json({ ok: false, verified: false, error: 'Invalid webhook payload.' });
  }
}
