export interface AudiobookQuizScore {
  score: number;
  total: number;
}

export interface AudiobookBookProgress {
  bookId: string;
  bookmarkedParagraphIds: string[];
  lastChapterIdx: number;
  lastParagraphIdx: number;
  bestQuizScores: Record<string, AudiobookQuizScore>;
}

const STORAGE_KEY = 'lingoclub_audiobook_progress_v1';

export function makeParagraphBookmarkKey(chapterKey: string, paragraphIndex: number): string {
  return `${chapterKey}::p${paragraphIndex}`;
}

export function parseParagraphBookmarkKey(key: string): { chapterKey: string; paragraphIndex: number } | null {
  const sep = key.lastIndexOf('::p');
  if (sep <= 0) return null;
  const chapterKey = key.slice(0, sep);
  const idx = Number(key.slice(sep + 3));
  if (!Number.isFinite(idx) || idx < 0) return null;
  return { chapterKey, paragraphIndex: Math.floor(idx) };
}

export function createEmptyBookProgress(bookId: string): AudiobookBookProgress {
  return {
    bookId,
    bookmarkedParagraphIds: [],
    lastChapterIdx: 0,
    lastParagraphIdx: 0,
    bestQuizScores: {},
  };
}

export function toggleParagraphBookmark(
  prev: AudiobookBookProgress,
  bookmarkKey: string,
  maxBookmarks = 50
): AudiobookBookProgress {
  const exists = prev.bookmarkedParagraphIds.includes(bookmarkKey);
  const nextIds = exists
    ? prev.bookmarkedParagraphIds.filter((id) => id !== bookmarkKey)
    : [bookmarkKey, ...prev.bookmarkedParagraphIds].slice(0, maxBookmarks);
  return { ...prev, bookmarkedParagraphIds: nextIds };
}

export function recordChapterQuizScore(
  prev: AudiobookBookProgress,
  chapterKey: string,
  score: number,
  total: number
): AudiobookBookProgress {
  const safeTotal = Math.max(1, Math.round(total));
  const safeScore = Math.max(0, Math.min(safeTotal, Math.round(score)));
  const current = prev.bestQuizScores[chapterKey];
  const prevRatio = current ? current.score / Math.max(1, current.total) : -1;
  const nextRatio = safeScore / safeTotal;
  if (current && nextRatio < prevRatio) {
    return prev;
  }
  return {
    ...prev,
    bestQuizScores: {
      ...prev.bestQuizScores,
      [chapterKey]: { score: safeScore, total: safeTotal },
    },
  };
}

export function mergeBookProgress(
  local: AudiobookBookProgress,
  cloud: AudiobookBookProgress
): AudiobookBookProgress {
  const mergedBookmarks = Array.from(
    new Set([...local.bookmarkedParagraphIds, ...cloud.bookmarkedParagraphIds])
  ).slice(0, 50);

  const mergedScores: Record<string, AudiobookQuizScore> = { ...local.bestQuizScores };
  for (const [k, v] of Object.entries(cloud.bestQuizScores || {})) {
    const cur = mergedScores[k];
    const curRatio = cur ? cur.score / Math.max(1, cur.total) : -1;
    const nextRatio = v.score / Math.max(1, v.total);
    if (!cur || nextRatio > curRatio) {
      mergedScores[k] = v;
    }
  }

  return {
    bookId: local.bookId,
    bookmarkedParagraphIds: mergedBookmarks,
    lastChapterIdx: Math.max(local.lastChapterIdx, cloud.lastChapterIdx),
    lastParagraphIdx: Math.max(local.lastParagraphIdx, cloud.lastParagraphIdx),
    bestQuizScores: mergedScores,
  };
}

export function loadAllAudiobookProgress(): Record<string, AudiobookBookProgress> {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(STORAGE_KEY) : null;
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return {};
    return parsed as Record<string, AudiobookBookProgress>;
  } catch {
    return {};
  }
}

export function saveAllAudiobookProgress(all: Record<string, AudiobookBookProgress>): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(all));
    }
  } catch {
    // Ignore storage quota errors
  }
}

export function safeParseQuizScoresJson(raw: string): Record<string, AudiobookQuizScore> {
  try {
    const parsed = JSON.parse(raw || '{}');
    if (!parsed || typeof parsed !== 'object') return {};
    const out: Record<string, AudiobookQuizScore> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (v && typeof v === 'object' && 'score' in v && 'total' in v) {
        const s = Number((v as AudiobookQuizScore).score);
        const t = Number((v as AudiobookQuizScore).total);
        if (Number.isFinite(s) && Number.isFinite(t) && t > 0) {
          out[k] = { score: Math.max(0, Math.round(s)), total: Math.max(1, Math.round(t)) };
        }
      }
    }
    return out;
  } catch {
    return {};
  }
}
