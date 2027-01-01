import type {
  TutorGamePack,
  TutorGameScore,
  TutorLesson,
  TutorQuiz,
  TutorQuizSubmission,
} from '../types/tutor';

export const AUTO_COMPLETE_QUIZ_PASS_PCT = 70;
const VOCAB_MASTERY_STORAGE_PREFIX = 'lingoclub_lesson_vocab_mastery_v1';

export interface StoredLessonVocabMastery {
  /** Normalized lowercase terms checked as mastered in Vocab Lab */
  masteredTerms: string[];
  updatedAtMs: number;
}

export type ChamberVocabMasteryMap = Record<string, StoredLessonVocabMastery>;

export function normalizeVocabTermKey(term: string): string {
  return String(term || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function getStorageKey(uid: string, chamberId: string): string {
  const safeUid = String(uid || 'anon').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64) || 'anon';
  const safeChamber = String(chamberId || 'default').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64) || 'default';
  return `${VOCAB_MASTERY_STORAGE_PREFIX}:${safeUid}:${safeChamber}`;
}

export function loadChamberVocabMastery(uid: string, chamberId: string): ChamberVocabMasteryMap {
  if (typeof window === 'undefined' || !window.localStorage) return {};
  try {
    const raw = window.localStorage.getItem(getStorageKey(uid, chamberId));
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: ChamberVocabMasteryMap = {};
    for (const [lessonId, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (!value || typeof value !== 'object' || Array.isArray(value)) continue;
      const obj = value as Record<string, unknown>;
      const terms = Array.isArray(obj.masteredTerms)
        ? Array.from(
            new Set(
              obj.masteredTerms
                .map((t) => normalizeVocabTermKey(String(t)))
                .filter(Boolean),
            ),
          ).slice(0, 80)
        : [];
      out[lessonId] = {
        masteredTerms: terms,
        updatedAtMs: Number.isFinite(Number(obj.updatedAtMs)) ? Number(obj.updatedAtMs) : Date.now(),
      };
    }
    return out;
  } catch {
    return {};
  }
}

export function saveLessonVocabMastery(
  uid: string,
  chamberId: string,
  lessonId: string,
  masteredTerms: string[],
): ChamberVocabMasteryMap {
  const current = loadChamberVocabMastery(uid, chamberId);
  const cleanTerms = Array.from(
    new Set(masteredTerms.map((t) => normalizeVocabTermKey(t)).filter(Boolean)),
  ).slice(0, 80);
  const next: ChamberVocabMasteryMap = {
    ...current,
    [lessonId]: {
      masteredTerms: cleanTerms,
      updatedAtMs: Date.now(),
    },
  };
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(getStorageKey(uid, chamberId), JSON.stringify(next));
    } catch {
      // ignore quota / private-browsing storage errors
    }
  }
  return next;
}

export interface LessonMasterySummary {
  lessonId: string;
  isCompleted: boolean;
  vocabTotal: number;
  vocabMastered: number;
  vocabPct: number;
  quizCount: number;
  quizzesAttempted: number;
  bestQuizPct: number | null;
  passedQuiz: boolean;
  gameCount: number;
  gamesPlayed: number;
  bestGamePct: number | null;
  overallPct: number;
  tier: 'NEW' | 'IN_PROGRESS' | 'MASTERED';
  shouldAutoComplete: boolean;
}

