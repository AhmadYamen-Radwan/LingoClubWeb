import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number((process.env.PORT && process.env.PORT !== '8080' ? process.env.PORT : '') || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';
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

function getAiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || !apiKey.trim()) return null;
  return new GoogleGenAI({
    apiKey: apiKey.trim(),
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } }
  });
}

function clampQuestionCount(n: unknown): number {
  const val = Number(n);
  if (!Number.isFinite(val)) return 10;
  return Math.max(3, Math.min(60, Math.round(val)));
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, aiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()) });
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
        error: 'Server AI key (GEMINI_API_KEY) is not configured yet.',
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
      const batchSize = 20;
      const batches = Math.ceil(count / batchSize);
      const allQuestions: any[] = [];
      let detectedTitle =
        resolvedTopic || (sourceText ? 'Study Notes Challenge' : domainLabels[subjectDomain] || 'Interactive Quiz');

      for (let b = 0; b < batches; b++) {
        const needed = Math.min(batchSize, count - allQuestions.length);

        const formatDirective =
          questionMode === 'MCQ'
            ? `Every item MUST be MULTIPLE_CHOICE with 4 plausible options and correctIndex (0..3).`
            : questionMode === 'TRUE_FALSE'
            ? `Every item MUST be TRUE_FALSE with 2 options (${isArabicPrimary ? '["صحيح","خطأ"]' : '["True","False"]'}) and correctIndex 0 or 1.`
            : questionMode === 'TYPE_ANSWER'
            ? `Every item MUST be TYPE_ANSWER where options has 1 crisp primary answer and acceptedAnswers lists 2-4 valid short variants (exact terms, abbreviations, or Arabic/English equivalents).`
            : questionMode === 'SLIDES_AND_QUIZ'
            ? `Blend interactive Teaching SLIDE items (type="SLIDE", options=[], slideSubtitle, 2-3 bullets, slideEmoji, slideAccent INDIGO|MINT|AMBER|CORAL, optional slideArabicNote) introducing key ideas BEFORE quiz items across MULTIPLE_CHOICE, TRUE_FALSE, TYPE_ANSWER, and 1 fun POLL.`
            : `Mix engaging question formats across MULTIPLE_CHOICE (4 options), TRUE_FALSE (2 options), TYPE_ANSWER (short typed answer with acceptedAnswers), and 1 open POLL.`;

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
          `Return strictly valid JSON matching the schema with ${needed} items. Never invent fake citations.`,
        ].join('\n');

        const userContents = [
          `Build ${needed} distinct items for batch ${b + 1}.`,
          resolvedTopic ? `Focus Topic: ${resolvedTopic}` : '',
          customPrompt ? `Additional Instructions: ${customPrompt}` : '',
          sourceText
            ? `Base your questions and teaching slides directly on these study notes:\n---\n${sourceText}\n---`
            : '',
        ]
          .filter(Boolean)
          .join('\n\n');

        const response = await ai.models.generateContent({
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
                    required: ['prompt']
                  }
                }
              },
              required: ['questions']
            }
          }
        });

        const parsed = JSON.parse(response.text || '{}');
        if (b === 0 && parsed.title) {
          detectedTitle = String(parsed.title).slice(0, 80);
        }
        if (Array.isArray(parsed.questions)) {
          for (const q of parsed.questions) {
            if (!q?.prompt) continue;
            const rawType = String(q.type || 'MULTIPLE_CHOICE').trim().toUpperCase();
            const enforcedType =
              questionMode === 'MCQ'
                ? 'MULTIPLE_CHOICE'
                : questionMode === 'TRUE_FALSE'
                ? 'TRUE_FALSE'
                : questionMode === 'TYPE_ANSWER'
                ? 'TYPE_ANSWER'
                : rawType;
            const qType =
              enforcedType === 'SLIDE' ||
              enforcedType === 'TRUE_FALSE' ||
              enforcedType === 'TYPE_ANSWER' ||
              enforcedType === 'POLL'
                ? enforcedType
                : 'MULTIPLE_CHOICE';

            if (qType === 'SLIDE') {
              const bullets = Array.isArray(q.bullets)
                ? q.bullets.map((line: unknown) => clampString(line, 160)).filter(Boolean).slice(0, 4)
                : [];
              const rawAccent = String(q.slideAccent || 'INDIGO').toUpperCase();
              const slideAccent =
                rawAccent === 'MINT' || rawAccent === 'AMBER' || rawAccent === 'CORAL'
                  ? rawAccent
                  : 'INDIGO';
              allQuestions.push({
                prompt: clampString(q.prompt, 240),
                type: 'SLIDE',
                options: [],
                correctIndex: 0,
                timeLimitSec: 0,
                tip: clampString(q.tip || '', 220),
                slideSubtitle: clampString(q.slideSubtitle || '', 160),
                bullets,
                slideEmoji: clampString(q.slideEmoji || '📖', 8) || '📖',
                slideAccent,
                slideLayout: 'KEY_TAKEAWAY',
                slideArabicNote: clampString(q.slideArabicNote || '', 200),
              });
              continue;
            }

            if (qType === 'TYPE_ANSWER') {
              const accepted = Array.isArray(q.acceptedAnswers)
                ? q.acceptedAnswers.map((a: unknown) => clampString(a, 80)).filter(Boolean)
                : [];
              const firstOpt = Array.isArray(q.options) ? clampString(q.options[0], 80) : '';
              const primary = firstOpt || accepted[0] || '';
              if (!primary) continue;
              if (!accepted.includes(primary)) accepted.unshift(primary);
              allQuestions.push({
                prompt: clampString(q.prompt, 240),
                type: 'TYPE_ANSWER',
                options: [primary],
                acceptedAnswers: accepted.slice(0, 6),
                correctIndex: 0,
                timeLimitSec: Math.max(12, Math.min(60, Number(q.timeLimitSec || 25))),
                tip: clampString(q.tip || '', 220),
              });
              continue;
            }

            if (qType === 'TRUE_FALSE') {
              const opts =
                Array.isArray(q.options) && q.options.length >= 2
                  ? [clampString(q.options[0], 60), clampString(q.options[1], 60)]
                  : isArabicPrimary
                  ? ['صحيح', 'خطأ']
                  : ['True', 'False'];
              const correctIndex = Number(q.correctIndex) === 1 ? 1 : 0;
              allQuestions.push({
                prompt: clampString(q.prompt, 240),
                type: 'TRUE_FALSE',
                options: opts,
                correctIndex,
                timeLimitSec: Math.max(10, Math.min(60, Number(q.timeLimitSec || 18))),
                tip: clampString(q.tip || '', 220),
              });
              continue;
            }

            if (Array.isArray(q?.options) && q.options.length >= 2) {
              const opts = q.options.slice(0, 4).map((o: unknown) => clampString(o, 140));
              if (qType === 'MULTIPLE_CHOICE') {
                while (opts.length < 4) opts.push(`Option ${opts.length + 1}`);
              }
              const maxIdx = Math.max(0, opts.length - 1);
              const correctIndex = Math.max(0, Math.min(maxIdx, Number(q.correctIndex || 0)));
              allQuestions.push({
                prompt: clampString(q.prompt, 240),
                type: qType,
                options: opts,
                correctIndex,
                timeLimitSec: Math.max(10, Math.min(60, Number(q.timeLimitSec || 20))),
                tip: clampString(q.tip || '', 220)
              });
            }
          }
        }
      }

      if (allQuestions.length === 0) {
        res.status(502).json({
          code: 'EMPTY_AI_RESPONSE',
          error: 'AI returned no valid questions for this prompt. Please try broadening your topic.',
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
        source: 'AI'
      });
    } catch (err: any) {
      const status = Number(err?.status || err?.statusCode || 500);
      const httpStatus = status >= 400 && status < 600 ? status : 500;
      res.status(httpStatus).json({
        code: httpStatus === 429 ? 'RATE_LIMITED' : 'AI_REQUEST_FAILED',
        error: err?.message || 'AI quiz generation failed',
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
      const response = await ai.models.generateContent({
        model: MODEL_NAME,
        contents: `Generate a realistic two-speaker English roleplay script for CEFR ${cefrLevel} learners. Topic: "${topic}". Tone: ${tone}. Include 6 alternating dialogue lines (speakerRole A or B, text, keyHint), 1-2 helpful vocabulary highlights per line when useful, and 2 fun plot twists.`,
        config: {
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
                          example: { type: Type.STRING }
                        }
                      }
                    }
                  },
                  required: ['speakerRole', 'text']
                }
              },
              plotTwists: { type: Type.ARRAY, items: { type: Type.STRING } }
            },
            required: ['title', 'setting', 'roleAName', 'roleBName', 'goal', 'lines']
          }
        }
      });

      const parsed = JSON.parse(response.text || '{}');
      res.json({
        id: `ai_rp_${Date.now().toString(36)}`,
        cefrLevel,
        source: 'AI',
        ...parsed
      });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'AI roleplay generation failed' });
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
      const response = await ai.models.generateContent({
        model: MODEL_NAME,
        contents: `Evaluate a CEFR ${cefrLevel} English learner speaking practice.\nTarget sentence: "${targetLine}"\nLearner said: "${spokenText}"\nReturn accuracyPct (0-100), short encouraging feedback, and one pronunciation or fluency tip.`,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              accuracyPct: { type: Type.INTEGER },
              feedback: { type: Type.STRING },
              tip: { type: Type.STRING }
            },
            required: ['accuracyPct', 'feedback', 'tip']
          }
        }
      });

      const parsed = JSON.parse(response.text || '{}');
      res.json(parsed);
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'AI speech evaluation failed' });
    }
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false, allowedHosts: true },
      appType: 'spa'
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
  } else {
    const distDir = path.join(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('/{*path}', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[LingoClub] Server listening on http://0.0.0.0:${PORT} (${IS_PROD ? 'production' : 'development'})`);
  });
}

startServer();
