import { GoogleGenAI, type Content, type Part } from '@google/genai';
import {
  verifyFirestoreCloudPremium,
  verifyFirestoreDeviceLock,
  verifyPremiumToken
} from './razorpay.js';

const MODEL_NAME = 'gemini-3.1-flash-lite';

const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp'
]);

const MAX_ATTACHMENTS = 4;
const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024; // 10 MB per file
const MAX_HISTORY_MESSAGES = 24;

const LEARNITO_SYSTEM_INSTRUCTION = [
  'You are Learnito AI, a fast, friendly, and accurate AI chat and study assistant inside Learnito.',
  'Identity rule: Always refer to yourself strictly as Learnito AI. Never mention Gemini, Google, Google AI, or any underlying model or third-party AI provider.',
  'Conversation and accuracy:',
  '- Chat naturally and answer any helpful query the user asks — including general questions, everyday chat, school subjects, math, science, coding, writing, topic explanations, saved notes, and uploaded PDF or JPG materials.',
  '- Give direct, factually correct answers first. Keep replies clear, concise, and well-structured using short paragraphs, bullet points (-), numbered steps, or **bold** key terms when helpful.',
  '- When the user attaches Saved Notes or uploads PDF or JPG material, read that material carefully and answer accurately based on it.',
  'Refusal boundary:',
  '- Refuse ONLY if the user asks about fighting, violence, physical harm, or adult/sexually explicit content.',
  '- When refusing, reply politely in one short sentence: "Sorry, Learnito AI cannot help with fighting, violence, or adult content. Feel free to ask me about any other topic!"',
  '- Never refuse harmless, educational, creative, or general everyday questions.'
].join('\n');

export interface ChatHistoryItem {
  role: 'user' | 'assistant';
  text: string;
}

export interface SavedNoteContextItem {
  title?: string;
  sourceText?: string;
  summary?: string[];
  concepts?: string[];
}

export interface ChatAttachmentItem {
  name?: string;
  mimeType?: string;
  data?: string;
}

export interface PremiumProof {
  deviceId?: string;
  boundDeviceId?: string;
  email?: string;
  entitlementToken?: string;
  uid?: string;
  idToken?: string;
}

export interface LearnitoChatRequest {
  message?: string;
  history?: ChatHistoryItem[];
  savedNotes?: SavedNoteContextItem[];
  attachments?: ChatAttachmentItem[];
  stream?: boolean;
  premiumProof?: PremiumProof | null;
}

export function verifyPremiumProof(proof?: PremiumProof | null): boolean {
  const deviceId = String(proof?.deviceId || '').trim();
  const boundDeviceId = String(proof?.boundDeviceId || '').trim();
  if (!deviceId || deviceId === 'unbound') return false;
  if (boundDeviceId && boundDeviceId !== deviceId) return false;

  if (proof?.entitlementToken) {
    const verified = verifyPremiumToken(proof.entitlementToken, deviceId);
    if (!verified) return false;
    if (proof.email && verified.email && verified.email !== String(proof.email).trim().toLowerCase()) {
      return false;
    }
    return true;
  }

  return false;
}

export async function verifyPremiumAccessAsync(proof?: PremiumProof | null): Promise<boolean> {
  const deviceId = String(proof?.deviceId || '').trim();
  const boundDeviceId = String(proof?.boundDeviceId || '').trim();
  const email = String(proof?.email || '').trim().toLowerCase();
  if (!deviceId || deviceId === 'unbound') return false;
  if (boundDeviceId && boundDeviceId !== deviceId) return false;

  if (verifyPremiumProof(proof)) {
    const lockCheck = await verifyFirestoreDeviceLock({
      email,
      expectedDeviceId: deviceId
    });
    if (lockCheck.rejected) {
      return false;
    }
    if (lockCheck.found && !lockCheck.matchesDevice) {
      return false;
    }
    return true;
  }

  const deviceOrAdminLock = await verifyFirestoreDeviceLock({
    email,
    expectedDeviceId: deviceId,
    requireAdminApproved: true
  });
  if (deviceOrAdminLock.found && deviceOrAdminLock.matchesDevice && deviceOrAdminLock.adminApproved) {
    return true;
  }

  if (proof?.idToken && proof?.uid) {
    return verifyFirestoreCloudPremium({
      idToken: proof.idToken,
      uid: proof.uid,
      expectedDeviceId: deviceId
    });
  }

  return false;
}

async function assertPremiumAccess(proof?: PremiumProof | null): Promise<void> {
  const allowed = await verifyPremiumAccessAsync(proof);
  if (!allowed) {
    const err = new Error('Learnito AI Chat is unlocked for Premium users only. Complete Razorpay payment to unlock messaging.');
    err.name = 'LearnitoPremiumError';
    throw err;
  }
}

