export const MAX_CHAT_FILES = 4;
export const MAX_CHAT_FILE_BYTES = 10 * 1024 * 1024;

export const ALLOWED_CHAT_MIME_TYPES = new Set([
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp'
]);

const EXTENSION_MIME_MAP = {
  pdf: 'application/pdf',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp'
};

export function resolveAttachmentMimeType(file) {
  const rawType = String(file?.type || '').toLowerCase().trim();
  if (rawType === 'image/jpg') return 'image/jpeg';
  if (ALLOWED_CHAT_MIME_TYPES.has(rawType)) return rawType;

  const name = String(file?.name || '').toLowerCase().trim();
  const ext = name.includes('.') ? name.split('.').pop() : '';
  return EXTENSION_MIME_MAP[ext] || '';
}

export function validateAttachmentFile(file) {
  if (!file) {
    return { ok: false, error: 'Please select a PDF or JPG file.' };
  }

  const mimeType = resolveAttachmentMimeType(file);
  if (!mimeType) {
    return {
      ok: false,
      error: `"${file.name || 'This file'}" is not supported. Please upload a PDF or JPG/PNG file.`
    };
  }

  const size = Number(file.size || 0);
  if (size <= 0) {
    return { ok: false, error: `"${file.name || 'This file'}" is empty.` };
  }

  if (size > MAX_CHAT_FILE_BYTES) {
    return {
      ok: false,
      error: `"${file.name || 'This file'}" is larger than 10 MB. Please upload a smaller file.`
    };
  }

  return {
    ok: true,
    mimeType,
    kind: mimeType === 'application/pdf' ? 'pdf' : 'image'
  };
}

export function formatFileSize(bytes) {
  const value = Number(bytes || 0);
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${Math.max(1, Math.round(value / 1024))} KB`;
  return `${(value / (1024 * 1024)).toFixed(1)} MB`;
}

export function buildSavedNoteContext(selectedNotes) {
  if (!Array.isArray(selectedNotes)) return [];
  return selectedNotes
    .filter((note) => note && (note.title || note.sourceText || note.guide))
    .slice(0, 6)
    .map((note) => ({
      title: String(note.title || 'Untitled study note').trim(),
      sourceText: String(note.sourceText || '').trim().slice(0, 4000),
      summary: Array.isArray(note.guide?.summary) ? note.guide.summary.slice(0, 8) : [],
      concepts: Array.isArray(note.guide?.concepts) ? note.guide.concepts.slice(0, 12) : []
    }));
}

export function stripMarkdown(line) {
  return String(line || '')
    .replace(/^#{1,6}\s+/, '')
    .replace(/^[-*•]\s+/, '')
    .replace(/^\d+\.\s+/, '')
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .trim();
}

export function buildNoteFromChatReply({ prompt = '', reply = '', title = '' } = {}) {
  const cleanReply = String(reply || '').trim();
  const cleanPrompt = String(prompt || '').trim();

  const lines = cleanReply
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  const headingLine = lines.find((line) => /^#{1,3}\s+/.test(line));
  const derivedTitle =
    String(title || '').trim() ||
    (cleanPrompt ? cleanPrompt.slice(0, 64) : '') ||
    (headingLine ? stripMarkdown(headingLine).slice(0, 64) : '') ||
    'Learnito AI Study Note';

  const summaryPoints = lines
    .filter((line) => !line.startsWith('```'))
    .map((line) => stripMarkdown(line))
    .filter((line) => line.length >= 12)
    .slice(0, 6);

  const boldMatches = Array.from(cleanReply.matchAll(/\*\*([^*]{2,48})\*\*/g))
    .map((match) => match[1].trim().replace(/:$/, ''))
    .filter(Boolean);
  const uniqueConcepts = Array.from(new Set(boldMatches)).slice(0, 8);

  const fallbackConcepts =
    uniqueConcepts.length > 0
      ? uniqueConcepts
      : derivedTitle
          .split(/\s+/)
          .filter((word) => word.length > 3)
          .slice(0, 5);

  const questionText = cleanPrompt
    ? cleanPrompt.endsWith('?')
      ? cleanPrompt
      : `Explain: ${cleanPrompt}`
    : `What are the key ideas of ${derivedTitle}?`;

  const answerText = summaryPoints.slice(0, 2).join(' ') || cleanReply.slice(0, 240);

  return {
    id:
      typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : `chat-note-${Date.now()}-${Math.random().toString(16).slice(2)}`,
    title: derivedTitle,
    sourceText: cleanPrompt ? `Question: ${cleanPrompt}\n\n${cleanReply}` : cleanReply,
    guide: {
      summary: summaryPoints.length > 0 ? summaryPoints : [cleanReply.slice(0, 220)],
      concepts: fallbackConcepts.length > 0 ? fallbackConcepts : ['Study Topic'],
      quiz: [
        {
          question: questionText,
          answer: answerText
        }
      ]
    },
    updatedAt: new Date().toISOString()
  };
}

export function parseInlineBold(text) {
  const input = String(text || '');
  const parts = [];
  const pattern = /\*\*(.+?)\*\*/g;
  let lastIndex = 0;
  let match;

  while ((match = pattern.exec(input)) !== null) {
    if (match.index > lastIndex) {
      parts.push({ bold: false, text: input.slice(lastIndex, match.index) });
    }
    parts.push({ bold: true, text: match[1] });
    lastIndex = pattern.lastIndex;
  }

  if (lastIndex < input.length) {
    parts.push({ bold: false, text: input.slice(lastIndex) });
  }

  return parts.length > 0 ? parts : [{ bold: false, text: input }];
}

export function parseFormattedReply(text) {
  const lines = String(text || '').split(/\r?\n/);
  const blocks = [];
  let i = 0;

  while (i < lines.length) {
    const rawLine = lines[i];
    const trimmed = rawLine.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    if (trimmed.startsWith('```')) {
      const codeLines = [];
      i += 1;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length) i += 1;
      blocks.push({ type: 'code', text: codeLines.join('\n') });
      continue;
    }

    const headingMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      blocks.push({ type: 'heading', level: headingMatch[1].length, text: headingMatch[2].trim() });
      i += 1;
      continue;
    }

    if (/^[-*•]\s+/.test(trimmed)) {
      const items = [];
      while (i < lines.length && /^[-*•]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*•]\s+/, ''));
        i += 1;
      }
      blocks.push({ type: 'ul', items });
      continue;
    }

    if (/^\d+\.\s+/.test(trimmed)) {
      const items = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+\.\s+/, ''));
        i += 1;
      }
      blocks.push({ type: 'ol', items });
      continue;
    }

    const paraLines = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !lines[i].trim().startsWith('```') &&
      !/^#{1,4}\s+/.test(lines[i].trim()) &&
      !/^[-*•]\s+/.test(lines[i].trim()) &&
      !/^\d+\.\s+/.test(lines[i].trim())
    ) {
      paraLines.push(lines[i].trim());
      i += 1;
    }
    blocks.push({ type: 'paragraph', text: paraLines.join(' ') });
  }

  return blocks;
}