export function computeLessonMasterySummary(params: {
  lesson: TutorLesson;
  quizzes: TutorQuiz[];
  submissions: TutorQuizSubmission[];
  games: TutorGamePack[];
  gameScores: TutorGameScore[];
  vocabMasteryMap: ChamberVocabMasteryMap;
  completedLessonIds: string[];
  currentUid: string;
}): LessonMasterySummary {
  const {
    lesson,
    quizzes,
    submissions,
    games,
    gameScores,
    vocabMasteryMap,
    completedLessonIds,
    currentUid,
  } = params;

  const isCompleted = completedLessonIds.includes(lesson.id);

  // Vocab Lab mastery
  const vocabKeys = (lesson.vocab || []).map((v) => normalizeVocabTermKey(v.term)).filter(Boolean);
  const uniqueVocabKeys = Array.from(new Set(vocabKeys));
  const savedSet = new Set(vocabMasteryMap[lesson.id]?.masteredTerms || []);
  const vocabMastered = uniqueVocabKeys.filter((k) => savedSet.has(k)).length;
  const vocabTotal = uniqueVocabKeys.length;
  const vocabPct = vocabTotal > 0 ? Math.round((vocabMastered / vocabTotal) * 100) : 0;

  // Linked quizzes mastery (for current student)
  const linkedQuizzes = quizzes.filter((q) => q.linkedLessonId === lesson.id);
  const linkedQuizIds = new Set(linkedQuizzes.map((q) => q.id));
  const myQuizSubs = submissions.filter(
    (s) => s.studentUid === currentUid && linkedQuizIds.has(s.quizId),
  );
  const attemptedQuizIds = new Set(myQuizSubs.map((s) => s.quizId));
  const bestQuizPct =
    myQuizSubs.length > 0 ? Math.max(...myQuizSubs.map((s) => Math.round(s.accuracyPct))) : null;
  const passedQuiz = bestQuizPct !== null && bestQuizPct >= AUTO_COMPLETE_QUIZ_PASS_PCT;

  // Linked games mastery (for current student)
  const linkedGames = games.filter((g) => g.linkedLessonId === lesson.id);
  const linkedGameIds = new Set(linkedGames.map((g) => g.id));
  const myGameScores = gameScores.filter(
    (gs) => gs.studentUid === currentUid && linkedGameIds.has(gs.gameId),
  );
  const playedGameIds = new Set(myGameScores.map((gs) => gs.gameId));
  const bestGamePct =
    myGameScores.length > 0 ? Math.max(...myGameScores.map((gs) => Math.round(gs.accuracyPct))) : null;

  // Weighted overall mastery score across available components
  const weights: Array<{ score: number; weight: number }> = [];
  if (vocabTotal > 0) weights.push({ score: vocabPct, weight: 35 });
  if (linkedQuizzes.length > 0) {
    weights.push({ score: bestQuizPct ?? 0, weight: 45 });
  }
  if (linkedGames.length > 0) {
    weights.push({ score: bestGamePct ?? 0, weight: 20 });
  }

  let overallPct: number;
  if (weights.length === 0) {
    overallPct = isCompleted ? 100 : 0;
  } else {
    const totalWeight = weights.reduce((sum, w) => sum + w.weight, 0);
    const weightedSum = weights.reduce((sum, w) => sum + w.score * w.weight, 0);
    overallPct = Math.round(weightedSum / totalWeight);
    if (isCompleted) overallPct = Math.max(overallPct, 100);
  }

  const allVocabChecked = vocabTotal >= 2 && vocabMastered === vocabTotal;
  const shouldAutoComplete = !isCompleted && (passedQuiz || allVocabChecked);

  const tier: 'NEW' | 'IN_PROGRESS' | 'MASTERED' =
    isCompleted || overallPct >= 85
      ? 'MASTERED'
      : overallPct > 0 || vocabMastered > 0 || attemptedQuizIds.size > 0 || playedGameIds.size > 0
        ? 'IN_PROGRESS'
        : 'NEW';

  return {
    lessonId: lesson.id,
    isCompleted,
    vocabTotal,
    vocabMastered,
    vocabPct,
    quizCount: linkedQuizzes.length,
    quizzesAttempted: attemptedQuizIds.size,
    bestQuizPct,
    passedQuiz,
    gameCount: linkedGames.length,
    gamesPlayed: playedGameIds.size,
    bestGamePct,
    overallPct,
    tier,
    shouldAutoComplete,
  };
}

export function computeChamberMasteryOverview(
  summaries: LessonMasterySummary[],
): {
  totalLessons: number;
  masteredLessons: number;
  inProgressLessons: number;
  avgMasteryPct: number;
  totalVocabMastered: number;
  totalVocabCount: number;
} {
  if (summaries.length === 0) {
    return {
      totalLessons: 0,
      masteredLessons: 0,
      inProgressLessons: 0,
      avgMasteryPct: 0,
      totalVocabMastered: 0,
      totalVocabCount: 0,
    };
  }
  const masteredLessons = summaries.filter((s) => s.tier === 'MASTERED').length;
  const inProgressLessons = summaries.filter((s) => s.tier === 'IN_PROGRESS').length;
  const avgMasteryPct = Math.round(
    summaries.reduce((sum, s) => sum + s.overallPct, 0) / summaries.length,
  );
  const totalVocabMastered = summaries.reduce((sum, s) => sum + s.vocabMastered, 0);
  const totalVocabCount = summaries.reduce((sum, s) => sum + s.vocabTotal, 0);
  return {
    totalLessons: summaries.length,
    masteredLessons,
    inProgressLessons,
    avgMasteryPct,
    totalVocabMastered,
    totalVocabCount,
  };
}
