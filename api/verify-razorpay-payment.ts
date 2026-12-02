import { verifyRazorpayPaymentRequest } from '../server/razorpay.js';

export default async function handler(req: any, res: any) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ ok: false, verified: false, error: 'Method not allowed.' });
  }

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {};
    const result = await verifyRazorpayPaymentRequest(body);
    return res.status(result.status).json(result);
  } catch {
    return res.status(400).json({
      ok: false,
      verified: false,
      error: 'Invalid payment verification request.'
    });
  }
}
