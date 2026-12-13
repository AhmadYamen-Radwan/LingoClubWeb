import type { QuizQuestion } from '../types.ts';

export interface GeminiErrorMapping {
  httpStatus: number;
  code: string;
  message: string;
}

function clampStr(val: unknown, maxLen: number): string {
  return String(val ?? '').trim().slice(0, maxLen);
}

/**
 * Safely parses JSON returned by Gemini even if wrapped in markdown fences
 * or preceded/followed by brief explanatory prose.
 */
export function extractJsonPayload<T extends Record<string, unknown>>(rawText?: string | null): T {
  const raw = String(rawText || '').trim();
  if (!raw) return {} as T;

  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') return parsed as T;
  } catch {
    // Fall through to fence/substring extraction
  }

  const fencedMatch = raw.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  if (fencedMatch?.[1]) {
    try {
      const parsed = JSON.parse(fencedMatch[1].trim());
      if (parsed && typeof parsed === 'object') return parsed as T;
    } catch {
      // Fall through to brace extraction
    }
  }

  const firstBrace = raw.indexOf('{');
  const lastBrace = raw.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    try {
      const parsed = JSON.parse(raw.slice(firstBrace, lastBrace + 1));
      if (parsed && typeof parsed === 'object') return parsed as T;
    } catch {
      // Fall through
    }
  }

  throw new Error('Gemini returned malformed JSON response.');
}

export function normalizeQuestionPromptKey(prompt: string): string {
  return String(prompt || '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeGeneratedQuizQuestion(
  q: any,
  opts: {
    questionMode: 'MCQ' | 'TRUE_FALSE' | 'TYPE_ANSWER' | 'SLIDES_AND_QUIZ' | 'MIXED';
    isArabicPrimary: boolean;
  }
): QuizQuestion | null {
  if (!q || typeof q !== 'object' || !q.prompt) return null;
  const promptText = clampStr(q.prompt, 240);
  if (!promptText) return null;

  const rawType = String(q.type || 'MULTIPLE_CHOICE').trim().toUpperCase();
  const enforcedType =
    opts.questionMode === 'MCQ'
      ? 'MULTIPLE_CHOICE'
      : opts.questionMode === 'TRUE_FALSE'
      ? 'TRUE_FALSE'
      : opts.questionMode === 'TYPE_ANSWER'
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
      ? q.bullets.map((line: unknown) => clampStr(line, 160)).filter(Boolean).slice(0, 4)
      : [];
    const rawAccent = String(q.slideAccent || 'INDIGO').toUpperCase();
    const slideAccent =
      rawAccent === 'MINT' || rawAccent === 'AMBER' || rawAccent === 'CORAL'
        ? rawAccent
        : 'INDIGO';
    return {
      prompt: promptText,
      type: 'SLIDE',
      options: [],
      correctIndex: 0,
      timeLimitSec: 0,
      tip: clampStr(q.tip || '', 220),
      slideSubtitle: clampStr(q.slideSubtitle || '', 160),
      bullets,
      slideEmoji: clampStr(q.slideEmoji || '📖', 8) || '📖',
      slideAccent,
      slideLayout: 'KEY_TAKEAWAY',
      slideArabicNote: clampStr(q.slideArabicNote || '', 200),
    };
  }

  const explicitAnswer = clampStr(q.correctAnswer || '', 140);

  if (qType === 'TYPE_ANSWER') {
    const accepted = Array.isArray(q.acceptedAnswers)
      ? q.acceptedAnswers.map((a: unknown) => clampStr(a, 80)).filter(Boolean)
      : [];
    const firstOpt = Array.isArray(q.options) ? clampStr(q.options[0], 80) : '';
    const primary = explicitAnswer || firstOpt || accepted[0] || '';
    if (!primary) return null;
    if (!accepted.some((a: string) => a.toLowerCase() === primary.toLowerCase())) {
      accepted.unshift(primary);
    }
    return {
      prompt: promptText,
      type: 'TYPE_ANSWER',
      options: [primary],
      acceptedAnswers: accepted.slice(0, 6),
      correctIndex: 0,
      timeLimitSec: Math.max(12, Math.min(60, Number(q.timeLimitSec || 25))),
      tip: clampStr(q.tip || '', 220),
    };
  }

  if (qType === 'TRUE_FALSE') {
    const options =
      Array.isArray(q.options) && q.options.length >= 2
        ? [clampStr(q.options[0], 60), clampStr(q.options[1], 60)]
        : opts.isArabicPrimary
        ? ['صحيح', 'خطأ']
        : ['True', 'False'];
    let correctIndex = Number(q.correctIndex) === 1 ? 1 : 0;
    if (explicitAnswer) {
      const lowerAns = explicitAnswer.toLowerCase();
      if (lowerAns === options[1].toLowerCase() || /^(false|خطأ|no)$/i.test(lowerAns)) {
        correctIndex = 1;
      } else if (lowerAns === options[0].toLowerCase() || /^(true|صحيح|yes)$/i.test(lowerAns)) {
        correctIndex = 0;
      }
    }
    return {
      prompt: promptText,
      type: 'TRUE_FALSE',
      options,
      correctIndex,
      timeLimitSec: Math.max(10, Math.min(60, Number(q.timeLimitSec || 18))),
      tip: clampStr(q.tip || '', 220),
    };
  }

  if (Array.isArray(q.options) && q.options.length >= 2) {
    const cleanOpts = q.options
      .map((o: unknown) => clampStr(o, 140))
      .filter(Boolean)
      .slice(0, 4);
    if (cleanOpts.length < 2) return null;
    if (qType === 'MULTIPLE_CHOICE') {
      while (cleanOpts.length < 4) {
        cleanOpts.push(`Option ${cleanOpts.length + 1}`);
      }
    }
    const maxIdx = Math.max(0, cleanOpts.length - 1);
    const rawIdx = Number(q.correctIndex ?? 0);
    let correctIndex = Number.isFinite(rawIdx) ? Math.max(0, Math.min(maxIdx, Math.round(rawIdx))) : 0;
    if (explicitAnswer && qType === 'MULTIPLE_CHOICE') {
      const lowerAns = explicitAnswer.toLowerCase();
      const matchedIdx = cleanOpts.findIndex((opt: string) => opt.toLowerCase() === lowerAns);
      if (matchedIdx !== -1) {
        correctIndex = matchedIdx;
      }
    }
    return {
      prompt: promptText,
      type: qType,
      options: cleanOpts,
      correctIndex,
      timeLimitSec: Math.max(10, Math.min(60, Number(q.timeLimitSec || 20))),
      tip: clampStr(q.tip || '', 220),
    };
  }

  return null;
}

