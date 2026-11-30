import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_CHAT_FILE_BYTES,
  buildNoteFromChatReply,
  buildSavedNoteContext,
  formatFileSize,
  parseFormattedReply,
  parseInlineBold,
  resolveAttachmentMimeType,
  validateAttachmentFile
} from './chatHelpers.js';

test('validateAttachmentFile accepts PDF and JPG/PNG files and rejects unsupported or oversized files', () => {
  const pdf = validateAttachmentFile({
    name: 'chapter-3.pdf',
    type: 'application/pdf',
    size: 51200
  });
  assert.equal(pdf.ok, true);
  assert.equal(pdf.kind, 'pdf');
  assert.equal(pdf.mimeType, 'application/pdf');

  const jpgByExt = validateAttachmentFile({
    name: 'diagram.JPG',
    type: '',
    size: 20480
  });
  assert.equal(jpgByExt.ok, true);
  assert.equal(jpgByExt.kind, 'image');
  assert.equal(jpgByExt.mimeType, 'image/jpeg');

  const invalid = validateAttachmentFile({
    name: 'archive.zip',
    type: 'application/zip',
    size: 1024
  });
  assert.equal(invalid.ok, false);

  const oversized = validateAttachmentFile({
    name: 'huge.pdf',
    type: 'application/pdf',
    size: MAX_CHAT_FILE_BYTES + 1
  });
  assert.equal(oversized.ok, false);
});

test('resolveAttachmentMimeType normalizes image/jpg and file extensions', () => {
  assert.equal(resolveAttachmentMimeType({ name: 'a.jpg', type: 'image/jpg' }), 'image/jpeg');
  assert.equal(resolveAttachmentMimeType({ name: 'notes.pdf', type: '' }), 'application/pdf');
  assert.equal(resolveAttachmentMimeType({ name: 'photo.jpeg', type: '' }), 'image/jpeg');
});

test('formatFileSize formats bytes, kilobytes, and megabytes cleanly', () => {
  assert.equal(formatFileSize(500), '500 B');
  assert.equal(formatFileSize(2048), '2 KB');
  assert.equal(formatFileSize(2.5 * 1024 * 1024), '2.5 MB');
});

test('buildSavedNoteContext extracts compact note fields for API requests', () => {
  const result = buildSavedNoteContext([
    {
      id: '1',
      title: 'Photosynthesis',
      sourceText: 'Chlorophyll absorbs sunlight.',
      guide: {
        summary: ['Plants convert light to glucose.'],
        concepts: ['Chlorophyll', 'Stomata']
      }
    }
  ]);

  assert.equal(result.length, 1);
  assert.equal(result[0].title, 'Photosynthesis');
  assert.deepEqual(result[0].concepts, ['Chlorophyll', 'Stomata']);
});

test('buildNoteFromChatReply creates a valid offline Saved Note compatible with Study Generator', () => {
  const note = buildNoteFromChatReply({
    prompt: 'Explain mitosis',
    reply:
      '## Mitosis Overview\n- **Prophase**: Chromosomes condense and become visible.\n- **Metaphase**: Chromosomes align at the cell center.'
  });

  assert.ok(note.id.length > 0);
  assert.equal(note.title, 'Explain mitosis');
  assert.ok(note.guide.summary.length >= 2);
  assert.deepEqual(note.guide.concepts, ['Prophase', 'Metaphase']);
  assert.equal(note.guide.quiz.length, 1);
  assert.ok(note.updatedAt.length > 0);
});

test('parseFormattedReply and parseInlineBold parse headings, lists, code, and bold text safely', () => {
  const blocks = parseFormattedReply(
    '## Key Idea\n- **ATP** stores energy\n- Water splits\n\n1. Step one\n2. Step two\n\nSimple summary paragraph.'
  );
  assert.equal(blocks[0].type, 'heading');
  assert.equal(blocks[1].type, 'ul');
  assert.equal(blocks[1].items.length, 2);
  assert.equal(blocks[2].type, 'ol');
  assert.equal(blocks[3].type, 'paragraph');

  const inline = parseInlineBold('Use **active recall** daily.');
  assert.deepEqual(inline, [
    { bold: false, text: 'Use ' },
    { bold: true, text: 'active recall' },
    { bold: false, text: ' daily.' }
  ]);
});
