import fs from 'node:fs';
import http from 'node:http';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import {
  extractJsonPayload,
  isTransientGeminiError,
  mapGeminiErrorResponse,
  mergeUniqueGeneratedQuestions,
  normalizeGeneratedQuizQuestion,
} from './src/utils/quizGeneratorHelpers.ts';
import {
  attachTutorWebSocketServer,
  registerTutorClassroomRoutes,
} from './server/tutorClassroom.ts';
import { validateAiRecapResponse } from './src/utils/afterClassHelpers.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function loadLocalEnvFiles(): void {
  for (const filename of ['.env.local', '.env']) {
    const filePath = path.join(__dirname, filename);
    if (!fs.existsSync(filePath)) continue;
    try {
      const content = fs.readFileSync(filePath, 'utf8');
      for (const rawLine of content.split(/\r?\n/)) {
        const line = rawLine.trim();
        if (!line || line.startsWith('#')) continue;
        const eqIdx = line.indexOf('=');
        if (eqIdx <= 0) continue;
        const key = line.slice(0, eqIdx).trim();
        let val = line.slice(eqIdx + 1).trim();
        if (
          (val.startsWith('"') && val.endsWith('"')) ||
          (val.startsWith("'") && val.endsWith("'"))
        ) {
          val = val.slice(1, -1);
        }
        if (key && !(key in process.env)) {
          process.env[key] = val;
        }
      }
    } catch {
      // Ignore unreadable env file
    }
  }
}

loadLocalEnvFiles();

const HAS_DIST = fs.existsSync(path.join(__dirname, 'dist', 'index.html'));
const IS_PROD =
  process.env.NODE_ENV === 'production' || (process.env.NODE_ENV !== 'development' && HAS_DIST);
const PORT = IS_PROD
  ? Number(process.env.PORT || 3000)
  : Number((process.env.PORT && process.env.PORT !== '8080' ? process.env.PORT : '') || 3000);
const MODEL_NAME = 'gemini-4-hydrogen';

const VALID_CEFR_LEVELS = new Set(['A1', 'A2', 'B1', 'B2']);
const AI_RATE_LIMIT_WINDOW_MS = 60_000;
const AI_RATE_LIMIT_MAX_REQUESTS = 25;
const aiRateBuckets = new Map<string, number[]>();

function normalizeCefr(val: unknown): string {
  const upper = String(val || 'B1').trim().toUpperCase();
  return VALID_CEFR_LEVELS.has(upper) ? upper : 'B1';
}

function clampString(val: unknown, maxLen: number): string {
  return String(val ?? '').trim().slice(0, maxLen);
}

