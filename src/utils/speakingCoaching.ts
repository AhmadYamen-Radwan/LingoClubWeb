import type { SpeakingChallenge, TargetWordValidation } from './speakingCompetition';

export const SPEAKING_COACH_STORAGE_KEY = 'lingoclub_speaking_coach_v1';

export interface SpeakingMissionDef {
  id: string;
  icon: string;
  titleEn: string;
  titleAr: string;
  descEn: string;
  descAr: string;
  target: number;
  rewardXp: number;
  metric: 'SPEAKING_TURNS' | 'ROLEPLAY_CHECKS' | 'HIGH_SCORE_75';
}

export const DAILY_SPEAKING_MISSIONS: readonly SpeakingMissionDef[] = [
  {
    id: 'sm_turn_1',
    icon: '🎙️',
    titleEn: 'Stage Speaker',
    titleAr: 'متحدث المنصّة',
    descEn: 'Complete 1 Speaking Clash turn today',
    descAr: 'أكمل دوراً واحداً في منافسة المحادثة اليوم',
    target: 1,
    rewardXp: 35,
    metric: 'SPEAKING_TURNS',
  },
  {
    id: 'sm_roleplay_1',
    icon: '🎭',
    titleEn: 'Scene Actor',
    titleAr: 'بطل المشهد',
    descEn: 'Practice & score 2 lines in Roleplay Stage',
    descAr: 'تدرّب وقيّم جملتين في مسرح الأدوار اليوم',
    target: 2,
    rewardXp: 40,
    metric: 'ROLEPLAY_CHECKS',
  },
  {
    id: 'sm_sharp_75',
    icon: '🌟',
    titleEn: 'Clear Delivery',
    titleAr: 'نطق واضح ومتقن',
    descEn: 'Score 75%+ in any Speaking or Roleplay check',
    descAr: 'حقق 75% أو أكثر في أي تقييم محادثة أو دور',
    target: 1,
    rewardXp: 50,
    metric: 'HIGH_SCORE_75',
  },
];

export interface SpeakingDailyMissionState {
  dateKey: string;
  progress: Record<string, number>;
  claimedIds: string[];
}

export interface SpeakingCoachState {
  streakDays: number;
  bestStreakDays: number;
  lastPracticeDateKey: string;
  totalDuelTurns: number;
  totalDuelsFinished: number;
  totalRoleplayChecks: number;
  bestDuelScore: number;
  bestRoleplayScore: number;
  roleplayBestScores: Record<string, number>;
  dailyMissions: SpeakingDailyMissionState;
}

