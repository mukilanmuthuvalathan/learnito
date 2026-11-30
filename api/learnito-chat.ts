import { generateLearnitoChatReply, mapLearnitoApiError } from '../server/learnitoAi.js';

export default async function handler(req: any, res: any) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed.' });
  }

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {};
    const result = await generateLearnitoChatReply(body);
    return res.status(200).json(result);
  } catch (error) {
    const mapped = mapLearnitoApiError(error);
    return res.status(mapped.status).json({ error: mapped.message });
  }
}