export function mergeUniqueGeneratedQuestions(
  existing: QuizQuestion[],
  incoming: QuizQuestion[],
  maxCount: number
): { merged: QuizQuestion[]; addedCount: number } {
  const merged = [...existing];
  const seen = new Set(existing.map((q) => normalizeQuestionPromptKey(q.prompt)).filter(Boolean));
  let addedCount = 0;

  for (const item of incoming) {
    if (merged.length >= maxCount) break;
    const key = normalizeQuestionPromptKey(item.prompt);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    merged.push(item);
    addedCount += 1;
  }

  return { merged, addedCount };
}

export function isTransientGeminiError(err: unknown): boolean {
  const status = Number((err as any)?.status || (err as any)?.statusCode || 0);
  const msg = String((err as any)?.message || err || '');
  return (
    status === 429 ||
    status === 503 ||
    status === 502 ||
    status === 504 ||
    /RESOURCE_EXHAUSTED|UNAVAILABLE|DEADLINE_EXCEEDED|ETIMEDOUT|ECONNRESET|fetch failed/i.test(msg)
  );
}

export function mapGeminiErrorResponse(err: unknown): GeminiErrorMapping {
  const rawStatus = Number((err as any)?.status || (err as any)?.statusCode || 500);
  const msg = String((err as any)?.message || err || 'AI generation failed');

  if (
    rawStatus === 400 ||
    rawStatus === 401 ||
    rawStatus === 403 ||
    /API_KEY_INVALID|PERMISSION_DENIED|API key not valid|unauthorized/i.test(msg)
  ) {
    return {
      httpStatus: rawStatus === 400 ? 400 : 403,
      code: 'AI_KEY_INVALID',
      message:
        'Gemini could not validate the server API key. Open Settings > Secrets to verify or select an active GEMINI_API_KEY.',
    };
  }

  if (rawStatus === 429 || /RESOURCE_EXHAUSTED|quota|rate limit/i.test(msg)) {
    return {
      httpStatus: 429,
      code: 'RATE_LIMITED',
      message:
        'Gemini quota or rate limit reached right now. Wait a few seconds and retry, or check your billing quota in Settings > Secrets.',
    };
  }

  if (rawStatus === 404 || /NOT_FOUND|model .* is not found/i.test(msg)) {
    return {
      httpStatus: 502,
      code: 'MODEL_UNAVAILABLE',
      message: 'The configured Gemini model was unavailable right now. Please retry shortly.',
    };
  }

  return {
    httpStatus: rawStatus >= 400 && rawStatus < 600 ? rawStatus : 500,
    code: 'AI_REQUEST_FAILED',
    message: msg,
  };
}