export function todayCoachDateKey(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function yesterdayDateKey(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  dt.setDate(dt.getDate() - 1);
  return todayCoachDateKey(dt);
}

export function createDefaultSpeakingCoachState(
  dateKey: string = todayCoachDateKey()
): SpeakingCoachState {
  return {
    streakDays: 0,
    bestStreakDays: 0,
    lastPracticeDateKey: '',
    totalDuelTurns: 0,
    totalDuelsFinished: 0,
    totalRoleplayChecks: 0,
    bestDuelScore: 0,
    bestRoleplayScore: 0,
    roleplayBestScores: {},
    dailyMissions: {
      dateKey,
      progress: {},
      claimedIds: [],
    },
  };
}

export function normalizeSpeakingCoachState(
  raw: unknown,
  dateKey: string = todayCoachDateKey()
): SpeakingCoachState {
  const base = createDefaultSpeakingCoachState(dateKey);
  if (!raw || typeof raw !== 'object') return base;
  const obj = raw as Partial<SpeakingCoachState>;
  const sameDay = obj.dailyMissions?.dateKey === dateKey;
  return {
    streakDays: Math.max(0, Math.floor(Number(obj.streakDays ?? 0))),
    bestStreakDays: Math.max(0, Math.floor(Number(obj.bestStreakDays ?? 0))),
    lastPracticeDateKey:
      typeof obj.lastPracticeDateKey === 'string' ? obj.lastPracticeDateKey : '',
    totalDuelTurns: Math.max(0, Math.floor(Number(obj.totalDuelTurns ?? 0))),
    totalDuelsFinished: Math.max(0, Math.floor(Number(obj.totalDuelsFinished ?? 0))),
    totalRoleplayChecks: Math.max(0, Math.floor(Number(obj.totalRoleplayChecks ?? 0))),
    bestDuelScore: Math.max(0, Math.floor(Number(obj.bestDuelScore ?? 0))),
    bestRoleplayScore: Math.max(0, Math.floor(Number(obj.bestRoleplayScore ?? 0))),
    roleplayBestScores:
      obj.roleplayBestScores && typeof obj.roleplayBestScores === 'object'
        ? obj.roleplayBestScores
        : {},
    dailyMissions:
      sameDay && obj.dailyMissions
        ? {
            dateKey,
            progress: obj.dailyMissions.progress || {},
            claimedIds: Array.isArray(obj.dailyMissions.claimedIds)
              ? obj.dailyMissions.claimedIds.map(String)
              : [],
          }
        : { dateKey, progress: {}, claimedIds: [] },
  };
}

export function loadSpeakingCoachState(
  dateKey: string = todayCoachDateKey()
): SpeakingCoachState {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return createDefaultSpeakingCoachState(dateKey);
    }
    const raw = window.localStorage.getItem(SPEAKING_COACH_STORAGE_KEY);
    if (!raw) return createDefaultSpeakingCoachState(dateKey);
    return normalizeSpeakingCoachState(JSON.parse(raw), dateKey);
  } catch {
    return createDefaultSpeakingCoachState(dateKey);
  }
}

export function saveSpeakingCoachState(state: SpeakingCoachState): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(SPEAKING_COACH_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota or private browsing errors
  }
}

function advanceStreak(prev: SpeakingCoachState, dateKey: string): {
  streakDays: number;
  bestStreakDays: number;
} {
  let nextStreak = prev.streakDays;
  if (prev.lastPracticeDateKey !== dateKey) {
    nextStreak =
      prev.lastPracticeDateKey === yesterdayDateKey(dateKey)
        ? prev.streakDays + 1
        : 1;
  }
  return {
    streakDays: Math.max(1, nextStreak),
    bestStreakDays: Math.max(prev.bestStreakDays, nextStreak),
  };
}

export function getRoleplayStars(bestScore: number): number {
  if (bestScore >= 88) return 3;
  if (bestScore >= 68) return 2;
  if (bestScore >= 40) return 1;
  return 0;
}

export function recordSpeakingTurnComplete(
  prev: SpeakingCoachState,
  input: { score: number; dateKey?: string }
): SpeakingCoachState {
  const dateKey = input.dateKey || todayCoachDateKey();
  const safe = normalizeSpeakingCoachState(prev, dateKey);
  const safeScore = Math.min(100, Math.max(0, Math.round(input.score)));
  const streak = advanceStreak(safe, dateKey);
  const prevProg = safe.dailyMissions.progress || {};
  return {
    ...safe,
    ...streak,
    lastPracticeDateKey: dateKey,
    totalDuelTurns: safe.totalDuelTurns + 1,
    bestDuelScore: Math.max(safe.bestDuelScore, safeScore),
    dailyMissions: {
      ...safe.dailyMissions,
      progress: {
        ...prevProg,
        SPEAKING_TURNS: (prevProg.SPEAKING_TURNS || 0) + 1,
        HIGH_SCORE_75: Math.max(prevProg.HIGH_SCORE_75 || 0, safeScore >= 75 ? 1 : 0),
      },
    },
  };
}

export function recordSpeakingDuelComplete(
  prev: SpeakingCoachState,
  input: { bestScore: number; dateKey?: string }
): SpeakingCoachState {
  const dateKey = input.dateKey || todayCoachDateKey();
  const safe = normalizeSpeakingCoachState(prev, dateKey);
  const streak = advanceStreak(safe, dateKey);
  return {
    ...safe,
    ...streak,
    lastPracticeDateKey: dateKey,
    totalDuelsFinished: safe.totalDuelsFinished + 1,
    bestDuelScore: Math.max(safe.bestDuelScore, Math.max(0, Math.round(input.bestScore))),
  };
}

