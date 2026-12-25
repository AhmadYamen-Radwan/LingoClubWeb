import type { QuizPack } from '../types';
import type { ArcadeModeStats } from './arcadeGamification';

export type SoloQuizGrade = 'S' | 'A' | 'B' | 'C';

export interface SoloQuizGradeInfo {
  grade: SoloQuizGrade;
  labelEn: string;
  labelAr: string;
  badgeClass: string;
}

export function pickSmartFiftyFiftyIndices(
  optionsLength: number,
  correctIndex: number,
  rng: () => number = Math.random
): number[] {
  const wrong: number[] = [];
  for (let i = 0; i < optionsLength; i++) {
    if (i !== correctIndex) wrong.push(i);
  }
  const copy = [...wrong];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy.slice(0, Math.min(2, Math.max(0, optionsLength - 2)));
}

export function computeSoloQuizGrade(
  accuracyPct: number,
  bestStreak: number
): SoloQuizGradeInfo {
  const acc = Math.max(0, Math.min(100, Math.round(accuracyPct)));
  if (acc >= 95 || (acc >= 90 && bestStreak >= 4)) {
    return {
      grade: 'S',
      labelEn: 'Mastery Run',
      labelAr: 'أداء أسطوري',
      badgeClass: 'card-soft-amber',
    };
  }
  if (acc >= 80) {
    return {
      grade: 'A',
      labelEn: 'Sharp Focus',
      labelAr: 'تركيز ممتاز',
      badgeClass: 'card-soft-mint',
    };
  }
  if (acc >= 60) {
    return {
      grade: 'B',
      labelEn: 'Solid Progress',
      labelAr: 'تقدّم رائع',
      badgeClass: 'card-soft-primary',
    };
  }
  return {
    grade: 'C',
    labelEn: 'Keep Practicing',
    labelAr: 'واصل التدريب',
    badgeClass: 'card-soft-secondary',
  };
}

export function buildMissedQuestionsQuizPack(
  sourceQuiz: QuizPack,
  missedIndices: readonly number[],
  isArabic: boolean
): QuizPack | null {
  const uniqueSorted = Array.from(
    new Set(
      missedIndices.filter(
        (idx) => Number.isInteger(idx) && idx >= 0 && idx < sourceQuiz.questions.length
      )
    )
  ).sort((a, b) => a - b);

  if (uniqueSorted.length === 0) return null;

  return {
    ...sourceQuiz,
    id: `${sourceQuiz.id}_retry_${Date.now()}`,
    title: isArabic
      ? `مراجعة أخطاء: ${sourceQuiz.title}`
      : `Retry Missed: ${sourceQuiz.title}`,
    questions: uniqueSorted.map((idx) => sourceQuiz.questions[idx]),
  };
}

export function computeNextArcadeModeSuggestion(
  modeIds: readonly string[],
  currentModeId: string | null,
  modeStats: Record<string, ArcadeModeStats | undefined>
): string | null {
  const candidates = modeIds.filter((id) => id !== currentModeId && id !== 'WHEEL');
  if (candidates.length === 0) return null;

  const ranked = [...candidates].sort((a, b) => {
    const statA = modeStats[a];
    const statB = modeStats[b];
    const playsA = statA?.plays || 0;
    const playsB = statB?.plays || 0;
    // Prefer unplayed modes first, then lowest stars, then fewest plays
    if ((playsA === 0) !== (playsB === 0)) {
      return playsA === 0 ? -1 : 1;
    }
    const starsA = statA?.stars || 0;
    const starsB = statB?.stars || 0;
    if (starsA !== starsB) return starsA - starsB;
    return playsA - playsB;
  });

  return ranked[0] || null;
}