export interface LearnitoChatResult {
  reply: string;
}

let cachedClient: GoogleGenAI | null = null;
let cachedApiKey = '';

export function resolveLearnitoChatApiKey(env: Record<string, string | undefined> = process.env): string {
  return (env.LEARNITO_CHAT_GEMINI_API_KEY || env.GEMINI_API_KEY || '').trim();
}

function getAiClient(): GoogleGenAI {
  const apiKey = resolveLearnitoChatApiKey();
  if (!apiKey) {
    const err = new Error('LEARNITO_KEY_MISSING');
    err.name = 'LearnitoConfigError';
    throw err;
  }

  if (!cachedClient || cachedApiKey !== apiKey) {
    cachedClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build'
        }
      }
    });
    cachedApiKey = apiKey;
  }

  return cachedClient;
}

function estimateBase64Bytes(base64: string): number {
  const cleaned = base64.replace(/\s+/g, '');
  const padding = cleaned.endsWith('==') ? 2 : cleaned.endsWith('=') ? 1 : 0;
  return Math.floor((cleaned.length * 3) / 4) - padding;
}

function formatSavedNotesBlock(savedNotes: SavedNoteContextItem[]): string {
  const validNotes = savedNotes
    .filter((note) => note && (note.title || note.sourceText || (note.summary && note.summary.length)))
    .slice(0, 6);

  if (validNotes.length === 0) return '';

  const formatted = validNotes.map((note, index) => {
    const title = String(note.title || `Saved Note ${index + 1}`).trim();
    const parts: string[] = [`### Saved Note ${index + 1}: ${title}`];

    if (Array.isArray(note.summary) && note.summary.length > 0) {
      parts.push('Summary points:');
      for (const point of note.summary.slice(0, 8)) {
        parts.push(`- ${String(point).trim()}`);
      }
    }

    if (Array.isArray(note.concepts) && note.concepts.length > 0) {
      parts.push(`Key concepts: ${note.concepts.slice(0, 12).map((c) => String(c).trim()).join(', ')}`);
    }

    if (note.sourceText && String(note.sourceText).trim()) {
      const trimmedSource = String(note.sourceText).trim().slice(0, 4000);
      parts.push(`Source material:\n${trimmedSource}`);
    }

    return parts.join('\n');
  });

  return [
    'The student attached the following Saved Notes from their Learnito offline library for reference:',
    formatted.join('\n\n')
  ].join('\n\n');
}