export function recordRoleplayAttempt(
  prev: SpeakingCoachState,
  input: { scenarioId: string; score: number; dateKey?: string }
): SpeakingCoachState {
  const dateKey = input.dateKey || todayCoachDateKey();
  const safe = normalizeSpeakingCoachState(prev, dateKey);
  const safeScore = Math.min(100, Math.max(0, Math.round(input.score)));
  const streak = advanceStreak(safe, dateKey);
  const prevBest = safe.roleplayBestScores[input.scenarioId] || 0;
  const prevProg = safe.dailyMissions.progress || {};
  return {
    ...safe,
    ...streak,
    lastPracticeDateKey: dateKey,
    totalRoleplayChecks: safe.totalRoleplayChecks + 1,
    bestRoleplayScore: Math.max(safe.bestRoleplayScore, safeScore),
    roleplayBestScores: {
      ...safe.roleplayBestScores,
      [input.scenarioId]: Math.max(prevBest, safeScore),
    },
    dailyMissions: {
      ...safe.dailyMissions,
      progress: {
        ...prevProg,
        ROLEPLAY_CHECKS: (prevProg.ROLEPLAY_CHECKS || 0) + 1,
        HIGH_SCORE_75: Math.max(prevProg.HIGH_SCORE_75 || 0, safeScore >= 75 ? 1 : 0),
      },
    },
  };
}

export function claimSpeakingMission(
  prev: SpeakingCoachState,
  missionId: string,
  dateKey: string = todayCoachDateKey()
): { nextState: SpeakingCoachState; claimed: boolean; rewardXp: number } {
  const safe = normalizeSpeakingCoachState(prev, dateKey);
  const mission = DAILY_SPEAKING_MISSIONS.find((m) => m.id === missionId);
  if (!mission) return { nextState: safe, claimed: false, rewardXp: 0 };
  if (safe.dailyMissions.claimedIds.includes(missionId)) {
    return { nextState: safe, claimed: false, rewardXp: 0 };
  }
  const cur = safe.dailyMissions.progress[mission.metric] || 0;
  if (cur < mission.target) {
    return { nextState: safe, claimed: false, rewardXp: 0 };
  }
  return {
    nextState: {
      ...safe,
      dailyMissions: {
        ...safe.dailyMissions,
        claimedIds: [...safe.dailyMissions.claimedIds, missionId],
      },
    },
    claimed: true,
    rewardXp: mission.rewardXp,
  };
}

export function getClaimableSpeakingMissionsCount(
  state: SpeakingCoachState
): number {
  return DAILY_SPEAKING_MISSIONS.filter((m) => {
    const cur = state.dailyMissions.progress[m.metric] || 0;
    return cur >= m.target && !state.dailyMissions.claimedIds.includes(m.id);
  }).length;
}

export interface WordDiffToken {
  word: string;
  cleanWord: string;
  status: 'MATCHED' | 'CLOSE' | 'MISSING';
}

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  const dp = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = 0; i <= a.length; i++) dp[i][0] = i;
  for (let j = 0; j <= b.length; j++) dp[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
    }
  }
  return dp[a.length][b.length];
}

