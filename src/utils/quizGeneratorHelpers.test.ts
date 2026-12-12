import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractJsonPayload,
  isTransientGeminiError,
  mapGeminiErrorResponse,
  mergeUniqueGeneratedQuestions,
  normalizeGeneratedQuizQuestion,
  normalizeQuestionPromptKey,
} from './quizGeneratorHelpers';
import { buildOfflineQuizDraft } from '../services/aiService';
import { QuizQuestion } from '../types';

test('extractJsonPayload handles raw JSON, markdown code fences, prose wrappers, and rejects malformed text', () => {
  const clean = extractJsonPayload<{ questions: number[] }>('{"questions":[1,2,3]}');
  assert.deepEqual(clean, { questions: [1, 2, 3] });

  const fenced = extractJsonPayload<{ title: string }>(
    'Sure, here is your quiz:\n```json\n{"title":"Astronomy Mix"}\n```'
  );
  assert.deepEqual(fenced, { title: 'Astronomy Mix' });

  const wrapped = extractJsonPayload<{ ok: boolean }>(
    'Generated output follows:\n{"ok":true}\nHope that helps!'
  );
  assert.deepEqual(wrapped, { ok: true });

  assert.throws(() => extractJsonPayload('not valid json at all'), /malformed json/i);
});

test('normalizeGeneratedQuizQuestion enforces schemas across MCQ, TRUE_FALSE, TYPE_ANSWER, and SLIDE', () => {
  const mcq = normalizeGeneratedQuizQuestion(
    {
      prompt: 'Which planet has the Great Red Spot?',
      type: 'MULTIPLE_CHOICE',
      options: ['Jupiter', 'Mars'],
      correctIndex: 9,
      timeLimitSec: 999,
      tip: 'Biggest gas giant.',
    },
    { questionMode: 'MIXED', isArabicPrimary: false }
  );
  assert.ok(mcq);
  assert.equal(mcq.type, 'MULTIPLE_CHOICE');
  assert.equal(mcq.options.length, 4);
  assert.equal(mcq.correctIndex, 3);
  assert.equal(mcq.timeLimitSec, 60);

  const alignedMcq = normalizeGeneratedQuizQuestion(
    {
      prompt: 'What is the capital city of Australia?',
      type: 'MULTIPLE_CHOICE',
      correctAnswer: 'Canberra',
      options: ['Sydney', 'Melbourne', 'Canberra', 'Brisbane'],
      correctIndex: 0,
    },
    { questionMode: 'MCQ', isArabicPrimary: false }
  );
  assert.ok(alignedMcq);
  assert.equal(alignedMcq.correctIndex, 2);

  const alignedTf = normalizeGeneratedQuizQuestion(
    {
      prompt: 'Tokyo is the capital of Australia.',
      type: 'TRUE_FALSE',
      correctAnswer: 'False',
      options: ['True', 'False'],
      correctIndex: 0,
    },
    { questionMode: 'TRUE_FALSE', isArabicPrimary: false }
  );
  assert.ok(alignedTf);
  assert.equal(alignedTf.correctIndex, 1);

  const tfAr = normalizeGeneratedQuizQuestion(
    {
      prompt: 'صح أم خطأ: تدور الأرض حول الشمس.',
      type: 'TRUE_FALSE',
      correctIndex: 0,
    },
    { questionMode: 'TRUE_FALSE', isArabicPrimary: true }
  );
  assert.ok(tfAr);
  assert.deepEqual(tfAr.options, ['صحيح', 'خطأ']);
  assert.equal(tfAr.correctIndex, 0);

  const typed = normalizeGeneratedQuizQuestion(
    {
      prompt: 'Capital of Syria?',
      type: 'TYPE_ANSWER',
      options: ['Damascus'],
      acceptedAnswers: ['Al-Sham'],
    },
    { questionMode: 'TYPE_ANSWER', isArabicPrimary: false }
  );
  assert.ok(typed);
  assert.equal(typed.type, 'TYPE_ANSWER');
  assert.deepEqual(typed.options, ['Damascus']);
  assert.equal(typed.acceptedAnswers?.[0], 'Damascus');
  assert.ok(typed.acceptedAnswers?.includes('Al-Sham'));

  const slide = normalizeGeneratedQuizQuestion(
    {
      prompt: 'Chapter Overview',
      type: 'SLIDE',
      bullets: ['Key point A', 'Key point B'],
      slideAccent: 'MINT',
      timeLimitSec: 30,
    },
    { questionMode: 'SLIDES_AND_QUIZ', isArabicPrimary: false }
  );
  assert.ok(slide);
  assert.equal(slide.type, 'SLIDE');
  assert.equal(slide.timeLimitSec, 0);
  assert.equal(slide.slideAccent, 'MINT');
  assert.deepEqual(slide.bullets, ['Key point A', 'Key point B']);
});

