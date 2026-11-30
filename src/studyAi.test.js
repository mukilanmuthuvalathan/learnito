import test from 'node:test';
import assert from 'node:assert/strict';
import { generateStudyGuide } from './studyAi.js';

test('generateStudyGuide extracts summary points, concepts, and quiz questions from study material', async () => {
  const sample =
    'Photosynthesis is the process by which plants convert light energy into chemical energy. Chlorophyll absorbs sunlight, carbon dioxide enters through stomata, and water is absorbed by roots. In the chloroplasts, light-dependent reactions create ATP and NADPH, while the Calvin cycle uses carbon dioxide to produce glucose. Oxygen is released as a byproduct.';

  const guide = await generateStudyGuide(sample);

  assert.ok(Array.isArray(guide.summary) && guide.summary.length > 0);
  assert.ok(Array.isArray(guide.concepts) && guide.concepts.length > 0);
  assert.ok(Array.isArray(guide.quiz) && guide.quiz.length > 0);
  assert.ok(guide.quiz[0].question.length > 5);
  assert.ok(guide.quiz[0].answer.length > 2);
});