function normalizeToken(raw: string): string {
  return raw.toLowerCase().replace(/[^a-z0-9']/g, '');
}

export function computeWordDiff(expected: string, spoken: string): WordDiffToken[] {
  const expectedWords = expected
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  const spokenSet = spoken
    .trim()
    .split(/\s+/)
    .map(normalizeToken)
    .filter(Boolean);

  return expectedWords.map((word) => {
    const clean = normalizeToken(word);
    if (!clean) return { word, cleanWord: clean, status: 'MATCHED' };
    if (spokenSet.includes(clean)) {
      return { word, cleanWord: clean, status: 'MATCHED' };
    }
    const maxDist = clean.length >= 7 ? 2 : 1;
    const hasClose = spokenSet.some(
      (sw) => sw.length >= 2 && levenshtein(clean, sw) <= maxDist
    );
    return {
      word,
      cleanWord: clean,
      status: hasClose ? 'CLOSE' : 'MISSING',
    };
  });
}

export interface SentenceStarterHint {
  labelEn: string;
  labelAr: string;
  insertText: string;
}

export function buildSentenceStarters(
  challenge: Pick<SpeakingChallenge, 'category' | 'targetWords'>
): SentenceStarterHint[] {
  const w0 = challenge.targetWords[0] || 'this';
  const w1 = challenge.targetWords[1] || 'plan';

  const baseByCat: Record<string, SentenceStarterHint[]> = {
    DEBATE: [
      {
        labelEn: 'Opening stance',
        labelAr: 'افتتاح الرأي',
        insertText: `In my opinion, the smartest approach to ${w0} is `,
      },
      {
        labelEn: 'Counterpoint',
        labelAr: 'الرد على الرأي الآخر',
        insertText: `I understand that view, however ${w1} matters more because `,
      },
    ],
    STORYTELLING: [
      {
        labelEn: 'Scene setter',
        labelAr: 'بداية القصة',
        insertText: `Right when things felt calm, ${w0} changed everything because `,
      },
      {
        labelEn: 'Turning point',
        labelAr: 'نقطة التحول',
        insertText: `To solve the surprise with ${w1}, we quickly decided to `,
      },
    ],
    INTERVIEW: [
      {
        labelEn: 'Strength frame',
        labelAr: 'إبراز نقطة قوة',
        insertText: `One experience that taught me ${w0} happened when `,
      },
      {
        labelEn: 'Impact close',
        labelAr: 'نتيجة مقنعة',
        insertText: `As a result of focusing on ${w1}, our team managed to `,
      },
    ],
    ROLEPLAY: [
      {
        labelEn: 'Polite opening',
        labelAr: 'بداية لبقة',
        insertText: `Excuse me, I need your help regarding ${w0} so we can `,
      },
      {
        labelEn: 'Solution pitch',
        labelAr: 'اقتراح الحل',
        insertText: `Would it work if we arrange ${w1} right away? `,
      },
    ],
  };

  const specific = baseByCat[challenge.category] || [
    {
      labelEn: 'Clear opening',
      labelAr: 'بداية واضحة',
      insertText: `The main idea I want to share about ${w0} is `,
    },
    {
      labelEn: 'Example link',
      labelAr: 'إعطاء مثال',
      insertText: `For instance, when dealing with ${w1}, I usually `,
    },
  ];

  return [
    ...specific,
    {
      labelEn: 'Strong wrap-up',
      labelAr: 'خاتمة قوية',
      insertText: `Overall, that is why I would strongly recommend `,
    },
  ];
}

function hashKey(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

export function getDailySpeakingChallenge(
  challenges: readonly SpeakingChallenge[],
  dateKey: string = todayCoachDateKey()
): SpeakingChallenge | null {
  if (challenges.length === 0) return null;
  const idx = hashKey(`daily_speaking:${dateKey}`) % challenges.length;
  return challenges[idx] || challenges[0];
}

export const HOST_EXTEND_TURN_STEP_SEC = 15;
export const HOST_MAX_TURN_SEC = 180;

/** Safely extend (or slightly shorten) a live speaking turn timer within host-friendly bounds. */
export function extendTurnSeconds(
  currentSec: number,
  deltaSec: number = HOST_EXTEND_TURN_STEP_SEC,
  maxSec: number = HOST_MAX_TURN_SEC
): number {
  const safeCurrent = Math.max(0, Math.round(Number(currentSec) || 0));
  const safeDelta = Math.round(Number(deltaSec) || 0);
  return Math.max(0, Math.min(maxSec, safeCurrent + safeDelta));
}

export interface SpokenHighlightToken {
  text: string;
  clean: string;
  status: 'MATCHED' | 'CLOSE' | 'NEUTRAL';
  expectedWord?: string;
  similarityPct?: number;
}

/**
 * Highlight every word inside a spoken transcript against validated target words
 * so speakers and hosts see exact matched hits and near-misses inline.
 */
export function buildSpeakingWordHighlights(
  transcript: string,
  wordValidations: readonly TargetWordValidation[]
): SpokenHighlightToken[] {
  const rawTokens = String(transcript || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (rawTokens.length === 0) return [];

  const matchedByClean = new Map<string, TargetWordValidation>();
  const closeByClean = new Map<string, TargetWordValidation>();

  for (const wv of wordValidations) {
    const cleanTarget = normalizeToken(wv.word);
    const cleanMatched = wv.matchedToken ? normalizeToken(wv.matchedToken) : '';
    const cleanHeard = wv.heardAs ? normalizeToken(wv.heardAs) : '';
    if (wv.status === 'MATCHED') {
      if (cleanTarget) matchedByClean.set(cleanTarget, wv);
      if (cleanMatched) matchedByClean.set(cleanMatched, wv);
    } else if (wv.status === 'CLOSE') {
      if (cleanHeard) closeByClean.set(cleanHeard, wv);
      if (cleanMatched) closeByClean.set(cleanMatched, wv);
      if (cleanTarget) closeByClean.set(cleanTarget, wv);
    }
  }

  return rawTokens.map((text) => {
    const clean = normalizeToken(text);
    const matched = clean ? matchedByClean.get(clean) : undefined;
    if (matched) {
      return {
        text,
        clean,
        status: 'MATCHED',
        expectedWord: matched.word,
        similarityPct: matched.similarityPct,
      };
    }
    const close = clean ? closeByClean.get(clean) : undefined;
    if (close) {
      return {
        text,
        clean,
        status: 'CLOSE',
        expectedWord: close.word,
        similarityPct: close.similarityPct,
      };
    }
    return { text, clean, status: 'NEUTRAL' };
  });
}

export interface SpeakingStreakTip {
  tone: 'HOT' | 'GOOD' | 'COACH';
  titleEn: string;
  titleAr: string;
  bodyEn: string;
  bodyAr: string;
  retryWords: string[];
}

/**
 * Generate a concrete, data-driven bilingual coaching tip combining pronunciation
 * streak, pace (WPM), accuracy, and the exact close/missed words to retry next.
 */
export function buildSpeakingStreakTip(input: {
  pronunciationStreak: number;
  dailyStreakDays: number;
  pronunciationAccuracyPct: number;
  wpm: number;
  wordCount: number;
  wordValidations: readonly TargetWordValidation[];
}): SpeakingStreakTip {
  const closeWords = input.wordValidations
    .filter((w) => w.status === 'CLOSE')
    .map((w) => w.word);
  const missingWords = input.wordValidations
    .filter((w) => w.status === 'PENDING')
    .map((w) => w.word);
  const retryWords = Array.from(new Set([...closeWords, ...missingWords])).slice(0, 3);
  const acc = Math.max(0, Math.min(100, Math.round(input.pronunciationAccuracyPct || 0)));
  const streak = Math.max(0, Math.round(input.pronunciationStreak || 0));
  const days = Math.max(0, Math.round(input.dailyStreakDays || 0));

  if (input.wordCount === 0) {
    return {
      tone: 'COACH',
      titleEn: days > 0 ? `Keep your ${days}-day streak alive` : 'Start your speaking streak',
      titleAr: days > 0 ? `حافظ على سلسلتك (${days} يوم)` : 'ابدأ سلسلة المحادثة اليوم',
      bodyEn:
        retryWords.length > 0
          ? `Tap Listen on "${retryWords[0]}" first, then speak in one steady sentence.`
          : 'Tap Start Microphone and speak one clear sentence at a calm pace.',
      bodyAr:
        retryWords.length > 0
          ? `استمع لنطق "${retryWords[0]}" أولاً، ثم تحدث بجملة واحدة واضحة.`
          : 'اضغط تشغيل الميكروفون وتحدث بجملة واضحة وبوتيرة هادئة.',
      retryWords,
    };
  }

  if (closeWords.length > 0) {
    return {
      tone: 'COACH',
      titleEn: `Almost there — sharpen "${closeWords[0]}"`,
      titleAr: `قريب جداً — أتقن نطق "${closeWords[0]}"`,
      bodyEn:
        streak >= 2
          ? `Your ${streak}-word streak is active! Replay "${closeWords[0]}" slowly (0.72×) and repeat it once clearly.`
          : `Replay "${closeWords[0]}" at 0.72× and exaggerate the stressed syllable to lock it in.`,
      bodyAr:
        streak >= 2
          ? `سلسلتك (${streak} كلمات) نشطة! أعد الاستماع لـ "${closeWords[0]}" ببطء (0.72×) وكرّرها بوضوح.`
          : `استمع إلى "${closeWords[0]}" بسرعة 0.72× وركّز على المقطع المشدّد لتثبيت النطق.`,
      retryWords,
    };
  }

  if (input.wpm > 170) {
    return {
      tone: 'COACH',
      titleEn: 'Ease your pace for sharper clarity',
      titleAr: 'خفّف سرعتك لنطق أوضح',
      bodyEn: `You are speaking at ${input.wpm} WPM. Slow slightly near 120–145 WPM so every ending sound registers cleanly.`,
      bodyAr: `تتحدث بسرعة ${input.wpm} كلمة/دقيقة. هدّئ السرعة نحو 120–145 كلمة/دقيقة لتلتقط النهايات بوضوح.`,
      retryWords,
    };
  }

  if (acc >= 85 && missingWords.length === 0) {
    return {
      tone: 'HOT',
      titleEn:
        streak >= 3 ? `On fire! ${streak}-word streak locked in` : 'Clean, high-accuracy delivery!',
      titleAr:
        streak >= 3 ? `ممتاز! سلسلتك وصلت إلى ${streak} كلمات` : 'نطق نقي ودقة عالية جداً!',
      bodyEn:
        input.wpm >= 95
          ? `Strong pace (${input.wpm} WPM) and ${acc}% clarity — submit now or add a quick twist sentence for bonus points.`
          : `${acc}% pronunciation accuracy! Try adding one more example sentence to push your score higher.`,
      bodyAr:
        input.wpm >= 95
          ? `إيقاع رائع (${input.wpm} كلمة/دقيقة) ودقة ${acc}% — أرسل الدور أو أضف جملة إضافية لنقاط أعلى.`
          : `دقة نطق ${acc}%! أضف جملة مثال واحدة لرفع نتيجتك أكثر.`,
      retryWords: [],
    };
  }

  return {
    tone: 'GOOD',
    titleEn:
      missingWords.length > 0
        ? `Hit "${missingWords[0]}" to boost your streak`
        : 'Steady progress — keep flowing',
    titleAr:
      missingWords.length > 0
        ? `استخدم "${missingWords[0]}" لرفع سلسلتك`
        : 'تقدّم ثابت — واصل الانطلاق',
    bodyEn:
      missingWords.length > 0
        ? `You're at ${acc}% clarity. Weave "${missingWords.slice(0, 2).join('" & "')}" into your next sentence for extra streak points.`
        : `Solid ${acc}% clarity (${input.wpm} WPM). Keep sentences crisp and stress key vocabulary.`,
    bodyAr:
      missingWords.length > 0
        ? `دقتك الآن ${acc}%. أدرج "${missingWords.slice(0, 2).join(' و ')}" في جملتك القادمة لزيادة السلسلة.`
        : `دقة جيدة ${acc}% (${input.wpm} كلمة/دقيقة). اجعل جملك واضحة وأبرز الكلمات المفتاحية.`,
    retryWords,
  };
}

