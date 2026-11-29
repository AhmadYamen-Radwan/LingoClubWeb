import { GuessingPack, GuessingPrompt, QuizPack } from '../types';

export function shuffleWithRng<T>(items: readonly T[], rng: () => number = Math.random): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const raw = Math.max(0, Math.min(0.999999, rng()));
    const j = Math.floor(raw * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/**
 * Shuffles items while guaranteeing that index 0 differs from `avoidFirstKey`
 * whenever more than one distinct item exists.
 */
export function shuffleAvoidingFirst<T>(
  items: readonly T[],
  avoidFirstKey?: string | null,
  getKey: (item: T) => string = (item) => String((item as { id?: unknown })?.id ?? item),
  rng: () => number = Math.random
): T[] {
  const shuffled = shuffleWithRng(items, rng);
  if (shuffled.length <= 1 || !avoidFirstKey) return shuffled;
  if (getKey(shuffled[0]) === avoidFirstKey) {
    const swapIdx = shuffled.findIndex((item) => getKey(item) !== avoidFirstKey);
    if (swapIdx > 0) {
      [shuffled[0], shuffled[swapIdx]] = [shuffled[swapIdx], shuffled[0]];
    }
  }
  return shuffled;
}

/**
 * Picks a random item from `items` while exhausting unseen items before repeating.
 */
export function pickFreshFromPool<T>(
  items: readonly T[],
  excludeIds: readonly string[],
  getId: (item: T) => string,
  rng: () => number = Math.random
): { item: T; nextExcludeIds: string[] } {
  if (items.length === 0) {
    throw new Error('Cannot pick from an empty pool.');
  }
  const excludeSet = new Set(excludeIds);
  const unseen = items.filter((item) => !excludeSet.has(getId(item)));
  const lastId = excludeIds[excludeIds.length - 1];
  const candidates =
    unseen.length > 0
      ? unseen
      : items.length > 1 && lastId
      ? items.filter((item) => getId(item) !== lastId)
      : [...items];

  const idx = Math.floor(Math.max(0, Math.min(0.999999, rng())) * candidates.length);
  const item = candidates[idx];
  const pickedId = getId(item);
  const nextBase = unseen.length > 0 ? excludeIds : [];
  return {
    item,
    nextExcludeIds: [...nextBase.filter((id) => id !== pickedId), pickedId],
  };
}

function hasPathToGoal(gridSize: number, traps: Set<string>): boolean {
  const start = '0,0';
  const goal = `${gridSize - 1},${gridSize - 1}`;
  if (traps.has(start) || traps.has(goal)) return false;
  const queue: Array<[number, number]> = [[0, 0]];
  const visited = new Set<string>([start]);
  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];
  while (queue.length > 0) {
    const [r, c] = queue.shift()!;
    if (`${r},${c}` === goal) return true;
    for (const [dr, dc] of dirs) {
      const nr = r + dr;
      const nc = c + dc;
      if (nr < 0 || nr >= gridSize || nc < 0 || nc >= gridSize) continue;
      const key = `${nr},${nc}`;
      if (!visited.has(key) && !traps.has(key)) {
        visited.add(key);
        queue.push([nr, nc]);
      }
    }
  }
  return false;
}

/**
 * Generates randomized trap coordinates for the treasure maze while verifying via BFS
 * that a clean path from (0,0) to (gridSize-1, gridSize-1) always exists.
 */
export function generateSolvableMazeTraps(
  gridSize = 5,
  trapCount = 4,
  rng: () => number = Math.random
): string[] {
  const candidates: string[] = [];
  for (let r = 0; r < gridSize; r++) {
    for (let c = 0; c < gridSize; c++) {
      if ((r === 0 && c === 0) || (r === gridSize - 1 && c === gridSize - 1)) continue;
      if (r + c <= 1) continue; // keep start neighbors welcoming
      candidates.push(`${r},${c}`);
    }
  }

  for (let attempt = 0; attempt < 25; attempt++) {
    const chosen = new Set(shuffleWithRng(candidates, rng).slice(0, trapCount));
    if (hasPathToGoal(gridSize, chosen)) {
      return Array.from(chosen);
    }
  }

  return ['1,0', '3,1', '1,3', '3,3'];
}

/**
 * Builds a fresh randomized QuizPack drawing mixed questions & shuffled options across packs.
 */
export function buildRandomMixedQuizPack(
  packs: readonly QuizPack[],
  questionCount = 8,
  cefrFilter = 'ALL',
  rng: () => number = Math.random
): QuizPack {
  const filteredPacks =
    !cefrFilter || cefrFilter === 'ALL'
      ? packs
      : packs.filter((p) => p.cefrLevel === cefrFilter);
  const sourcePacks = filteredPacks.length > 0 ? filteredPacks : packs;

  const allQuestions = sourcePacks.flatMap((pack) =>
    (pack.questions || []).map((q) => ({
      ...q,
      options: [...(q.options || [])],
    }))
  );

  const picked = shuffleWithRng(allQuestions, rng)
    .slice(0, Math.min(questionCount, allQuestions.length))
    .map((q) => {
      if (q.options.length <= 1) return q;
      const indexed = shuffleWithRng(
        q.options.map((opt, idx) => ({ opt, idx })),
        rng
      );
      return {
        ...q,
        options: indexed.map((entry) => entry.opt),
        correctIndex: Math.max(
          0,
          indexed.findIndex((entry) => entry.idx === Number(q.correctIndex))
        ),
      };
    });

  return {
    id: `random_mix_${Math.floor(rng() * 100000)}`,
    title:
      cefrFilter && cefrFilter !== 'ALL'
        ? `Random ${cefrFilter} Surprise Mix`
        : 'Random Club Surprise Mix',
    topic: 'Dynamic Mix',
    cefrLevel: cefrFilter && cefrFilter !== 'ALL' ? cefrFilter : sourcePacks[0]?.cefrLevel || 'B1',
    language: sourcePacks[0]?.language || 'EN',
    description: 'Freshly shuffled questions and answer positions drawn across all packs every round.',
    questions: picked,
    source: 'DYNAMIC_MIX',
  };
}

export function buildRandomGuessingCards(
  packs: readonly GuessingPack[],
  avoidFirstWord?: string | null,
  rng: () => number = Math.random
): GuessingPrompt[] {
  const all = packs.flatMap((pack) => pack.cards || pack.prompts || []);
  return shuffleAvoidingFirst(all, avoidFirstWord, (card) => card.word, rng);
}
