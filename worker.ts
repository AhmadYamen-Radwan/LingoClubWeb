import firebaseConfig from './firebase-applet-config.json';
import {
  extractJsonPayload,
  isTransientGeminiError,
  mapGeminiErrorResponse,
  mergeUniqueGeneratedQuestions,
  normalizeGeneratedQuizQuestion,
} from './src/utils/quizGeneratorHelpers.ts';
import {
  TutorRoomDO,
  handleTutorWebSocketUpgrade,
  handleTutorWorkerRequest,
  type DurableObjectNamespaceLike,
} from './workerTutor.ts';

export { TutorRoomDO };

type SecretBinding = string | { get?: () => Promise<string | null> } | undefined;

export interface CloudflareWorkerEnv {
  GEMINI_API_KEY?: SecretBinding;
  GOOGLE_GEMINI_API_KEY?: SecretBinding;
  GOOGLE_API_KEY?: SecretBinding;
  API_KEY?: SecretBinding;
  AGORA_APP_ID?: SecretBinding;
  AGORA_APP_CERTIFICATE?: SecretBinding;
  TUTOR_ROOM_DO?: DurableObjectNamespaceLike;
  ASSETS?: {
    fetch: (request: Request) => Promise<Response>;
  };
}

async function resolveSecretValue(binding: SecretBinding): Promise<string> {
  if (!binding) return '';
  if (typeof binding === 'string') return binding.trim();
  if (typeof binding === 'object' && typeof binding.get === 'function') {
    try {
      const val = await binding.get();
      return String(val || '').trim();
    } catch {
      return '';
    }
  }
  return '';
}

async function resolveWorkerGeminiKey(env: CloudflareWorkerEnv): Promise<string> {
  const candidates: SecretBinding[] = [
    env?.GEMINI_API_KEY,
    env?.GOOGLE_GEMINI_API_KEY,
    env?.GOOGLE_API_KEY,
    env?.API_KEY,
  ];
  for (const candidate of candidates) {
    const val = await resolveSecretValue(candidate);
    if (val) return val;
  }
  const procEnv = (globalThis as any)?.process?.env;
  if (procEnv) {
    for (const keyName of ['GEMINI_API_KEY', 'GOOGLE_GEMINI_API_KEY', 'GOOGLE_API_KEY', 'API_KEY']) {
      const val = String(procEnv[keyName] || '').trim();
      if (val) return val;
    }
  }
  return '';
}

const MODEL_NAME = 'gemini-4-hydrogen';
const VALID_CEFR_LEVELS = new Set(['A1', 'A2', 'B1', 'B2']);
const AI_RATE_LIMIT_WINDOW_MS = 60_000;
const AI_RATE_LIMIT_MAX_REQUESTS = 25;
const aiRateBuckets = new Map<string, number[]>();

let cachedFirestoreStatus: { key: string; available: boolean; checkedAt: number; reason?: string } | null =
  null;

export function checkWorkerAiRateLimit(ip: string): boolean {
  const now = Date.now();
  if (aiRateBuckets.size > 500) {
    for (const [k, stamps] of aiRateBuckets.entries()) {
      const fresh = stamps.filter((t) => now - t < AI_RATE_LIMIT_WINDOW_MS);
      if (fresh.length === 0) aiRateBuckets.delete(k);
      else aiRateBuckets.set(k, fresh);
    }
  }
  const stamps = (aiRateBuckets.get(ip) || []).filter((t) => now - t < AI_RATE_LIMIT_WINDOW_MS);
  if (stamps.length >= AI_RATE_LIMIT_MAX_REQUESTS) {
    aiRateBuckets.set(ip, stamps);
    return false;
  }
  stamps.push(now);
  aiRateBuckets.set(ip, stamps);
  return true;
}

export function resetWorkerRateLimitsForTesting(): void {
  aiRateBuckets.clear();
  cachedFirestoreStatus = null;
}

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Cache-Control': 'no-store',
    },
  });
}

function clampString(val: unknown, maxLen: number): string {
  return String(val ?? '').trim().slice(0, maxLen);
}