function checkAiRateLimit(ip: string): boolean {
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

function getGeminiApiKey(): string {
  return String(process.env.GEMINI_API_KEY || '').trim();
}

function getAiClient(): GoogleGenAI | null {
  const apiKey = getGeminiApiKey();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

async function withGeminiRetry<T>(task: () => Promise<T>, maxRetries = 2): Promise<T> {
  let attempt = 0;
  let lastError: unknown;
  while (attempt <= maxRetries) {
    try {
      return await task();
    } catch (err) {
      lastError = err;
      if (attempt >= maxRetries || !isTransientGeminiError(err)) {
        throw err;
      }
      const delayMs = 450 * Math.pow(2, attempt);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
      attempt += 1;
    }
  }
  throw lastError;
}

function clampQuestionCount(n: unknown): number {
  const val = Number(n);
  if (!Number.isFinite(val)) return 10;
  return Math.max(3, Math.min(60, Math.round(val)));
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));

  app.use('/api', (req, res, next) => {
    const origin = String(req.headers.origin || '');
    const host = String(req.headers['x-forwarded-host'] || req.headers.host || '');
    if (origin && host) {
      try {
        if (new URL(origin).host === host) {
          res.setHeader('Access-Control-Allow-Origin', origin);
          res.setHeader('Vary', 'Origin');
        }
      } catch {
        // Ignore malformed Origin header
      }
    }
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  registerTutorClassroomRoutes(app, __dirname);

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      aiConfigured: Boolean(getGeminiApiKey()),
      model: MODEL_NAME,
    });
  });

  let cachedFirestoreStatus: { key: string; available: boolean; checkedAt: number; reason?: string } | null =
    null;

  app.get('/api/firestore-status', async (_req, res) => {
    try {
      const cfgPath = path.join(__dirname, 'firebase-applet-config.json');
      if (!fs.existsSync(cfgPath)) {
        res.json({ configured: false, available: false, reason: 'missing_config' });
        return;
      }
      const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as {
        projectId?: string;
        apiKey?: string;
        firestoreDatabaseId?: string;
      };
      const projectId = String(cfg.projectId || '').trim();
      const apiKey = String(cfg.apiKey || '').trim();
      const explicitDbId = String(cfg.firestoreDatabaseId || '').trim();
      const databaseId = explicitDbId || '(default)';
      if (!projectId || !apiKey) {
        res.json({ configured: false, available: false, reason: 'incomplete_config' });
        return;
      }

      const cacheKey = `${projectId}:${databaseId}`;
      if (cachedFirestoreStatus && cachedFirestoreStatus.key === cacheKey && Date.now() - cachedFirestoreStatus.checkedAt < 30_000) {
        res.json({
          configured: Boolean(explicitDbId),
          available: cachedFirestoreStatus.available,
          ...(cachedFirestoreStatus.reason ? { reason: cachedFirestoreStatus.reason } : {}),
        });
        return;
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
            headers: { 'x-goog-api-key': apiKey },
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
            res.json({
              configured: Boolean(explicitDbId),
              available: false,
              reason: 'database_not_found',
            });
            return;
          }
        }
        cachedFirestoreStatus = {
          key: cacheKey,
          available: true,
          checkedAt: Date.now(),
        };
        res.json({ configured: Boolean(explicitDbId), available: true });
      } finally {
        clearTimeout(timeoutId);
      }
    } catch {
      res.json({ configured: false, available: false, reason: 'probe_error' });
    }
  });

  app.use('/api/ai', (req, res, next) => {
    const clientIp = String(req.ip || req.socket?.remoteAddress || 'unknown');
    if (!checkAiRateLimit(clientIp)) {
      res.status(429).json({ error: 'Too many AI requests right now. Please wait a minute and try again.' });
      return;
    }
    next();
  });

  app.post('/api/ai/quiz', async (req, res) => {
    const body = req.body || {};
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
      res.status(400).json({
        code: 'INVALID_INPUT',
        error: 'Please provide a topic, scenario prompt, or pasted study notes.',
      });
      return;
    }

    const ai = getAiClient();
    if (!ai) {
      res.status(503).json({
        code: 'AI_NOT_CONFIGURED',
        error:
          'Gemini AI key is not set on this server yet. Add GEMINI_API_KEY in Settings > Secrets to generate live Gemini quizzes.',
      });
      return;
    }

    const count = clampQuestionCount(body.questionCount);
    const combinedInput = `${resolvedTopic} ${customPrompt} ${sourceText}`;
    const detectedArabic = /[\u0600-\u06FF]/.test(combinedInput);
    const isArabicPrimary =
      requestedLang === 'AR' || (requestedLang === 'AUTO' && detectedArabic);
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
      const batchSize = 18;
      const maxPasses = Math.ceil(count / batchSize) + 2;
      let allQuestions: ReturnType<typeof normalizeGeneratedQuizQuestion> extends infer Q
        ? NonNullable<Q>[]
        : never = [];
      let detectedTitle =
        resolvedTopic || (sourceText ? 'Study Notes Challenge' : domainLabels[subjectDomain] || 'Interactive Quiz');

      for (let b = 0; b < maxPasses && allQuestions.length < count; b++) {
        const remaining = count - allQuestions.length;
        const askCount =
          b === 0 && count <= batchSize
            ? count
            : Math.min(batchSize, remaining + (remaining > 4 ? 2 : 0));

        const formatDirective =
          questionMode === 'MCQ'
            ? `Every item MUST be MULTIPLE_CHOICE with 4 plausible options and correctIndex (0..3).`
            : questionMode === 'TRUE_FALSE'
            ? `Every item MUST be TRUE_FALSE with 2 options (${isArabicPrimary ? '["صحيح","خطأ"]' : '["True","False"]'}) and correctIndex 0 or 1. Balance True and False statements naturally.`
            : questionMode === 'TYPE_ANSWER'
            ? `Every item MUST be TYPE_ANSWER where options has 1 crisp primary answer and acceptedAnswers lists 2-4 valid short variants (exact terms, abbreviations, or Arabic/English equivalents).`
            : questionMode === 'SLIDES_AND_QUIZ'
            ? `Blend concise Teaching SLIDE items (~15-20% of items, type="SLIDE", options=[], slideSubtitle, 2-3 bullets, slideEmoji, slideAccent INDIGO|MINT|AMBER|CORAL, optional slideArabicNote) introducing key ideas BEFORE quiz questions across MULTIPLE_CHOICE, TRUE_FALSE, TYPE_ANSWER, and 1 fun POLL.`
            : `Mix engaging question formats across MULTIPLE_CHOICE (4 options), TRUE_FALSE (2 options, mixing both True and False), TYPE_ANSWER (short typed answer with acceptedAnswers), and 1 open POLL.`;

        const languageDirective = isBilingual
          ? `Write prompts and slide explanations primarily in clear English accompanied by concise Arabic helper meanings (in slideArabicNote or parentheses) so bilingual players enjoy both languages.`
          : isArabicPrimary
          ? `Write all prompts, options, slides, and tips in clear, engaging Modern Standard Arabic.`
          : `Write all prompts, options, slides, and tips in clear, natural English.`;

        const domainDirective =
          subjectDomain === 'LANGUAGE_EN'
            ? `Target English proficiency CEFR ${cefrLevel}.`
            : subjectDomain === 'CODING_MATH'
            ? `Focus on accurate code logic, algorithms, web/CS concepts, and mental math at ${difficultyLevel} difficulty.`
            : `Domain: ${domainLabels[subjectDomain] || 'General Knowledge'}. Difficulty: ${difficultyLevel}. Keep facts accurate, surprising, and lively.`;

        const systemInstruction = [
          `You create accurate, high-energy interactive trivia & learning decks for Kahoot-style live play and solo study.`,
          domainDirective,
          languageDirective,
          formatDirective,
          `Make every single question distinct, factually accurate, and unambiguous. Never invent fake citations.`,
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

        const response = await withGeminiRetry(() =>
          ai.models.generateContent({
            model: MODEL_NAME,
            contents: userContents,
            config: {
              systemInstruction,
              thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  title: { type: Type.STRING },
                  questions: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        prompt: { type: Type.STRING },
                        type: { type: Type.STRING },
                        correctAnswer: { type: Type.STRING },
                        options: { type: Type.ARRAY, items: { type: Type.STRING } },
                        correctIndex: { type: Type.INTEGER },
                        acceptedAnswers: { type: Type.ARRAY, items: { type: Type.STRING } },
                        timeLimitSec: { type: Type.INTEGER },
                        tip: { type: Type.STRING },
                        slideSubtitle: { type: Type.STRING },
                        bullets: { type: Type.ARRAY, items: { type: Type.STRING } },
                        slideEmoji: { type: Type.STRING },
                        slideAccent: { type: Type.STRING },
                        slideArabicNote: { type: Type.STRING },
                      },
                      required: ['prompt', 'type', 'options', 'correctIndex', 'tip'],
                    },
                  },
                },
                required: ['questions'],
              },
            },
          })
        );

        const parsed = extractJsonPayload<{ title?: string; questions?: unknown[] }>(response.text);
        if (b === 0 && parsed.title) {
          detectedTitle = String(parsed.title).slice(0, 80);
        }

        const normalizedBatch = Array.isArray(parsed.questions)
          ? parsed.questions
              .map((item) =>
                normalizeGeneratedQuizQuestion(item, {
                  questionMode,
                  isArabicPrimary,
                })
              )
              .filter((item): item is NonNullable<typeof item> => Boolean(item))
          : [];

        const { merged, addedCount } = mergeUniqueGeneratedQuestions(allQuestions, normalizedBatch, count);
        allQuestions = merged;
        if (addedCount === 0) {
          break;
        }
      }

      if (allQuestions.length === 0) {
        res.status(502).json({
          code: 'EMPTY_AI_RESPONSE',
          error: 'Gemini returned no valid questions for this prompt. Please try broadening your topic.',
        });
        return;
      }

      res.json({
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
    } catch (err: any) {
      const mapped = mapGeminiErrorResponse(err);
      res.status(mapped.httpStatus).json({
        code: mapped.code,
        error: mapped.message,
      });
    }
  });

  app.post('/api/ai/roleplay', async (req, res) => {
    const body = req.body || {};
    const topic = clampString(body.topic || 'Café & Bakery Order', 120) || 'Café & Bakery Order';
    const cefrLevel = normalizeCefr(body.cefrLevel);
    const tone = clampString(body.tone || 'Friendly', 40) || 'Friendly';

    const ai = getAiClient();
    if (!ai) {
      res.status(503).json({ error: 'Server AI key not configured' });
      return;
    }

    try {
      const response = await withGeminiRetry(() =>
        ai.models.generateContent({
          model: MODEL_NAME,
          contents: `Generate a realistic two-speaker English roleplay script for CEFR ${cefrLevel} learners. Topic: "${topic}". Tone: ${tone}. Include 6 alternating dialogue lines (speakerRole A or B, text, keyHint), 1-2 helpful vocabulary highlights per line when useful, and 2 fun plot twists.`,
          config: {
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING },
                setting: { type: Type.STRING },
                roleAName: { type: Type.STRING },
                roleBName: { type: Type.STRING },
                goal: { type: Type.STRING },
                lines: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      speakerRole: { type: Type.STRING },
                      text: { type: Type.STRING },
                      keyHint: { type: Type.STRING },
                      highlights: {
                        type: Type.ARRAY,
                        items: {
                          type: Type.OBJECT,
                          properties: {
                            phrase: { type: Type.STRING },
                            meaning: { type: Type.STRING },
                            example: { type: Type.STRING },
                          },
                        },
                      },
                    },
                    required: ['speakerRole', 'text'],
                  },
                },
                plotTwists: { type: Type.ARRAY, items: { type: Type.STRING } },
              },
              required: ['title', 'setting', 'roleAName', 'roleBName', 'goal', 'lines'],
            },
          },
        })
      );

      const parsed = extractJsonPayload<Record<string, unknown>>(response.text);
      res.json({
        id: `ai_rp_${Date.now().toString(36)}`,
        cefrLevel,
        source: 'AI',
        ...parsed,
      });
    } catch (err: any) {
      const mapped = mapGeminiErrorResponse(err);
      res.status(mapped.httpStatus).json({ code: mapped.code, error: mapped.message });
    }
  });

  app.post('/api/ai/evaluate-speech', async (req, res) => {
    const body = req.body || {};
    const targetLine = clampString(body.expected ?? body.targetLine ?? '', 500);
    const spokenText = clampString(body.spoken ?? body.spokenText ?? '', 500);
    const cefrLevel = normalizeCefr(body.cefrLevel);
    if (!targetLine || !spokenText) {
      res.status(400).json({ error: 'Both expected line and spoken text are required.' });
      return;
    }

    const ai = getAiClient();
    if (!ai) {
      res.status(503).json({ error: 'Server AI key not configured' });
      return;
    }

    try {
      const response = await withGeminiRetry(() =>
        ai.models.generateContent({
          model: MODEL_NAME,
          contents: `Evaluate a CEFR ${cefrLevel} English learner speaking practice.\nTarget sentence: "${targetLine}"\nLearner said: "${spokenText}"\nReturn accuracyPct (0-100), short encouraging feedback, and one pronunciation or fluency tip.`,
          config: {
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                accuracyPct: { type: Type.INTEGER },
                feedback: { type: Type.STRING },
                tip: { type: Type.STRING },
              },
              required: ['accuracyPct', 'feedback', 'tip'],
            },
          },
        })
      );

      const parsed = extractJsonPayload<Record<string, unknown>>(response.text);
      res.json(parsed);
    } catch (err: any) {
      const mapped = mapGeminiErrorResponse(err);
      res.status(mapped.httpStatus).json({ code: mapped.code, error: mapped.message });
    }
  });

  app.post('/api/ai/recognize-handwriting', async (req, res) => {
    const body = req.body || {};
    const rawBase64 = String(body.imageBase64 || '').trim();
    const mimeRaw = String(body.mimeType || 'image/png').trim().toLowerCase();
    const mimeType =
      mimeRaw === 'image/jpeg' || mimeRaw === 'image/webp' || mimeRaw === 'image/png'
        ? mimeRaw
        : 'image/png';
    const langHint = clampString(body.languageHint || 'AUTO', 20).toUpperCase();

    if (!rawBase64 || rawBase64.length > 700_000 || !/^[A-Za-z0-9+/=]+$/.test(rawBase64)) {
      res.status(400).json({ code: 'INVALID_INPUT', error: 'A valid handwriting image is required.' });
      return;
    }

    const ai = getAiClient();
    if (!ai) {
      res.status(503).json({
        code: 'AI_NOT_CONFIGURED',
        error: 'Gemini AI key is not set on this server yet. Add GEMINI_API_KEY in Settings > Secrets.',
      });
      return;
    }

    const languageNote =
      langHint === 'AR'
        ? 'The writing is likely in Arabic (or mixed Arabic/English).'
        : langHint === 'EN'
        ? 'The writing is likely in English.'
        : 'The writing may be in English, Arabic, or both.';

    try {
      const interaction = await withGeminiRetry(() =>
        ai.interactions.create({
          model: 'gemini-helium',
          system_instruction:
            'You transcribe handwritten whiteboard text accurately with no commentary. Preserve line breaks. If nothing is readable, return an empty string.',
          input: [
            {
              type: 'image',
              mime_type: mimeType,
              data: rawBase64,
            },
            {
              type: 'text',
              text: `Transcribe the handwritten words, phrases, or equations in this whiteboard image. ${languageNote}`,
            },
          ],
          generation_config: { thinking_level: 'low' },
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                text: { type: 'string', description: 'Exact transcribed handwritten text.' },
              },
              required: ['text'],
            },
          },
          store: false,
        })
      );

      const parsed = extractJsonPayload<{ text?: string }>(interaction.output_text || '');
      const cleanText = String(parsed?.text ?? '').trim().slice(0, 240);
      res.json({ text: cleanText });
    } catch (err: any) {
      const mapped = mapGeminiErrorResponse(err);
      res.status(mapped.httpStatus).json({ code: mapped.code, error: mapped.message });
    }
  });

  app.post('/api/ai/chamber-starter-pack', async (req, res) => {
    const body = req.body || {};
    const topic = clampString(body.topic || '', 140);
    const notes = clampString(body.notes || '', 3000);
    const cefrLevel = normalizeCefr(body.cefrLevel);
    const rawLang = String(body.languageMode || 'BILINGUAL').trim().toUpperCase();
    const languageMode =
      rawLang === 'EN' || rawLang === 'AR' || rawLang === 'BILINGUAL' ? rawLang : 'BILINGUAL';
    const rawGameKind = String(body.gameKind || 'VOCAB_MATCH').trim().toUpperCase();
    const gameKind =
      rawGameKind === 'WORD_SCRAMBLE' ||
      rawGameKind === 'SPEED_BLITZ' ||
      rawGameKind === 'MISSING_WORD'
        ? rawGameKind
        : 'VOCAB_MATCH';

    if (topic.length < 2 && notes.length < 10) {
      res.status(400).json({
        code: 'INVALID_INPUT',
        error: 'Enter a topic or short lesson outline first.',
      });
      return;
    }

    const ai = getAiClient();
    if (!ai) {
      res.status(503).json({
        code: 'AI_NOT_CONFIGURED',
        error:
          'Gemini AI key is not set on this server yet. Add GEMINI_API_KEY in Settings > Secrets to generate starter packs.',
      });
      return;
    }

    const langDirective =
      languageMode === 'AR'
        ? 'Primary language is Arabic. Keep vocab terms clear in Arabic (with concise English or meaning in meaningAr when useful), write quiz prompts/options in Arabic, and keep game clues in Arabic.'
        : languageMode === 'EN'
        ? `Primary language is English (CEFR ${cefrLevel}). Write clear natural English lesson notes, quiz prompts/options, and game clues.`
        : `Bilingual English & Arabic classroom (CEFR ${cefrLevel}). Fill both bodyEn and bodyAr concisely, give each English vocab term a clear Arabic meaningAr, write crisp English quiz prompts/options, and give helpful bilingual or clear clues in the game.`;

    const prompt = [
      `Create a cohesive classroom starter pack for a live tutor session.`,
      `Topic: ${topic || 'Classroom Lesson'}`,
      notes ? `Tutor notes/outline:\n${notes}` : '',
      langDirective,
      `Requirements:`,
      `- lesson: engaging title, 1-2 sentence summary, structured bodyEn & bodyAr (short bullet/section explanations ready for live teaching), and 6 practical vocab items (term, meaningAr, example).`,
      `- quiz: crisp title and 5 distinct questions mixing MULTIPLE_CHOICE (4 options, correctIndex 0..3) and TRUE_FALSE (2 options, correctIndex 0..1), with a short explanation.`,
      `- game: title, gameKind "${gameKind}", and 6 term/clue pairs matching the lesson vocab (with short example sentences).`,
      `Return strictly valid JSON matching the requested schema.`,
    ]
      .filter(Boolean)
      .join('\n\n');

    try {
      const interaction = await withGeminiRetry(() =>
        ai.interactions.create({
          model: 'gemini-helium',
          input: prompt,
          generation_config: { thinking_level: 'low' },
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                lesson: {
                  type: 'object',
                  properties: {
                    title: { type: 'string' },
                    summary: { type: 'string' },
                    bodyEn: { type: 'string' },
                    bodyAr: { type: 'string' },
                    vocab: {
                      type: 'array',
                      items: {
                        type: 'object',
                        properties: {
                          term: { type: 'string' },
                          meaningAr: { type: 'string' },
                          example: { type: 'string' },
                        },
                        required: ['term', 'meaningAr', 'example'],
                      },
                    },
                  },
                  required: ['title', 'summary', 'bodyEn', 'bodyAr', 'vocab'],
                },
                quiz: {
                  type: 'object',
                  properties: {
                    title: { type: 'string' },
                    questions: {
                      type: 'array',
                      items: {
                        type: 'object',
                        properties: {
                          type: { type: 'string', enum: ['MULTIPLE_CHOICE', 'TRUE_FALSE'] },
                          prompt: { type: 'string' },
                          options: { type: 'array', items: { type: 'string' } },
                          correctIndex: { type: 'integer' },
                          explanation: { type: 'string' },
                        },
                        required: ['type', 'prompt', 'options', 'correctIndex'],
                      },
                    },
                  },
                  required: ['title', 'questions'],
                },
                game: {
                  type: 'object',
                  properties: {
                    title: { type: 'string' },
                    gameKind: { type: 'string' },
                    pairs: {
                      type: 'array',
                      items: {
                        type: 'object',
                        properties: {
                          term: { type: 'string' },
                          clue: { type: 'string' },
                          example: { type: 'string' },
                        },
                        required: ['term', 'clue'],
                      },
                    },
                  },
                  required: ['title', 'pairs'],
                },
              },
              required: ['lesson', 'quiz', 'game'],
            },
          },
          store: false,
        }),
      );

      const parsed = extractJsonPayload<Record<string, unknown>>(interaction.output_text || '');
      if (!parsed) {
        res.status(502).json({ code: 'INVALID_AI_OUTPUT', error: 'AI returned an unreadable pack. Please try again.' });
        return;
      }
      res.json(parsed);
    } catch (err: any) {
      const mapped = mapGeminiErrorResponse(err);
      res.status(mapped.httpStatus).json({ code: mapped.code, error: mapped.message });
    }
  });

  app.post('/api/ai/session-recap', async (req, res) => {
    const body = req.body || {};
    const sessionTitle = clampString(body.sessionTitle || 'Live Classroom Session', 100);
    const sharedNotes = clampString(body.sharedNotes || '', 4000);
    const rawLang = String(body.languageMode || 'BILINGUAL').trim().toUpperCase();
    const languageMode =
      rawLang === 'EN' || rawLang === 'AR' || rawLang === 'BILINGUAL' ? rawLang : 'BILINGUAL';

    const sanitizeRefs = (arr: unknown, maxItems = 25): Array<{ id: string; title: string }> => {
      if (!Array.isArray(arr)) return [];
      const out: Array<{ id: string; title: string }> = [];
      for (const entry of arr) {
        if (!entry || typeof entry !== 'object') continue;
        const id = clampString((entry as Record<string, unknown>).id, 128).replace(/[^a-zA-Z0-9_-]/g, '');
        const title = clampString((entry as Record<string, unknown>).title, 90);
        if (id && title) out.push({ id, title });
        if (out.length >= maxItems) break;
      }
      return out;
    };

    const lessons = sanitizeRefs(body.lessons);
    const quizzes = sanitizeRefs(body.quizzes);
    const roleplays = sanitizeRefs(body.roleplays);
    const games = sanitizeRefs(body.games);
    const playlistTitles = Array.isArray(body.playlistTitles)
      ? body.playlistTitles.map((t: unknown) => clampString(t, 80)).filter(Boolean).slice(0, 15)
      : [];

    if (!sharedNotes && playlistTitles.length === 0 && lessons.length === 0 && quizzes.length === 0) {
      res.status(400).json({
        code: 'INVALID_INPUT',
        error: 'Add session notes or chamber lessons/quizzes first so the recap has context.',
      });
      return;
    }

    const ai = getAiClient();
    if (!ai) {
      res.status(503).json({
        code: 'AI_NOT_CONFIGURED',
        error:
          'Gemini AI key is not set on this server yet. Add GEMINI_API_KEY in Settings > Secrets to draft AI recaps.',
      });
      return;
    }

    const formatRefList = (label: string, items: Array<{ id: string; title: string }>) =>
      items.length > 0 ? `${label}:\n${items.map((x) => `- ${x.id}: ${x.title}`).join('\n')}` : '';

    const prompt = [
      `You are writing a warm, crisp after-class recap and actionable homework plan for students.`,
      `Session title: ${sessionTitle}`,
      `Classroom language mode: ${languageMode}`,
      sharedNotes ? `Live class notes:\n${sharedNotes}` : '',
      playlistTitles.length > 0 ? `Activities covered:\n- ${playlistTitles.join('\n- ')}` : '',
      formatRefList('Available lessons (use exact id as refId for kind="LESSON")', lessons),
      formatRefList('Available quizzes (use exact id as refId for kind="QUIZ")', quizzes),
      formatRefList('Available roleplays (use exact id as refId for kind="ROLEPLAY")', roleplays),
      formatRefList('Available games (use exact id as refId for kind="GAME")', games),
      `Rules:`,
      `- summaryEn: 1-2 short, encouraging sentences in plain English summarizing what students practiced.`,
      `- summaryAr: 1-2 short, encouraging sentences in clear Arabic summarizing what students practiced.`,
      `- keyTakeaways: 3 short bullet takeaways (no leading bullets).`,
      `- suggestedHomework: 2 to 4 concrete next-step tasks for students. Prefer referencing real lessons/quizzes/roleplays/games using their exact id in refId, or use kind="UNKNOWN_WORDS" (empty refId) or kind="PRACTICE" (empty refId).`,
      `- Keep instructions concise (1 sentence each). Never invent refId values not listed above.`,
      `Return strictly valid JSON matching the schema.`,
    ]
      .filter(Boolean)
      .join('\n\n');

    try {
      const interaction = await withGeminiRetry(() =>
        ai.interactions.create({
          model: 'gemini-helium',
          input: prompt,
          generation_config: { thinking_level: 'low' },
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                summaryEn: { type: 'string' },
                summaryAr: { type: 'string' },
                keyTakeaways: { type: 'array', items: { type: 'string' } },
                suggestedHomework: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      kind: {
                        type: 'string',
                        enum: ['LESSON', 'QUIZ', 'ROLEPLAY', 'GAME', 'UNKNOWN_WORDS', 'PRACTICE'],
                      },
                      title: { type: 'string' },
                      refId: { type: 'string' },
                      instructions: { type: 'string' },
                    },
                    required: ['kind', 'title', 'instructions'],
                  },
                },
              },
              required: ['summaryEn', 'summaryAr', 'keyTakeaways', 'suggestedHomework'],
            },
          },
          store: false,
        }),
      );

      const parsed = extractJsonPayload<Record<string, unknown>>(interaction.output_text || '');
      if (!parsed) {
        res.status(502).json({ code: 'INVALID_AI_OUTPUT', error: 'AI returned an unreadable recap. Please try again.' });
        return;
      }
      const validated = validateAiRecapResponse(parsed, {
        lessonIds: new Set(lessons.map((x) => x.id)),
        quizIds: new Set(quizzes.map((x) => x.id)),
        roleplayIds: new Set(roleplays.map((x) => x.id)),
        gameIds: new Set(games.map((x) => x.id)),
      });
      res.json(validated);
    } catch (err: any) {
      const mapped = mapGeminiErrorResponse(err);
      res.status(mapped.httpStatus).json({ code: mapped.code, error: mapped.message });
    }
  });

  let serveStaticDist = IS_PROD;
  if (!serveStaticDist) {
    try {
      const { createServer: createViteServer } = await import('vite');
      const vite = await createViteServer({
        server: { middlewareMode: true, hmr: false, ws: false, allowedHosts: true },
        appType: 'spa',
      });
      // HMR and WS are intentionally disabled in this preview runtime; serve Vite's
      // client helper exports cleanly without opening a failing WebSocket connection.
      app.get('/@vite/client', (_req, res) => {
        res.type('application/javascript').send(`
const sheetsMap = new Map();
if (typeof document !== 'undefined') {
  document.querySelectorAll('style[data-vite-dev-id]').forEach((el) => {
    sheetsMap.set(el.getAttribute('data-vite-dev-id'), el);
  });
}
const cspNonce =
  typeof document !== 'undefined'
    ? document.querySelector('meta[property=csp-nonce]')?.nonce
    : undefined;
let lastInsertedStyle;

export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    if (cspNonce) style.setAttribute('nonce', cspNonce);
    if (!lastInsertedStyle) {
      document.head.appendChild(style);
      setTimeout(() => {
        lastInsertedStyle = undefined;
      }, 0);
    } else {
      lastInsertedStyle.insertAdjacentElement('afterend', style);
    }
    lastInsertedStyle = style;
  } else {
    style.textContent = content;
  }
  sheetsMap.set(id, style);
}

export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    document.head.removeChild(style);
    sheetsMap.delete(id);
  }
}

export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptDeps() {},
    acceptExports() {},
    decline() {},
    dispose() {},
    prune() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}

export function injectQuery(url, queryToInject) {
  if (url[0] !== '.' && url[0] !== '/') return url;
  const pathname = url.replace(/[?#].*$/, '');
  const { search, hash } = new URL(url, 'http://vite.dev');
  return pathname + '?' + queryToInject + (search ? '&' + search.slice(1) : '') + (hash || '');
}

const BaseOverlay = typeof HTMLElement !== 'undefined' ? HTMLElement : class {};
export class ErrorOverlay extends BaseOverlay {}
`);
      });
      app.use(vite.middlewares);
    } catch {
      serveStaticDist = true;
    }
  }

  if (serveStaticDist) {
    const distDir = path.join(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('/{*path}', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const server = http.createServer(app);
  attachTutorWebSocketServer(server, __dirname);

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`[LingoClub] Server listening on http://0.0.0.0:${PORT} (${IS_PROD ? 'production' : 'development'})`);
  });
}

startServer();
