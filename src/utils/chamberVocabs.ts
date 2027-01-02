import type { TutorLesson, TutorVocabItem } from '../types/tutor';

export const MAX_LESSON_VOCAB = 40;

export interface ChamberVocabRow {
  lessonId: string;
  lessonTitle: string;
  lessonStatus: TutorLesson['status'];
  vocabIndex: number;
  item: TutorVocabItem;
}

export function normalizeVocabItem(raw: TutorVocabItem): TutorVocabItem | null {
  const term = String(raw.term || '').trim().slice(0, 60);
  if (!term) return null;
  const meaningAr = String(raw.meaningAr || '').trim().slice(0, 80);
  const example = String(raw.example || '').trim().slice(0, 180);
  return { term, meaningAr, example };
}

/**
 * Parses multi-line bulk vocabulary entries into TutorVocabItem records.
 * Supports `term | meaningAr | example`, tab-separated, or `term - meaningAr` lines.
 */
export function parseBulkVocabInput(raw: string): TutorVocabItem[] {
  const lines = String(raw || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const items: TutorVocabItem[] = [];
  for (const line of lines) {
    let parts: string[] = [];
    if (line.includes('|')) {
      parts = line.split('|');
    } else if (line.includes('\t')) {
      parts = line.split('\t');
    } else if (/\s+[-–—]\s+/.test(line)) {
      parts = line.split(/\s+[-–—]\s+/);
    } else {
      parts = [line];
    }

    const term = String(parts[0] || '').trim().slice(0, 60);
    if (!term) continue;
    const meaningAr = String(parts[1] || '').trim().slice(0, 80);
    const example = parts.slice(2).join(' | ').trim().slice(0, 180);
    items.push({ term, meaningAr, example });
  }
  return items;
}

/**
 * Merges incoming vocab items onto an existing lesson's vocab list,
 * skipping duplicate terms (case-insensitive) and respecting MAX_LESSON_VOCAB.
 */
export function mergeVocabIntoList(
  existing: TutorVocabItem[],
  incoming: TutorVocabItem[],
): { merged: TutorVocabItem[]; addedCount: number; skippedDuplicates: number; skippedOverflow: number } {
  const seen = new Set<string>();
  const merged: TutorVocabItem[] = [];

  for (const item of existing) {
    const clean = normalizeVocabItem(item);
    if (!clean) continue;
    seen.add(clean.term.toLowerCase());
    if (merged.length < MAX_LESSON_VOCAB) {
      merged.push(clean);
    }
  }

  let addedCount = 0;
  let skippedDuplicates = 0;
  let skippedOverflow = 0;

  for (const item of incoming) {
    const clean = normalizeVocabItem(item);
    if (!clean) continue;
    const key = clean.term.toLowerCase();
    if (seen.has(key)) {
      skippedDuplicates += 1;
      continue;
    }
    if (merged.length >= MAX_LESSON_VOCAB) {
      skippedOverflow += 1;
      continue;
    }
    seen.add(key);
    merged.push(clean);
    addedCount += 1;
  }

  return { merged, addedCount, skippedDuplicates, skippedOverflow };
}

/**
 * Flattens all lesson vocab lists into searchable rows while keeping track
 * of each item's owning lesson and index for editing, deleting, or reassigning.
 */
export function flattenLessonsVocab(lessons: TutorLesson[]): ChamberVocabRow[] {
  const rows: ChamberVocabRow[] = [];
  for (const lesson of lessons) {
    const list = Array.isArray(lesson.vocab) ? lesson.vocab : [];
    list.forEach((item, vocabIndex) => {
      if (!item || !String(item.term || '').trim()) return;
      rows.push({
        lessonId: lesson.id,
        lessonTitle: lesson.title,
        lessonStatus: lesson.status,
        vocabIndex,
        item,
      });
    });
  }
  return rows;
}