function normalizeCefr(val: unknown): string {
  const upper = String(val || 'B1').trim().toUpperCase();
  return VALID_CEFR_LEVELS.has(upper) ? upper : 'B1';
}

function clampQuestionCount(n: unknown): number {
  const val = Number(n);
  if (!Number.isFinite(val)) return 10;
  return Math.max(3, Math.min(60, Math.round(val)));
}

async function callGeminiRest(
  apiKey: string,
  body: Record<string, unknown>,
  maxRetries = 2,
  timeoutMs = 22_000
): Promise<string> {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${MODEL_NAME}:generateContent`;
  let attempt = 0;
  let lastError: unknown;

  while (attempt <= maxRetries) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
          'User-Agent': 'aistudio-build',
        },
        body: JSON.stringify(body),
        signal: controller.signal,
      });

      const data = (await res.json().catch(() => ({}))) as any;
      if (!res.ok) {
        const msg = String(data?.error?.message || `Gemini API returned ${res.status}`);
        const err: Error & { status?: number } = new Error(msg);
        err.status = res.status;
        throw err;
      }

      const parts = data?.candidates?.[0]?.content?.parts;
      const text = Array.isArray(parts)
        ? parts.map((p: any) => String(p?.text || '')).join('')
        : '';
      return text;
    } catch (err) {
      lastError = err;
      if (attempt >= maxRetries || !isTransientGeminiError(err)) {
        throw err;
      }
      const delayMs = 450 * Math.pow(2, attempt);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
      attempt += 1;
    } finally {
      clearTimeout(timer);
    }
  }

  throw lastError;
}

async function handleQuizPost(request: Request, apiKey: string): Promise<Response> {
  const body = ((await request.json().catch(() => ({}))) || {}) as Record<string, unknown>;
  const resolvedTopic = clampString(body.topic || body.prompt || '', 140);
  const customPrompt = clampString(body.customPrompt || '', 500);
  const sourceText = clampString(body.sourceText || '', 6000);
  const cefrLevel = normalizeCefr(body.cefrLevel);

  const VALID_DOMAINS = new Set([
    'GENERAL_KNOWLEDGE',
    'SCIENCE_TECH',
    'HISTORY_GEO',
    'POP_CULTURE',
    'CODING_MATH',
    'LOGIC_RIDDLES',
    'LANGUAGE_EN',
    'LANGUAGE_AR',
    'CUSTOM_NOTES',
  ]);
  const rawDomain = String(body.subjectDomain || 'GENERAL_KNOWLEDGE').trim().toUpperCase();
  const subjectDomain = VALID_DOMAINS.has(rawDomain) ? rawDomain : 'GENERAL_KNOWLEDGE';

  const VALID_DIFFICULTIES = new Set(['EASY', 'MEDIUM', 'HARD', 'EXPERT']);
  const rawDiff = String(body.difficultyLevel || 'MEDIUM').trim().toUpperCase();
  const difficultyLevel = VALID_DIFFICULTIES.has(rawDiff) ? rawDiff : 'MEDIUM';

  const rawLang = String(body.language || 'AUTO').trim().toUpperCase();
  const requestedLang =
    rawLang === 'EN' || rawLang === 'AR' || rawLang === 'BILINGUAL' ? rawLang : 'AUTO';

  const rawMode = String(body.questionMode || 'MIXED').trim().toUpperCase();
  const questionMode =
    rawMode === 'MCQ' ||
    rawMode === 'SLIDES_AND_QUIZ' ||
    rawMode === 'TRUE_FALSE' ||
    rawMode === 'TYPE_ANSWER'
      ? rawMode
      : 'MIXED';

  if (!resolvedTopic && !customPrompt && !sourceText) {
    return jsonResponse(
      {
        code: 'INVALID_INPUT',
        error: 'Please provide a topic, scenario prompt, or pasted study notes.',
      },
      400
    );
  }

  if (!apiKey) {
    return jsonResponse(
      {
        code: 'AI_NOT_CONFIGURED',
        error:
          'Gemini AI key is not available in Worker runtime yet. Add GEMINI_API_KEY under Worker Settings > Variables and Secrets (not Build variables) and trigger a new deployment.',
      },
      503
    );
  }

  const count = clampQuestionCount(body.questionCount);
  const combinedInput = `${resolvedTopic} ${customPrompt} ${sourceText}`;
  const detectedArabic = /[\u0600-\u06FF]/.test(combinedInput);
  const isArabicPrimary = requestedLang === 'AR' || (requestedLang === 'AUTO' && detectedArabic);
  const isBilingual = requestedLang === 'BILINGUAL';

  const domainLabels: Record<string, string> = {
    GENERAL_KNOWLEDGE: 'General Trivia & World Facts',
    SCIENCE_TECH: 'Science, Space & Emerging Technology',
    HISTORY_GEO: 'World History, Civilizations & Geography',
    POP_CULTURE: 'Movies, Music, Sports & Pop Culture',
    CODING_MATH: 'Software Engineering, Coding & Logic Math',
    LOGIC_RIDDLES: 'Mystery Riddles, Critical Thinking & Deduction',
    LANGUAGE_EN: `English Vocabulary & Fluency (CEFR ${cefrLevel})`,
    LANGUAGE_AR: 'Arabic Expression, Literature & Culture',
    CUSTOM_NOTES: 'Direct Study Notes & Reading Comprehension',
  };

  try {
    const requestStartedAt = Date.now();
    const batchSize = 24;
    const maxPasses = Math.min(4, Math.ceil(count / batchSize) + 1);
    let allQuestions: NonNullable<ReturnType<typeof normalizeGeneratedQuizQuestion>>[] = [];
    let detectedTitle =
      resolvedTopic ||
      (sourceText ? 'Study Notes Challenge' : domainLabels[subjectDomain] || 'Interactive Quiz');

    for (let b = 0; b < maxPasses && allQuestions.length < count; b++) {
      if (b > 0 && allQuestions.length > 0 && Date.now() - requestStartedAt > 36_000) {
        break;
      }
      const remaining = count - allQuestions.length;
      const askCount =
        b === 0 && count <= batchSize
          ? count
          : Math.min(batchSize, remaining + (remaining > 4 ? 2 : 0));

      const formatDirective =
        questionMode === 'MCQ'
          ? 'Every item MUST be MULTIPLE_CHOICE with 4 plausible options and correctIndex (0..3).'
          : questionMode === 'TRUE_FALSE'
          ? `Every item MUST be TRUE_FALSE with 2 options (${isArabicPrimary ? '["صحيح","خطأ"]' : '["True","False"]'}) and correctIndex 0 or 1. Balance True and False statements naturally.`
          : questionMode === 'TYPE_ANSWER'
          ? 'Every item MUST be TYPE_ANSWER where options has 1 crisp primary answer and acceptedAnswers lists 2-4 valid short variants.'
          : questionMode === 'SLIDES_AND_QUIZ'
          ? 'Blend concise Teaching SLIDE items (~15-20% of items, type="SLIDE", options=[], slideSubtitle, 2-3 bullets, slideEmoji, slideAccent INDIGO|MINT|AMBER|CORAL, optional slideArabicNote) introducing key ideas BEFORE quiz questions across MULTIPLE_CHOICE, TRUE_FALSE, TYPE_ANSWER, and 1 fun POLL.'
          : 'Mix engaging question formats across MULTIPLE_CHOICE (4 options), TRUE_FALSE (2 options, mixing both True and False), TYPE_ANSWER (short typed answer with acceptedAnswers), and 1 open POLL.';

      const languageDirective = isBilingual
        ? 'Write prompts and slide explanations primarily in clear English accompanied by concise Arabic helper meanings (in slideArabicNote or parentheses).'
        : isArabicPrimary
        ? 'Write all prompts, options, slides, and tips in clear, engaging Modern Standard Arabic.'
        : 'Write all prompts, options, slides, and tips in clear, natural English.';

      const domainDirective =
        subjectDomain === 'LANGUAGE_EN'
          ? `Target English proficiency CEFR ${cefrLevel}.`
          : subjectDomain === 'CODING_MATH'
          ? `Focus on accurate code logic, algorithms, web/CS concepts, and mental math at ${difficultyLevel} difficulty.`
          : `Domain: ${domainLabels[subjectDomain] || 'General Knowledge'}. Difficulty: ${difficultyLevel}. Keep facts accurate, surprising, and lively.`;

      const systemInstruction = [
        'You create accurate, high-energy interactive trivia & learning decks for Kahoot-style live play and solo study.',
        domainDirective,
        languageDirective,
        formatDirective,
        'Make every single question distinct, factually accurate, and unambiguous. Never invent fake citations.',
        `Return strictly valid JSON matching the schema with ${askCount} items.`,
      ].join('\n');

      const existingPrompts = allQuestions
        .slice(-30)
        .map((q) => `- ${q.prompt.slice(0, 120)}`)
        .join('\n');

      const userContents = [
        `Build ${askCount} unique, non-repeating items (batch ${b + 1}; total target deck size is ${count} items).`,
        resolvedTopic ? `Focus Topic: ${resolvedTopic}` : '',
        customPrompt ? `Additional Instructions: ${customPrompt}` : '',
        sourceText
          ? `Base your questions and teaching slides directly on these study notes:\n---\n${sourceText}\n---`
          : '',
        existingPrompts
          ? `Do NOT repeat or closely rephrase any of these already-generated questions:\n${existingPrompts}`
          : '',
      ]
        .filter(Boolean)
        .join('\n\n');

      const rawText = await callGeminiRest(apiKey, {
        systemInstruction: { parts: [{ text: systemInstruction }] },
        contents: [{ role: 'user', parts: [{ text: userContents }] }],
        generationConfig: {
          thinkingConfig: { thinkingLevel: 'LOW' },
          responseMimeType: 'application/json',
          responseSchema: {
            type: 'OBJECT',
            properties: {
              title: { type: 'STRING' },
              questions: {
                type: 'ARRAY',
                items: {
                  type: 'OBJECT',
                  properties: {
                    prompt: { type: 'STRING' },
                    type: { type: 'STRING' },
                    correctAnswer: { type: 'STRING' },
                    options: { type: 'ARRAY', items: { type: 'STRING' } },
                    correctIndex: { type: 'INTEGER' },
                    acceptedAnswers: { type: 'ARRAY', items: { type: 'STRING' } },
                    timeLimitSec: { type: 'INTEGER' },
                    tip: { type: 'STRING' },
                    slideSubtitle: { type: 'STRING' },
                    bullets: { type: 'ARRAY', items: { type: 'STRING' } },
                    slideEmoji: { type: 'STRING' },
                    slideAccent: { type: 'STRING' },
                    slideArabicNote: { type: 'STRING' },
                  },
                  required: ['prompt', 'type', 'options', 'correctIndex', 'tip'],
                },
              },
            },
            required: ['questions'],
          },
        },
      });

      const parsed = extractJsonPayload<{ title?: string; questions?: unknown[] }>(rawText);
      if (b === 0 && parsed.title) {
        detectedTitle = String(parsed.title).slice(0, 80);
      }

      const normalizedBatch = Array.isArray(parsed.questions)
        ? parsed.questions
            .map((item) => normalizeGeneratedQuizQuestion(item, { questionMode, isArabicPrimary }))
            .filter((item): item is NonNullable<typeof item> => Boolean(item))
        : [];

      const { merged, addedCount } = mergeUniqueGeneratedQuestions(allQuestions, normalizedBatch, count);
      allQuestions = merged;
      if (addedCount === 0) break;
    }

    if (allQuestions.length === 0) {
      return jsonResponse(
        {
          code: 'EMPTY_AI_RESPONSE',
          error: 'Gemini returned no valid questions for this prompt. Please try broadening your topic.',
        },
        502
      );
    }

    return jsonResponse({
      title: detectedTitle,
      topic: String(resolvedTopic || domainLabels[subjectDomain] || 'General Trivia').slice(0, 40),
      subjectDomain,
      cefrLevel,
      difficulty: difficultyLevel,
      language: isArabicPrimary ? 'AR' : 'EN',
      customPrompt,
      questions: allQuestions.slice(0, count),
      source: 'AI',
      model: MODEL_NAME,
    });
  } catch (err) {
    const mapped = mapGeminiErrorResponse(err);
    return jsonResponse({ code: mapped.code, error: mapped.message }, mapped.httpStatus);
  }
}

async function handleRoleplayPost(request: Request, apiKey: string): Promise<Response> {
  const body = ((await request.json().catch(() => ({}))) || {}) as Record<string, unknown>;
  const topic = clampString(body.topic || 'Café & Bakery Order', 120) || 'Café & Bakery Order';
  const cefrLevel = normalizeCefr(body.cefrLevel);
  const tone = clampString(body.tone || 'Friendly', 40) || 'Friendly';

  if (!apiKey) {
    return jsonResponse({ code: 'AI_NOT_CONFIGURED', error: 'Server AI key not configured' }, 503);
  }

  try {
    const rawText = await callGeminiRest(apiKey, {
      contents: [
        {
          role: 'user',
          parts: [
            {
              text: `Generate a realistic two-speaker English roleplay script for CEFR ${cefrLevel} learners. Topic: "${topic}". Tone: ${tone}. Include 6 alternating dialogue lines (speakerRole A or B, text, keyHint), 1-2 helpful vocabulary highlights per line when useful, and 2 fun plot twists.`,
            },
          ],
        },
      ],
      generationConfig: {
        thinkingConfig: { thinkingLevel: 'LOW' },
        responseMimeType: 'application/json',
        responseSchema: {
          type: 'OBJECT',
          properties: {
            title: { type: 'STRING' },
            setting: { type: 'STRING' },
            roleAName: { type: 'STRING' },
            roleBName: { type: 'STRING' },
            goal: { type: 'STRING' },
            lines: {
              type: 'ARRAY',
              items: {
                type: 'OBJECT',
                properties: {
                  speakerRole: { type: 'STRING' },
                  text: { type: 'STRING' },
                  keyHint: { type: 'STRING' },
                  highlights: {
                    type: 'ARRAY',
                    items: {
                      type: 'OBJECT',
                      properties: {
                        phrase: { type: 'STRING' },
                        meaning: { type: 'STRING' },
                        example: { type: 'STRING' },
                      },
                    },
                  },
                },
                required: ['speakerRole', 'text'],
              },
            },
            plotTwists: { type: 'ARRAY', items: { type: 'STRING' } },
          },
          required: ['title', 'setting', 'roleAName', 'roleBName', 'goal', 'lines'],
        },
      },
    });
    const parsed = extractJsonPayload<Record<string, unknown>>(rawText);
    return jsonResponse({
      id: `ai_rp_${Date.now().toString(36)}`,
      cefrLevel,
      source: 'AI',
      ...parsed,
    });
  } catch (err) {
    const mapped = mapGeminiErrorResponse(err);
    return jsonResponse({ code: mapped.code, error: mapped.message }, mapped.httpStatus);
  }
}

async function handleEvaluateSpeechPost(request: Request, apiKey: string): Promise<Response> {
  const body = ((await request.json().catch(() => ({}))) || {}) as Record<string, unknown>;
  const targetLine = clampString(body.expected ?? body.targetLine ?? '', 500);
  const spokenText = clampString(body.spoken ?? body.spokenText ?? '', 500);
  const cefrLevel = normalizeCefr(body.cefrLevel);

  if (!targetLine || !spokenText) {
    return jsonResponse({ error: 'Both expected line and spoken text are required.' }, 400);
  }
  if (!apiKey) {
    return jsonResponse({ code: 'AI_NOT_CONFIGURED', error: 'Server AI key not configured' }, 503);
  }

  try {
    const rawText = await callGeminiRest(apiKey, {
      contents: [
        {
          role: 'user',
          parts: [
            {
              text: `Evaluate a CEFR ${cefrLevel} English learner speaking practice.\nTarget sentence: "${targetLine}"\nLearner said: "${spokenText}"\nReturn accuracyPct (0-100), short encouraging feedback, and one pronunciation or fluency tip.`,
            },
          ],
        },
      ],
      generationConfig: {
        thinkingConfig: { thinkingLevel: 'LOW' },
        responseMimeType: 'application/json',
        responseSchema: {
          type: 'OBJECT',
          properties: {
            accuracyPct: { type: 'INTEGER' },
            feedback: { type: 'STRING' },
            tip: { type: 'STRING' },
          },
          required: ['accuracyPct', 'feedback', 'tip'],
        },
      },
    });
    const parsed = extractJsonPayload<Record<string, unknown>>(rawText);
    return jsonResponse(parsed);
  } catch (err) {
    const mapped = mapGeminiErrorResponse(err);
    return jsonResponse({ code: mapped.code, error: mapped.message }, mapped.httpStatus);
  }
}

async function handleRecognizeHandwritingPost(request: Request, apiKey: string): Promise<Response> {
  const body = ((await request.json().catch(() => ({}))) || {}) as Record<string, unknown>;
  const rawBase64 = String(body.imageBase64 || '').trim();
  const mimeRaw = String(body.mimeType || 'image/png').trim().toLowerCase();
  const mimeType =
    mimeRaw === 'image/jpeg' || mimeRaw === 'image/webp' || mimeRaw === 'image/png'
      ? mimeRaw
      : 'image/png';
  const langHint = clampString(body.languageHint || 'AUTO', 20).toUpperCase();

  if (!rawBase64 || rawBase64.length > 700_000 || !/^[A-Za-z0-9+/=]+$/.test(rawBase64)) {
    return jsonResponse(
      { code: 'INVALID_INPUT', error: 'A valid handwriting image is required.' },
      400
    );
  }

  if (!apiKey) {
    return jsonResponse(
      {
        code: 'AI_NOT_CONFIGURED',
        error:
          'Gemini AI key is not available in Worker runtime yet. Add GEMINI_API_KEY under Worker Settings > Variables and Secrets and redeploy.',
      },
      503
    );
  }

  const languageNote =
    langHint === 'AR'
      ? 'The writing is likely in Arabic (or mixed Arabic/English).'
      : langHint === 'EN'
      ? 'The writing is likely in English.'
      : 'The writing may be in English, Arabic, or both.';

  try {
    const rawText = await callGeminiRest(
      apiKey,
      {
        contents: [
          {
            role: 'user',
            parts: [
              { inlineData: { mimeType, data: rawBase64 } },
              {
                text: `Transcribe the handwritten words, phrases, or equations in this whiteboard image accurately. ${languageNote} Preserve line breaks if there are multiple lines. Return ONLY JSON matching {"text": "..."}. If there is no readable handwriting, return {"text": ""}. Do not add commentary or extra explanations.`,
              },
            ],
          },
        ],
        generationConfig: {
          responseMimeType: 'application/json',
          thinkingConfig: { thinkingLevel: 'LOW' },
        },
      },
      2,
      20_000
    );

    const parsed = extractJsonPayload<{ text?: string }>(rawText);
    const cleanText = String(parsed?.text ?? '').trim().slice(0, 240);
    return jsonResponse({ text: cleanText });
  } catch (err: any) {
    const mapped = mapGeminiErrorResponse(err);
    return jsonResponse({ code: mapped.code, error: mapped.message }, mapped.httpStatus);
  }
}

export async function handleWorkerRequest(
  request: Request,
  env: CloudflareWorkerEnv
): Promise<Response> {
  const url = new URL(request.url);

  if (url.pathname === '/ws/tutor') {
    return handleTutorWebSocketUpgrade(request, env || {});
  }

  if (url.pathname.startsWith('/api/tutor')) {
    const tutorRes = await handleTutorWorkerRequest(
      request,
      env || {},
      firebaseConfig as {
        projectId?: string;
        apiKey?: string;
        firestoreDatabaseId?: string;
      },
    );
    if (tutorRes) return tutorRes;
  }

  if (url.pathname.startsWith('/api/') && request.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type',
      },
    });
  }

  const apiKey = await resolveWorkerGeminiKey(env || {});

  if (url.pathname === '/api/health' && request.method === 'GET') {
    return jsonResponse({
      ok: true,
      aiConfigured: Boolean(apiKey),
      model: MODEL_NAME,
      runtime: 'cloudflare-worker',
    });
  }

  if (url.pathname === '/api/firestore-status' && request.method === 'GET') {
    try {
      const cfg = firebaseConfig as {
        projectId?: string;
        apiKey?: string;
        firestoreDatabaseId?: string;
      };
      const projectId = String(cfg?.projectId || '').trim();
      const fbApiKey = String(cfg?.apiKey || '').trim();
      const explicitDbId = String(cfg?.firestoreDatabaseId || '').trim();
      const databaseId = explicitDbId || '(default)';
      if (!projectId || !fbApiKey) {
        return jsonResponse({ configured: false, available: false, reason: 'incomplete_config' });
      }

      const cacheKey = `${projectId}:${databaseId}`;
      if (
        cachedFirestoreStatus &&
        cachedFirestoreStatus.key === cacheKey &&
        Date.now() - cachedFirestoreStatus.checkedAt < 30_000
      ) {
        return jsonResponse({
          configured: Boolean(explicitDbId),
          available: cachedFirestoreStatus.available,
          ...(cachedFirestoreStatus.reason ? { reason: cachedFirestoreStatus.reason } : {}),
        });
      }

      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 3500);
      try {
        const probeRes = await fetch(
          `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
            projectId
          )}/databases/${encodeURIComponent(databaseId)}/documents/test/connection`,
          {
            method: 'GET',
            headers: { 'x-goog-api-key': fbApiKey },
            signal: controller.signal,
          }
        );
        if (probeRes.status === 404) {
          const text = await probeRes.text().catch(() => '');
          if (/does not exist|database\b.*\bnot found/i.test(text)) {
            cachedFirestoreStatus = {
              key: cacheKey,
              available: false,
              checkedAt: Date.now(),
              reason: 'database_not_found',
            };
            return jsonResponse({
              configured: Boolean(explicitDbId),
              available: false,
              reason: 'database_not_found',
            });
          }
        }
        cachedFirestoreStatus = {
          key: cacheKey,
          available: true,
          checkedAt: Date.now(),
        };
        return jsonResponse({ configured: Boolean(explicitDbId), available: true });
      } finally {
        clearTimeout(timeoutId);
      }
    } catch {
      return jsonResponse({ configured: false, available: false, reason: 'probe_error' });
    }
  }

  if (url.pathname.startsWith('/api/ai/')) {
    const clientIp =
      request.headers.get('cf-connecting-ip') ||
      request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
      'unknown';
    if (!checkWorkerAiRateLimit(clientIp)) {
      return jsonResponse(
        {
          code: 'RATE_LIMITED',
          error: 'Too many AI requests right now. Please wait a minute and try again.',
        },
        429
      );
    }
  }

  if (url.pathname === '/api/ai/quiz' && request.method === 'POST') {
    return handleQuizPost(request, apiKey);
  }

  if (url.pathname === '/api/ai/roleplay' && request.method === 'POST') {
    return handleRoleplayPost(request, apiKey);
  }

  if (url.pathname === '/api/ai/evaluate-speech' && request.method === 'POST') {
    return handleEvaluateSpeechPost(request, apiKey);
  }

  if (url.pathname === '/api/ai/recognize-handwriting' && request.method === 'POST') {
    return handleRecognizeHandwritingPost(request, apiKey);
  }

  if (url.pathname.startsWith('/api/')) {
    return jsonResponse({ code: 'NOT_FOUND', error: 'API route not found.' }, 404);
  }

  if (env.ASSETS) {
    return env.ASSETS.fetch(request);
  }

  return new Response('Static asset handler unavailable', { status: 404 });
}

export default {
  fetch(request: Request, env: CloudflareWorkerEnv): Promise<Response> {
    return handleWorkerRequest(request, env);
  },
};