test('mergeUniqueGeneratedQuestions deduplicates across batches ignoring case and punctuation', () => {
  const makeMcq = (prompt: string): QuizQuestion => ({
    prompt,
    type: 'MULTIPLE_CHOICE',
    options: ['A', 'B', 'C', 'D'],
    correctIndex: 0,
    timeLimitSec: 20,
  });

  const batch1 = [makeMcq('What is the boiling point of water?'), makeMcq('Capital of France?')];
  const batch2 = [
    makeMcq('what is the boiling point of water'),
    makeMcq('CAPITAL OF FRANCE!'),
    ...Array.from({ length: 28 }, (_, idx) => makeMcq(`Batch Question #${idx + 3}`)),
  ];

  assert.equal(
    normalizeQuestionPromptKey('What is the boiling point of water?'),
    normalizeQuestionPromptKey('what is the boiling point of water')
  );

  const { merged, addedCount } = mergeUniqueGeneratedQuestions(batch1, batch2, 30);
  assert.equal(merged.length, 30);
  assert.equal(addedCount, 28);
  const uniqueKeys = new Set(merged.map((q) => normalizeQuestionPromptKey(q.prompt)));
  assert.equal(uniqueKeys.size, 30);
});

test('isTransientGeminiError and mapGeminiErrorResponse classify transient, key, rate-limit, and model errors', () => {
  assert.equal(isTransientGeminiError({ status: 429, message: 'Too many requests' }), true);
  assert.equal(isTransientGeminiError({ status: 503, message: 'Service unavailable' }), true);
  assert.equal(isTransientGeminiError(new Error('RESOURCE_EXHAUSTED quota hit')), true);
  assert.equal(isTransientGeminiError({ status: 403, message: 'API_KEY_INVALID' }), false);

  const badKey = mapGeminiErrorResponse({ status: 403, message: 'API_KEY_INVALID' });
  assert.equal(badKey.httpStatus, 403);
  assert.equal(badKey.code, 'AI_KEY_INVALID');
  assert.match(badKey.message, /Settings > Secrets/i);

  const rateLimited = mapGeminiErrorResponse({ status: 429, message: 'RESOURCE_EXHAUSTED' });
  assert.equal(rateLimited.httpStatus, 429);
  assert.equal(rateLimited.code, 'RATE_LIMITED');

  const missingModel = mapGeminiErrorResponse({ status: 404, message: 'model is not found' });
  assert.equal(missingModel.httpStatus, 502);
  assert.equal(missingModel.code, 'MODEL_UNAVAILABLE');
});

test('buildOfflineQuizDraft defaults to 10 items and supports 30 and 50 unique questions across domains', () => {
  const defaultDeck = buildOfflineQuizDraft({
    prompt: 'Solar System & Deep Space',
    subjectDomain: 'SCIENCE_TECH',
  });
  assert.equal(defaultDeck.questions.length, 10);

  const thirtyDeck = buildOfflineQuizDraft({
    prompt: 'Physics & Computing Marathon',
    subjectDomain: 'SCIENCE_TECH',
    questionMode: 'MIXED',
    questionCount: 30,
  });
  assert.equal(thirtyDeck.questions.length, 30);
  const thirtyUnique = new Set(thirtyDeck.questions.map((q) => normalizeQuestionPromptKey(q.prompt)));
  assert.equal(thirtyUnique.size, 30);

  const fiftyDeck = buildOfflineQuizDraft({
    prompt: 'Grand World Trivia Challenge',
    subjectDomain: 'GENERAL_KNOWLEDGE',
    questionMode: 'MIXED',
    questionCount: 50,
  });
  assert.equal(fiftyDeck.questions.length, 50);
  const fiftyUnique = new Set(fiftyDeck.questions.map((q) => normalizeQuestionPromptKey(q.prompt)));
  assert.equal(fiftyUnique.size, 50);
});

test('buildOfflineQuizDraft parses tab/semicolon study notes and produces balanced True/False answers', () => {
  const notesDeck = buildOfflineQuizDraft({
    prompt: 'Cell Biology Flash Review',
    subjectDomain: 'CUSTOM_NOTES',
    questionMode: 'TRUE_FALSE',
    questionCount: 10,
    sourceText: [
      'Mitochondria\tGenerates ATP cellular energy through aerobic respiration.',
      'Chloroplast; Captures sunlight to drive photosynthesis in plant cells.',
      'Lysosome: Breaks down worn-out cellular components with enzymes.',
      'Golgi Apparatus - Modifies, sorts, and packages proteins for transport.',
    ].join('\n'),
  });
  assert.equal(notesDeck.source, 'NOTES');
  assert.equal(notesDeck.questions.length, 10);
  const tfQuestions = notesDeck.questions.filter((q) => q.type === 'TRUE_FALSE');
  assert.ok(tfQuestions.some((q) => q.correctIndex === 0));
  assert.ok(tfQuestions.some((q) => q.correctIndex === 1));
});