function validateAndBuildAttachmentParts(attachments: ChatAttachmentItem[]): Part[] {
  if (!Array.isArray(attachments) || attachments.length === 0) {
    return [];
  }

  if (attachments.length > MAX_ATTACHMENTS) {
    const err = new Error(`You can attach up to ${MAX_ATTACHMENTS} files per message.`);
    err.name = 'LearnitoValidationError';
    throw err;
  }

  const parts: Part[] = [];

  for (const item of attachments) {
    const mimeType = String(item?.mimeType || '').toLowerCase().trim();
    const rawData = String(item?.data || '').trim();
    const name = String(item?.name || 'study-material').trim();

    if (!ALLOWED_MIME_TYPES.has(mimeType)) {
      const err = new Error(`Unsupported file type for "${name}". Please upload PDF or JPG/PNG study materials.`);
      err.name = 'LearnitoValidationError';
      throw err;
    }

    const base64Data = rawData.includes(',') ? rawData.split(',').pop() || '' : rawData;
    if (!base64Data) {
      const err = new Error(`The attached file "${name}" appears to be empty.`);
      err.name = 'LearnitoValidationError';
      throw err;
    }

    if (estimateBase64Bytes(base64Data) > MAX_ATTACHMENT_BYTES) {
      const err = new Error(`"${name}" exceeds the 10 MB file size limit.`);
      err.name = 'LearnitoValidationError';
      throw err;
    }

    parts.push({
      inlineData: {
        mimeType,
        data: base64Data
      }
    });
  }

  return parts;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isRetryableError(error: unknown): boolean {
  const status = (error as { status?: number })?.status;
  const message = String((error as { message?: string })?.message || '');
  if (status === 503 || status === 502 || status === 504) return true;
  if (/UNAVAILABLE|DEADLINE_EXCEEDED|ECONNRESET|ETIMEDOUT|fetch failed/i.test(message)) return true;
  return false;
}

export function mapLearnitoApiError(error: unknown): { status: number; message: string } {
  const errObj = error as { name?: string; status?: number; message?: string };

  if (errObj?.name === 'LearnitoPremiumError') {
    return {
      status: 403,
      message:
        errObj.message ||
        'Learnito AI Chat is unlocked for Premium users only. Activate Premium to send messages.'
    };
  }

  if (errObj?.name === 'LearnitoValidationError') {
    return { status: 400, message: errObj.message || 'Please enter a message or attach a PDF/JPG file.' };
  }

  if (errObj?.name === 'LearnitoConfigError') {
    return {
      status: 503,
      message: 'Learnito AI is not configured yet. Please check your API key in Settings > Secrets.'
    };
  }

  const rawMsg = String(errObj?.message || '');
  const status = Number(errObj?.status || 0);

  if (status === 400 && /API_KEY_INVALID|API key not valid/i.test(rawMsg)) {
    return {
      status: 400,
      message: 'Learnito AI could not connect because the configured API key is invalid. Please check Settings > Secrets.'
    };
  }

  if (status === 403 || /PERMISSION_DENIED/i.test(rawMsg)) {
    return {
      status: 403,
      message: 'Learnito AI permission was denied. Please verify your API key in Settings > Secrets.'
    };
  }

  if (status === 429 || /RESOURCE_EXHAUSTED/i.test(rawMsg)) {
    return {
      status: 429,
      message: 'Learnito AI is receiving too many requests right now. Please wait a moment and try again.'
    };
  }

  if (status === 400) {
    return {
      status: 400,
      message: 'Learnito AI could not read that request or attachment. Please try a clearer PDF or JPG file.'
    };
  }

  return {
    status: 502,
    message: 'Learnito AI is temporarily unavailable. Please try again in a moment.'
  };
}

function buildChatContents(payload: LearnitoChatRequest): Content[] {
  const userText = String(payload?.message || '').trim();
  const history = Array.isArray(payload?.history) ? payload.history : [];
  const savedNotes = Array.isArray(payload?.savedNotes) ? payload.savedNotes : [];
  const attachments = Array.isArray(payload?.attachments) ? payload.attachments : [];

  if (!userText && attachments.length === 0 && savedNotes.length === 0) {
    const err = new Error('Please enter a message, attach a saved note, or upload a PDF/JPG file.');
    err.name = 'LearnitoValidationError';
    throw err;
  }

  const attachmentParts = validateAndBuildAttachmentParts(attachments);
  const notesContext = formatSavedNotesBlock(savedNotes);

  const contents: Content[] = [];

  for (const item of history.slice(-MAX_HISTORY_MESSAGES)) {
    const cleanText = String(item?.text || '').trim();
    if (!cleanText) continue;
    contents.push({
      role: item.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: cleanText }]
    });
  }

  const currentParts: Part[] = [...attachmentParts];

  const promptSegments: string[] = [];
  if (notesContext) {
    promptSegments.push(notesContext);
  }
  if (attachments.length > 0) {
    const names = attachments.map((a) => String(a.name || 'study-material')).join(', ');
    promptSegments.push(`Uploaded files: ${names}`);
  }
  if (userText) {
    promptSegments.push(userText);
  } else if (attachments.length > 0) {
    promptSegments.push(
      'Please read the uploaded material carefully and provide a clear explanation and key takeaways.'
    );
  } else {
    promptSegments.push(
      'Please review my attached saved notes and explain the key ideas clearly.'
    );
  }

  currentParts.push({ text: promptSegments.join('\n\n') });
  contents.push({ role: 'user', parts: currentParts });

  return contents;
}

const FAST_CHAT_CONFIG = {
  systemInstruction: LEARNITO_SYSTEM_INSTRUCTION
};

export async function generateLearnitoChatReply(
  payload: LearnitoChatRequest
): Promise<LearnitoChatResult> {
  await assertPremiumAccess(payload?.premiumProof);
  const contents = buildChatContents(payload);
  const ai = getAiClient();
  let lastError: unknown;

  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const response = await ai.models.generateContent({
        model: MODEL_NAME,
        contents,
        config: FAST_CHAT_CONFIG
      });

      const reply = (response.text || '').trim();
      if (!reply) {
        throw new Error('Empty response received from Learnito AI.');
      }

      return { reply };
    } catch (error) {
      lastError = error;
      if (attempt < 2 && isRetryableError(error)) {
        await sleep(350 * (attempt + 1));
        continue;
      }
      throw error;
    }
  }

  throw lastError;
}

export async function streamLearnitoChatReply(
  payload: LearnitoChatRequest,
  onChunk: (chunkText: string) => void
): Promise<string> {
  await assertPremiumAccess(payload?.premiumProof);
  const contents = buildChatContents(payload);
  const ai = getAiClient();
  let fullText = '';

  const streamResponse = await ai.models.generateContentStream({
    model: MODEL_NAME,
    contents,
    config: FAST_CHAT_CONFIG
  });

  for await (const chunk of streamResponse) {
    const text = chunk.text || '';
    if (text) {
      fullText += text;
      onChunk(text);
    }
  }

  if (!fullText.trim()) {
    throw new Error('Empty response received from Learnito AI.');
  }

  return fullText.trim();
}
