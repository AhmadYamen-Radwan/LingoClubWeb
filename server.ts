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
  app.set('trust proxy', 1);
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
    const VALID_TYPES = [
      'MULTIPLE_CHOICE',
      'IMAGE_CHOICE',
      'SLIDE',
      'TRUE_FALSE',
      'TYPE_ANSWER',
      'CLOZE',
      'ORDER_WORDS',
    ];
    const STUDIO_IMAGES = [
      '/assets/img_quiz_arena.jpg',
      '/assets/img_roleplay_stage.jpg',
      '/assets/img_party_cards.jpg',
      '/assets/img_hero_studio.jpg',
      '/assets/img_3d_lingo_mascot.jpg',
    ];
    const requestedTypesRaw: string[] = Array.isArray(body.questionTypes)
      ? body.questionTypes.map((t: unknown) => String(t || '').trim().toUpperCase())
      : typeof body.questionTypes === 'string' && body.questionTypes.trim() && body.questionTypes.trim().toUpperCase() !== 'MIXED'
      ? [body.questionTypes.trim().toUpperCase()]
      : [];
    const activeTypes = requestedTypesRaw.filter((t) => VALID_TYPES.includes(t));
    const typesToUse = activeTypes.length > 0 ? activeTypes : VALID_TYPES;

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
        const typeListLabel = typesToUse.join(', ');
        const promptText = isArabic
          ? [
              `أنشئ اختباراً تفاعلياً ممتعاً باللغة العربية الفصحى المبسطة من ${needed} عنصر متنوع.`,
              `المجال: ${resolvedTopic || 'ألغاز الجرائم والعلوم والفضاء'}`,
              customPrompt ? `تعليمات إضافية: ${customPrompt}` : '',
              `الأنواع المطلوبة بالتناوب: ${typeListLabel}.`,
              `تجنب أسئلة الإعراب والنحو المعقد تماماً. ركّز على المعلومات المشوقة والمنطق والاكتشافات.`,
              `قواعد كل نوع:`,
              `- MULTIPLE_CHOICE: prompt و4 خيارات options و correctIndex (0..3).`,
              `- IMAGE_CHOICE: سؤال بصري مع imageUrl من [${STUDIO_IMAGES.join(', ')}] و imageCaption قصير و4 خيارات options و correctIndex (0..3).`,
              `- SLIDE: شريحة معرفية بدون خطأ أو عقوبة: slideTitle و slideBody و slideBullets (2-3 نقاط) و imageUrl اختياري من [${STUDIO_IMAGES.join(', ')}] و options = ["Continue"] و correctIndex = 0.`,
              `- TRUE_FALSE: عبارة للتحقق في prompt، و options = ["صح", "خطأ"]، و correctIndex = 0 (صح) أو 1 (خطأ).`,
              `- TYPE_ANSWER: سؤال مباشر في prompt، و acceptedAnswers (1-3 إجابات قصيرة مقبولة)، و options = [الإجابة الصحيحة، "—"]، و correctIndex = 0.`,
              `- CLOZE: جملة فيها فراغ: beforeBlank و afterBlank و4 خيارات options و correctIndex (0..3).`,
              `- ORDER_WORDS: ترتيب جملة قصيرة من 4 إلى 6 كلمات: tokens (الكلمات بالترتيب الصحيح)، و options = [الجملة المرتبة]، و correctIndex = 0.`,
              `أضف دائماً questionType و timeLimitSec (15-25) و tip قصيرة.`
            ]
              .filter(Boolean)
              .join('\n')
          : [
              `Create an engaging CEFR ${cefrLevel} English learning quiz with exactly ${needed} varied items.`,
              `Topic: ${resolvedTopic || 'Everyday English & Idioms'}`,
              customPrompt ? `Extra instructions: ${customPrompt}` : '',
              `Rotate through these questionType values: ${typeListLabel}.`,
              `Rules per questionType:`,
              `- MULTIPLE_CHOICE: clear prompt, 4 distinct options, correctIndex (0-3).`,
              `- IMAGE_CHOICE: visual prompt referencing a studio imageUrl chosen from [${STUDIO_IMAGES.join(', ')}], short imageCaption, 4 distinct options, correctIndex (0-3).`,
              `- SLIDE: friendly teaching/briefing slide (no wrong answer): slideTitle, slideBody, slideBullets (2-3 short tips), optional imageUrl from [${STUDIO_IMAGES.join(', ')}], options = ["Continue"], correctIndex = 0.`,
              `- TRUE_FALSE: statement to judge in prompt, options = ["True", "False"], correctIndex = 0 for True or 1 for False.`,
              `- TYPE_ANSWER: prompt asking learner to type a short word/phrase, acceptedAnswers (1-3 valid answers), options = [primaryAnswer, "—"], correctIndex = 0.`,
              `- CLOZE: prompt + beforeBlank + afterBlank (sentence split around blank), 4 options, correctIndex (0-3).`,
              `- ORDER_WORDS: short 4-6 word natural English sentence to arrange: tokens (ordered array of words), options = [joined sentence], correctIndex = 0.`,
              `Always include questionType, timeLimitSec (15-25), and a friendly teaching tip.`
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
                      questionType: { type: Type.STRING },
                      prompt: { type: Type.STRING },
                      options: { type: Type.ARRAY, items: { type: Type.STRING } },
                      correctIndex: { type: Type.INTEGER },
                      acceptedAnswers: { type: Type.ARRAY, items: { type: Type.STRING } },
                      beforeBlank: { type: Type.STRING },
                      afterBlank: { type: Type.STRING },
                      tokens: { type: Type.ARRAY, items: { type: Type.STRING } },
                      imageUrl: { type: Type.STRING },
                      imageCaption: { type: Type.STRING },
                      slideTitle: { type: Type.STRING },
                      slideBody: { type: Type.STRING },
                      slideBullets: { type: Type.ARRAY, items: { type: Type.STRING } },
                      timeLimitSec: { type: Type.INTEGER },
                      tip: { type: Type.STRING }
                    },
                    required: ['prompt', 'options', 'correctIndex']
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
            if (!q?.prompt && !q?.slideTitle) continue;
            const rawType = String(q.questionType || 'MULTIPLE_CHOICE').trim().toUpperCase();
            const qType = VALID_TYPES.includes(rawType) ? rawType : 'MULTIPLE_CHOICE';
            const cleanImg =
              typeof q.imageUrl === 'string' &&
              (q.imageUrl.startsWith('/assets/') || q.imageUrl.startsWith('https://'))
                ? clampString(q.imageUrl, 240)
                : '';
            const cleanCaption = q.imageCaption ? clampString(q.imageCaption, 140) : '';

            if (qType === 'SLIDE') {
              const slideTitle = clampString(q.slideTitle || q.prompt, 180);
              const slideBody = clampString(q.slideBody || q.tip || q.prompt, 320);
              const slideBullets = Array.isArray(q.slideBullets)
                ? q.slideBullets.map((b: unknown) => clampString(b, 140)).filter(Boolean).slice(0, 5)
                : [];
              allQuestions.push({
                questionType: 'SLIDE',
                prompt: slideTitle,
                slideTitle,
                slideBody,
                ...(slideBullets.length > 0 ? { slideBullets } : {}),
                ...(cleanImg ? { imageUrl: cleanImg } : { imageUrl: STUDIO_IMAGES[allQuestions.length % STUDIO_IMAGES.length] }),
                ...(cleanCaption ? { imageCaption: cleanCaption } : {}),
                options: ['Continue'],
                correctIndex: 0,
                timeLimitSec: Math.max(10, Math.min(60, Number(q.timeLimitSec || 20))),
                tip: clampString(q.tip || '', 220)
              });
            } else if (qType === 'TRUE_FALSE') {
              const opts = isArabic ? ['صح', 'خطأ'] : ['True', 'False'];
              const correctIndex = Number(q.correctIndex) === 1 ? 1 : 0;
              allQuestions.push({
                questionType: 'TRUE_FALSE',
                prompt: clampString(q.prompt, 240),
                options: opts,
                correctIndex,
                ...(cleanImg ? { imageUrl: cleanImg } : {}),
                ...(cleanCaption ? { imageCaption: cleanCaption } : {}),
                timeLimitSec: Math.max(10, Math.min(60, Number(q.timeLimitSec || 15))),
                tip: clampString(q.tip || '', 220)
              });
            } else if (qType === 'TYPE_ANSWER') {
              const accepted = (Array.isArray(q.acceptedAnswers) ? q.acceptedAnswers : [])
                .map((a: unknown) => clampString(a, 80))
                .filter(Boolean)
                .slice(0, 5);
              const primary = accepted[0] || clampString(q.options?.[0] || '', 80);
              if (!primary) continue;
              if (!accepted.length) accepted.push(primary);
              allQuestions.push({
                questionType: 'TYPE_ANSWER',
                prompt: clampString(q.prompt, 240),
                options: [primary, '—'],
                correctIndex: 0,
                acceptedAnswers: accepted,
                ...(cleanImg ? { imageUrl: cleanImg } : {}),
                ...(cleanCaption ? { imageCaption: cleanCaption } : {}),
                timeLimitSec: Math.max(12, Math.min(60, Number(q.timeLimitSec || 22))),
                tip: clampString(q.tip || '', 220)
              });
            } else if (qType === 'ORDER_WORDS') {
              const tokens = (Array.isArray(q.tokens) ? q.tokens : String(q.options?.[0] || '').split(/\s+/))
                .map((t: unknown) => clampString(t, 40))
                .filter(Boolean)
                .slice(0, 12);
              if (tokens.length < 2) continue;
              const sentence = tokens.join(' ');
              allQuestions.push({
                questionType: 'ORDER_WORDS',
                prompt: clampString(q.prompt, 240),
                options: [sentence, [...tokens].reverse().join(' ')],
                correctIndex: 0,
                tokens,
                ...(cleanImg ? { imageUrl: cleanImg } : {}),
                ...(cleanCaption ? { imageCaption: cleanCaption } : {}),
                timeLimitSec: Math.max(15, Math.min(60, Number(q.timeLimitSec || 25))),
                tip: clampString(q.tip || '', 220)
              });
            } else if (Array.isArray(q.options) && q.options.length >= 2) {
              const opts = q.options.slice(0, 4).map((o: unknown) => clampString(o, 140));
              while (opts.length < 4) opts.push(`Option ${opts.length + 1}`);
              const correctIndex = Math.max(0, Math.min(3, Number(q.correctIndex || 0)));
              const imgForChoice =
                qType === 'IMAGE_CHOICE'
                  ? cleanImg || STUDIO_IMAGES[allQuestions.length % STUDIO_IMAGES.length]
                  : cleanImg;
              allQuestions.push({
                questionType: qType,
                prompt: clampString(q.prompt, 240),
                options: opts,
                correctIndex,
                ...(imgForChoice ? { imageUrl: imgForChoice } : {}),
                ...(cleanCaption ? { imageCaption: cleanCaption } : {}),
                ...(qType === 'CLOZE'
                  ? {
                      beforeBlank: clampString(q.beforeBlank || q.prompt, 180),
                      afterBlank: clampString(q.afterBlank || '', 180)
                    }
                  : {}),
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
    const isArabicUi = String(body.language || '').toUpperCase() === 'AR';

    const ai = getAiClient();
    if (!ai) {
      res.status(503).json({ error: 'Server AI key not configured' });
      return;
    }

    try {
      const response = await ai.models.generateContent({
        model: MODEL_NAME,
        contents: `Generate a realistic two-speaker English roleplay script for CEFR ${cefrLevel} learners. Topic: "${topic}". Tone: ${tone}. Include 6 alternating dialogue lines (speakerRole A or B, text, keyHint), 1-2 helpful vocabulary highlights per line when useful, and 2 fun plot twists.${
          isArabicUi
            ? ' For each highlight meaning and keyHint, provide friendly Syrian Arabic explanations alongside concise English context so Arabic-speaking learners understand naturally.'
            : ''
        }`,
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
    const isArabicUi = String(body.language || '').toUpperCase() === 'AR';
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
        contents: `Evaluate a CEFR ${cefrLevel} English learner speaking practice.\nTarget sentence: "${targetLine}"\nLearner said: "${spokenText}"\nReturn accuracyPct (0-100), short encouraging feedback, and one pronunciation or fluency tip.${
          isArabicUi
            ? ' Write the feedback and tip in warm, natural Syrian Arabic dialect (اللهجة السورية) while keeping any cited English target words in English.'
            : ''
        }`,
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
