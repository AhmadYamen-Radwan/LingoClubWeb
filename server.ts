import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI, Type } from '@google/genai';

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
    const resolvedTopic = clampString(body.topic || body.prompt || '', 120);
    const customPrompt = clampString(body.customPrompt || '', 400);
    const cefrLevel = normalizeCefr(body.cefrLevel);
    const language = body.language;
    const rawMode = String(body.questionMode || 'MIXED').toUpperCase();
    const questionMode =
      rawMode === 'MCQ' || rawMode === 'SLIDES_AND_QUIZ' ? rawMode : 'MIXED';
    if (!resolvedTopic && !customPrompt) {
      res.status(400).json({ error: 'Please provide a quiz topic or prompt.' });
      return;
    }

    const ai = getAiClient();
    if (!ai) {
      res.status(503).json({ error: 'Server AI key not configured' });
      return;
    }

    const count = clampQuestionCount(body.questionCount);
    const isArabic =
      language === 'AR' ||
      (language !== 'EN' && /[\u0600-\u06FF]/.test(`${resolvedTopic} ${customPrompt}`));

    try {
      const batchSize = 20;
      const batches = Math.ceil(count / batchSize);
      const allQuestions: any[] = [];
      let detectedTitle = `${resolvedTopic || (isArabic ? 'اختبار تفاعلي' : 'LingoClub Quiz')} (${cefrLevel})`;

      for (let b = 0; b < batches; b++) {
        const needed = Math.min(batchSize, count - allQuestions.length);
        const typeGuideEn =
          questionMode === 'MCQ'
            ? `Use MULTIPLE_CHOICE items only (type = "MULTIPLE_CHOICE", 4 options, correctIndex 0-3).`
            : questionMode === 'SLIDES_AND_QUIZ'
            ? `Mix teaching SLIDE items (type = "SLIDE", options = [], slideSubtitle, 2-3 crisp bullets, slideEmoji, slideAccent INDIGO|MINT|AMBER|CORAL, optional slideArabicNote) before related quiz items, plus MULTIPLE_CHOICE, TRUE_FALSE (2 options: ["True","False"]), TYPE_ANSWER (acceptedAnswers array + 1 primary answer in options), and POLL (no wrong answer).`
            : `Mix engaging question types: MULTIPLE_CHOICE (4 options), TRUE_FALSE (2 options ["True","False"]), TYPE_ANSWER (acceptedAnswers + primary answer in options[0]), and 1 fun POLL.`;
        const typeGuideAr =
          questionMode === 'MCQ'
            ? `استخدم أسئلة الاختيار من متعدد فقط (type = "MULTIPLE_CHOICE"، 4 خيارات، correctIndex من 0 إلى 3).`
            : questionMode === 'SLIDES_AND_QUIZ'
            ? `ادمج شرائح تعليمية (type = "SLIDE"، options = []، مع slideSubtitle و2-3 bullets مختصرة وslideEmoji وslideAccent) تسبق الأسئلة، مع مزيج من MULTIPLE_CHOICE وTRUE_FALSE (خياران: ["صحيح","خطأ"]) وTYPE_ANSWER (مصفوفة acceptedAnswers وإجابة أولى في options) وPOLL.`
            : `نوّع أنماط الأسئلة بين MULTIPLE_CHOICE (4 خيارات) وTRUE_FALSE (["صحيح","خطأ"]) وTYPE_ANSWER (إجابة مكتوبة قصيرة في options[0] وacceptedAnswers) وPOLL.`;

        const promptText = isArabic
          ? [
              `أنشئ اختباراً تفاعلياً ممتعاً باللغة العربية الفصحى السليمة من ${needed} عنصر.`,
              `المجال: ${resolvedTopic || 'ألغاز الجرائم والعلوم والفضاء'}`,
              typeGuideAr,
              customPrompt ? `تعليمات إضافية: ${customPrompt}` : '',
              `تجنب أسئلة الإعراب والنحو المعقد تماماً. ركّز على المعلومات المشوقة والمنطق والاكتشافات.`,
            ]
              .filter(Boolean)
              .join('\n')
          : [
              `Create an engaging CEFR ${cefrLevel} English learning quiz deck with exactly ${needed} items.`,
              `Topic: ${resolvedTopic || 'Everyday English & Idioms'}`,
              typeGuideEn,
              customPrompt ? `Extra instructions: ${customPrompt}` : '',
              `Every quiz item must include a clear prompt, appropriate type, valid options, correctIndex, timeLimitSec (0 for SLIDE, 15-25 for questions), and a friendly teaching tip.`,
            ]
              .filter(Boolean)
              .join('\n');

        const response = await ai.models.generateContent({
          model: MODEL_NAME,
          contents: promptText,
          config: {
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
            const qType =
              rawType === 'SLIDE' ||
              rawType === 'TRUE_FALSE' ||
              rawType === 'TYPE_ANSWER' ||
              rawType === 'POLL'
                ? rawType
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
                  : isArabic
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
        res.status(502).json({ error: 'AI returned no valid questions' });
        return;
      }

      res.json({
        title: detectedTitle,
        topic: String(resolvedTopic || (isArabic ? 'ثقافة وعلوم' : 'English')).slice(0, 60),
        cefrLevel,
        language: isArabic ? 'AR' : 'EN',
        customPrompt,
        questions: allQuestions.slice(0, count),
        source: 'AI'
      });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'AI quiz generation failed' });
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