test('Cloudflare Worker handleWorkerRequest serves health, CORS, 503 missing key, multi-batch AI quiz, and ASSETS fallback', async () => {
  const { handleWorkerRequest } = await import('../../worker.ts');

  const preflight = await handleWorkerRequest(
    new Request('https://lingoclubweb.radwana423.workers.dev/api/ai/quiz', { method: 'OPTIONS' }),
    {}
  );
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get('Access-Control-Allow-Origin'), '*');

  const savedEnvKey = process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_API_KEY;
  try {
    const healthNoKey = await handleWorkerRequest(
      new Request('https://lingoclubweb.radwana423.workers.dev/api/health'),
      {}
    );
    assert.equal(healthNoKey.status, 200);
    const healthJson = (await healthNoKey.json()) as {
      ok: boolean;
      aiConfigured: boolean;
      model: string;
      runtime: string;
    };
    assert.equal(healthJson.ok, true);
    assert.equal(healthJson.aiConfigured, false);
    assert.equal(healthJson.model, 'gemini-4-hydrogen');
    assert.equal(healthJson.runtime, 'cloudflare-worker');

    const missingKeyQuiz = await handleWorkerRequest(
      new Request('https://lingoclubweb.radwana423.workers.dev/api/ai/quiz', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: 'Astronomy', questionCount: 20 }),
      }),
      {}
    );
    assert.equal(missingKeyQuiz.status, 503);
    const errPayload = (await missingKeyQuiz.json()) as { code: string };
    assert.equal(errPayload.code, 'AI_NOT_CONFIGURED');
  } finally {
    if (savedEnvKey !== undefined) {
      process.env.GEMINI_API_KEY = savedEnvKey;
    }
  }

  // Mock global fetch to verify 20-item multi-batch Gemini REST call inside handleWorkerRequest
  const originalFetch = globalThis.fetch;
  let batchCall = 0;
  globalThis.fetch = (async () => {
    batchCall += 1;
    const batchItems = Array.from({ length: 12 }, (_, idx) => ({
      prompt: `Orbit Question ${(batchCall - 1) * 12 + idx + 1}`,
      type: 'MULTIPLE_CHOICE',
      options: ['Mercury', 'Venus', 'Earth', 'Mars'],
      correctIndex: 2,
      timeLimitSec: 20,
    }));
    return new Response(
      JSON.stringify({
        candidates: [
          {
            content: {
              parts: [{ text: JSON.stringify({ title: 'Orbital Mechanics', questions: batchItems }) }],
            },
          },
        ],
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  }) as typeof fetch;

  try {
    const okQuiz = await handleWorkerRequest(
      new Request('https://lingoclubweb.radwana423.workers.dev/api/ai/quiz', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: 'Orbital Mechanics', questionCount: 20, questionMode: 'MCQ' }),
      }),
      { GEMINI_API_KEY: 'test-key-placeholder' }
    );
    assert.equal(okQuiz.status, 200);
    const quizData = (await okQuiz.json()) as { questions: QuizQuestion[]; source: string; model: string };
    assert.equal(quizData.source, 'AI');
    assert.equal(quizData.model, 'gemini-4-hydrogen');
    assert.equal(quizData.questions.length, 20);
    assert.equal(batchCall, 2);
  } finally {
    globalThis.fetch = originalFetch;
  }

  let assetsCalled = false;
  const assetRes = await handleWorkerRequest(
    new Request('https://lingoclubweb.radwana423.workers.dev/quiz'),
    {
      ASSETS: {
        fetch: async () => {
          assetsCalled = true;
          return new Response('<html>SPA</html>', { status: 200 });
        },
      },
    }
  );
  assert.equal(assetsCalled, true);
  assert.equal(await assetRes.text(), '<html>SPA</html>');

  const secretsStoreHealth = await handleWorkerRequest(
    new Request('https://lingoclubweb.radwana423.workers.dev/api/health'),
    {
      GEMINI_API_KEY: {
        get: async () => 'secrets-store-placeholder',
      },
    }
  );
  const secretsStoreJson = (await secretsStoreHealth.json()) as { aiConfigured: boolean };
  assert.equal(secretsStoreJson.aiConfigured, true);

  const aliasHealth = await handleWorkerRequest(
    new Request('https://lingoclubweb.radwana423.workers.dev/api/health'),
    {
      GOOGLE_API_KEY: 'alias-key-placeholder',
    }
  );
  const aliasJson = (await aliasHealth.json()) as { aiConfigured: boolean };
  assert.equal(aliasJson.aiConfigured, true);
});

