import { CefrLevel } from '../types';

export type SpeakingChallengeCategory =
  | 'DEBATE'
  | 'CRISIS'
  | 'PITCH'
  | 'STORY'
  | 'DILEMMA';

export interface SpeakingChallenge {
  id: string;
  title: string;
  category: SpeakingChallengeCategory;
  cefrLevel: CefrLevel;
  topicPrompt: string;
  scenarioTwist: string;
  arabicCue: string;
  targetWords: string[];
  recommendedSec: number;
}

export interface SpeakingTurnEvaluation {
  clarityScore: number;
  scenarioScore: number;
  vocabBonusScore: number;
  totalScore: number;
  pronunciationScore: number;
  averageConfidencePct: number | null;
  selectedTargetWords: string[];
  wordValidations: TargetWordValidation[];
  matchedTargetWords: string[];
  missedTargetWords: string[];
  wordCount: number;
  wpm: number;
  feedbackSummary: string;
  coachTip: string;
}

export type WordPronunciationStatus = 'MATCHED' | 'CLOSE' | 'PENDING';

export interface TargetWordValidation {
  word: string;
  status: WordPronunciationStatus;
  similarityPct: number;
  matchedToken: string | null;
  heardAs: string | null;
}

export interface LiveVoiceAnalysis {
  selectedWords: string[];
  wordValidations: TargetWordValidation[];
  matchedCount: number;
  closeCount: number;
  pendingCount: number;
  pronunciationAccuracyPct: number;
  speechConfidencePct: number | null;
  wordCount: number;
  wpm: number;
  projectedScore: number;
  evaluation: SpeakingTurnEvaluation;
  liveCoachCue: string;
}

export interface SpeakingCompetitor {
  id: string;
  name: string;
  accentColor: string;
}

export interface SpeakingTurnRecord {
  id: string;
  roundNumber: number;
  playerId: string;
  playerName: string;
  challengeId: string;
  challengeTitle: string;
  transcript: string;
  durationSec: number;
  evaluation: SpeakingTurnEvaluation;
  createdAtMs: number;
}

export interface SpeakingStanding {
  playerId: string;
  playerName: string;
  accentColor: string;
  totalScore: number;
  turnsPlayed: number;
  bestTurnScore: number;
  bonusWordsMatched: number;
  rank: number;
}

export const SPEAKING_COMPETITION_CHALLENGES: SpeakingChallenge[] = [
  {
    id: 'spk_a1_cafe',
    title: 'The Surprise Café Swap',
    category: 'STORY',
    cefrLevel: CefrLevel.A1,
    topicPrompt: 'Describe your favorite weekend drink and what happened when the waiter brought the wrong order.',
    scenarioTwist: 'Plot Twist: The wrong drink turns out to be delicious, and the café owner asks you to name it!',
    arabicCue: 'صف مشروبك المفضل وماذا حدث عندما وصل طلب مختلف عن طلبك.',
    targetWords: ['order', 'taste', 'smile', 'friend', 'delicious'],
    recommendedSec: 45,
  },
  {
    id: 'spk_a1_suitcase',
    title: 'Mystery Red Suitcase',
    category: 'CRISIS',
    cefrLevel: CefrLevel.A1,
    topicPrompt: 'Explain to the airport desk agent what your bag looks like and three things inside it.',
    scenarioTwist: 'Plot Twist: You open the suitcase and find a talking parrot toy inside instead of shoes!',
    arabicCue: 'اشرح لموظف المطار شكل حقيبتك وثلاثة أشياء بداخلها.',
    targetWords: ['bag', 'color', 'ticket', 'help', 'inside'],
    recommendedSec: 45,
  },
  {
    id: 'spk_a1_weekend',
    title: '60-Second Dream Picnic',
    category: 'PITCH',
    cefrLevel: CefrLevel.A1,
    topicPrompt: 'Invite your teammates to a sunny Friday picnic and convince them why your food idea is the best.',
    scenarioTwist: 'Plot Twist: It starts raining gently, so you have to move the picnic indoors in 10 seconds!',
    arabicCue: 'ادعُ فريقك لنزهة يوم الجمعة وأقنعهم بفكرتك.',
    targetWords: ['park', 'music', 'fresh', 'together', 'rain'],
    recommendedSec: 45,
  },
  {
    id: 'spk_a1_pet_robot',
    title: 'Lost Robot Puppy',
    category: 'STORY',
    cefrLevel: CefrLevel.A1,
    topicPrompt: 'Tell your neighbor how you found a tiny lost robot dog near your front door this morning.',
    scenarioTwist: 'Plot Twist: Every time you say "dinner", the robot starts dancing in circles!',
    arabicCue: 'احكِ لجارك كيف وجدت كلباً آلياً صغيراً أمام باب منزلك هذا الصباح.',
    targetWords: ['door', 'tiny', 'happy', 'name', 'home'],
    recommendedSec: 45,
  },
  {
    id: 'spk_a1_bus_stop',
    title: 'Wrong Bus Adventure',
    category: 'CRISIS',
    cefrLevel: CefrLevel.A1,
    topicPrompt: 'Ask a friendly passenger for directions after you accidentally got on the wrong city bus.',
    scenarioTwist: 'Plot Twist: The bus stops right outside a street food festival full of warm bread!',
    arabicCue: 'اسأل راكباً ودوداً عن الاتجاهات بعد أن ركبت الحافلة الخطأ.',
    targetWords: ['street', 'map', 'station', 'quick', 'route'],
    recommendedSec: 45,
  },
  {
    id: 'spk_a2_elevator',
    title: 'Stuck With a Celebrity Chef',
    category: 'CRISIS',
    cefrLevel: CefrLevel.A2,
    topicPrompt: 'You are stuck in a slow elevator with a famous chef for two minutes. Start a natural conversation!',
    scenarioTwist: 'Plot Twist: The chef asks you to pitch a brand-new sandwich recipe before the doors open.',
    arabicCue: 'أنت عالق في مصعد مع طاهٍ مشهور؛ ابدأ حديثاً ودوداً واقترح وصفة جديدة.',
    targetWords: ['recipe', 'flavor', 'nervous', 'wait', 'famous'],
    recommendedSec: 45,
  },
  {
    id: 'spk_a2_time',
    title: 'Night Owl vs. Early Bird',
    category: 'DEBATE',
    cefrLevel: CefrLevel.A2,
    topicPrompt: 'Argue why waking up at 6 a.m. (or staying up past midnight) makes someone happier and more productive.',
    scenarioTwist: 'Plot Twist: Midway through, you must admit one hilarious weakness about your chosen schedule.',
    arabicCue: 'دافع عن الاستيقاظ مبكراً أو السهر ليلاً واذكر نقطة ضعف طريفة.',
    targetWords: ['morning', 'energy', 'focus', 'alarm', 'habit'],
    recommendedSec: 45,
  },
  {
    id: 'spk_a2_gift',
    title: 'The Zero-Budget Birthday Rescue',
    category: 'DILEMMA',
    cefrLevel: CefrLevel.A2,
    topicPrompt: 'Your best friend’s party starts in 30 minutes and you forgot to buy a gift. Explain your creative plan!',
    scenarioTwist: 'Plot Twist: You only have a notebook, colorful pens, and two lemons in your backpack.',
    arabicCue: 'حفلة صديقك تبدأ بعد نصف ساعة ونسيت الهدية؛ اشرح خطتك الإبداعية.',
    targetWords: ['promise', 'memory', 'creative', 'surprise', 'card'],
    recommendedSec: 45,
  },
  {
    id: 'spk_a2_market',
    title: 'Night Market Bargain',
    category: 'PITCH',
    cefrLevel: CefrLevel.A2,
    topicPrompt: 'Convince your friends to buy a mysterious vintage lantern you spotted at the weekend night market.',
    scenarioTwist: 'Plot Twist: The seller offers a half-price deal only if you deliver a 15-second commercial on the spot!',
    arabicCue: 'أقنع أصدقاءك بشراء فانوس قديم مميز من السوق الليلي.',
    targetWords: ['price', 'bright', 'market', 'special', 'offer'],
    recommendedSec: 45,
  },
  {
    id: 'spk_a2_weather',
    title: 'Snowstorm Talent Show',
    category: 'STORY',
    cefrLevel: CefrLevel.A2,
    topicPrompt: 'Describe how your school talent show kept going after a sudden storm cut the stage lights.',
    scenarioTwist: 'Plot Twist: Everyone used phone flashlights and turned the hall into an acoustic concert!',
    arabicCue: 'احكِ كيف استمر عرض المواهب بعد انقطاع الكهرباء بسبب العاصفة.',
    targetWords: ['lights', 'crowd', 'voice', 'brave', 'moment'],
    recommendedSec: 45,
  },
  {
    id: 'spk_b1_startup',
    title: 'Pitch an App in 45 Seconds',
    category: 'PITCH',
    cefrLevel: CefrLevel.B1,
    topicPrompt: 'Pitch a quirky mobile app that solves an everyday annoyance in your city or university.',
    scenarioTwist: 'Plot Twist: An investor challenges you to explain how the app stays free without annoying ads.',
    arabicCue: 'قدّم عرضاً سريعاً لتطبيق يحل مشكلة يومية دون إعلانات مزعجة.',
    targetWords: ['problem', 'solution', 'users', 'feature', 'community'],
    recommendedSec: 60,
  },
  {
    id: 'spk_b1_museum',
    title: 'The Midnight Museum Alibi',
    category: 'STORY',
    cefrLevel: CefrLevel.B1,
    topicPrompt: 'The golden compass disappeared from the museum at 9 p.m. Give your character’s honest alibi!',
    scenarioTwist: 'Plot Twist: A security camera caught you near the fountain—explain why you were really there.',
    arabicCue: 'اختفت البوصلة الذهبية من المتحف؛ قدّم حجة غياب مقنعة أمام المحقق.',
    targetWords: ['evidence', 'alibi', 'witness', 'corridor', 'honest'],
    recommendedSec: 60,
  },
  {
    id: 'spk_b1_city',
    title: 'Car-Free Downtown Debate',
    category: 'DEBATE',
    cefrLevel: CefrLevel.B1,
    topicPrompt: 'Take a strong side: Should city centers ban private cars on weekends to create giant walking plazas?',
    scenarioTwist: 'Plot Twist: Address a local shop owner who worries delivery trucks will lose customers.',
    arabicCue: 'ناقش منع السيارات في وسط المدينة خلال عطلة نهاية الأسبوع.',
    targetWords: ['traffic', 'transport', 'local', 'benefit', 'balance'],
    recommendedSec: 60,
  },
  {
    id: 'spk_b1_flight',
    title: 'Missed Connection Miracle',
    category: 'CRISIS',
    cefrLevel: CefrLevel.B1,
    topicPrompt: 'Convince the airline supervisor to rebook you on the very next flight so you do not miss your cousin’s wedding.',
    scenarioTwist: 'Plot Twist: Only one seat remains, and you have to explain why sharing kindness matters today.',
    arabicCue: 'أقنع موظف الطيران بحجز مقعد لك في الرحلة التالية لحضور حفل زفاف.',
    targetWords: ['urgent', 'flight', 'seat', 'grateful', 'schedule'],
    recommendedSec: 60,
  },
  {
    id: 'spk_b1_chef_critic',
    title: 'Tiny Food Truck Launch',
    category: 'PITCH',
    cefrLevel: CefrLevel.B1,
    topicPrompt: 'Pitch a two-dish fusion food truck concept to skeptical food bloggers waiting in line.',
    scenarioTwist: 'Plot Twist: Your stove loses gas power, so you must turn the cold appetizer into the signature dish!',
    arabicCue: 'سوّق فكرة عربة طعام صغيرة بأطباق مبتكرة أمام نقاد الطعام.',
    targetWords: ['customer', 'menu', 'signature', 'quality', 'crowd'],
    recommendedSec: 60,
  },
  {
    id: 'spk_b1_phone_detox',
    title: '72-Hour Screen-Free Challenge',
    category: 'DILEMMA',
    cefrLevel: CefrLevel.B1,
    topicPrompt: 'Your friend group agrees to lock smartphones away for three days. Explain how you survive and stay connected.',
    scenarioTwist: 'Plot Twist: You need to organize a surprise dinner for eight friends using only paper notes!',
    arabicCue: 'تحدّي ثلاثة أيام بدون هاتف ذكي؛ كيف تنسّق عشاءً للأصدقاء بدونه؟',
    targetWords: ['screen', 'habit', 'attention', 'connect', 'present'],
    recommendedSec: 60,
  },
  {
    id: 'spk_b2_ai_school',
    title: 'Oral Exams vs. Written Essays',
    category: 'DEBATE',
    cefrLevel: CefrLevel.B2,
    topicPrompt: 'Debate whether universities should replace half of all written homework with live 5-minute speaking interviews.',
    scenarioTwist: 'Plot Twist: Propose one safeguard so shy students are judged fairly rather than penalized.',
    arabicCue: 'ناقش استبدال نصف الواجبات الكتابية بمقابلات شفهية قصيرة مع حماية الطلاب الخجولين.',
    targetWords: ['assessment', 'confidence', 'rubric', 'fairness', 'authentic'],
    recommendedSec: 60,
  },
  {
    id: 'spk_b2_mars',
    title: 'One Suitcase to Mars',
    category: 'DILEMMA',
    cefrLevel: CefrLevel.B2,
    topicPrompt: 'You are joining the first cultural mission to Mars and may bring only one symbolic item from Earth. Defend your choice.',
    scenarioTwist: 'Plot Twist: Weight limits just dropped by half—justify why your item still deserves the cargo slot.',
    arabicCue: 'اختر غرضاً رمزياً واحداً لتأخذه معك في رحلة إلى المريخ ودافع عن اختيارك.',
    targetWords: ['heritage', 'symbol', 'crew', 'memory', 'essential'],
    recommendedSec: 60,
  },
  {
    id: 'spk_b2_rebrand',
    title: 'Save the Neighborhood Bookshop',
    category: 'PITCH',
    cefrLevel: CefrLevel.B2,
    topicPrompt: 'A beloved neighborhood bookshop is losing readers. Pitch a bold 3-step revival plan to the town council.',
    scenarioTwist: 'Plot Twist: You have zero renovation budget and must rely purely on community events and partnerships.',
    arabicCue: 'قدّم خطة إنقاذ لمكتبة الحي القديمة بميزانية صفرية عبر فعاليات المجتمع.',
    targetWords: ['revive', 'audience', 'budget', 'partnership', 'atmosphere'],
    recommendedSec: 60,
  },
  {
    id: 'spk_b2_whistle',
    title: 'The Honest Shortcut Dilemma',
    category: 'DILEMMA',
    cefrLevel: CefrLevel.B2,
    topicPrompt: 'Your team discovers an unintended loophole in a hackathon contest that guarantees first place. What should you do?',
    scenarioTwist: 'Plot Twist: Half your teammates want to use it quietly because rival teams already bent the rules.',
    arabicCue: 'اكتشف فريقك ثغرة تضمن الفوز في المسابقة؛ كيف تتصرف بأمانة وتقنع زملاءك؟',
    targetWords: ['integrity', 'loophole', 'transparent', 'reputation', 'principle'],
    recommendedSec: 60,
  },
  {
    id: 'spk_b2_archive',
    title: 'The Whispering Radio Broadcast',
    category: 'STORY',
    cefrLevel: CefrLevel.B2,
    topicPrompt: 'Live on late-night college radio, an unknown caller leaves a riddle about a hidden campus time capsule.',
    scenarioTwist: 'Plot Twist: The dean phones the studio live and asks you either to cut the broadcast or investigate on air!',
    arabicCue: 'أثناء بث إذاعي ليلي يتصل مجهول بلغز عن كبسولة زمنية؛ كيف تتصرف على الهواء؟',
    targetWords: ['broadcast', 'mystery', 'signal', 'curiosity', 'headline'],
    recommendedSec: 60,
  },
  {
    id: 'spk_b2_fourday',
    title: 'Four-Day Week Referendum',
    category: 'DEBATE',
    cefrLevel: CefrLevel.B2,
    topicPrompt: 'Argue for or against switching hospitals, cafes, and offices to a universal four-day schedule.',
    scenarioTwist: 'Plot Twist: You must satisfy a skeptical small-business owner worried about Friday weekend rushes.',
    arabicCue: 'ناقش التحول إلى أسبوع عمل من أربعة أيام مع إقناع أصحاب المشاريع الصغيرة.',
    targetWords: ['productivity', 'staffing', 'burnout', 'flexible', 'sustainable'],
    recommendedSec: 60,
  },
].map((challenge): SpeakingChallenge => ({
  ...challenge,
  category: challenge.category as SpeakingChallengeCategory,
  targetWords: Array.from(new Set(challenge.targetWords)),
}));

export const DYNAMIC_SPEAKING_TWISTS: Record<SpeakingChallengeCategory, string[]> = {
  STORY: [
    'Live Bonus Twist: Add a surprising sound effect or direct quote from someone in the scene!',
    'Live Bonus Twist: End your story with a one-sentence lesson nobody expected.',
    'Live Bonus Twist: Mention one specific color and one unexpected emotion in your final line.',
  ],
  CRISIS: [
    'Live Bonus Twist: You only have 10 seconds left before the doors close—deliver a calm action plan!',
    'Live Bonus Twist: Offer a win-win compromise that helps the stranger at the same time.',
    'Live Bonus Twist: Stay polite and upbeat even when the first backup plan fails.',
  ],
  PITCH: [
    'Live Bonus Twist: Close with a memorable 5-word slogan the judges will repeat!',
    'Live Bonus Twist: Name the exact first customer or group who benefits today.',
    'Live Bonus Twist: Answer one tough objection before anyone asks it.',
  ],
  DEBATE: [
    'Live Bonus Twist: Acknowledge the strongest point on the opposite side before proving yours!',
    'Live Bonus Twist: Give one concrete real-life example from your city or school.',
    'Live Bonus Twist: Summarize your whole argument in one punchy closing question.',
  ],
  DILEMMA: [
    'Live Bonus Twist: Explain how you keep everyone’s trust even after a tough decision.',
    'Live Bonus Twist: Propose an imaginative Plan B nobody in the room considered.',
    'Live Bonus Twist: Name the one principle you refuse to compromise on.',
  ],
};

export function remixSpeakingChallenge(
  challenge: SpeakingChallenge,
  rng: () => number = Math.random
): SpeakingChallenge {
  const twists = DYNAMIC_SPEAKING_TWISTS[challenge.category] || [];
  const shuffledWords = [...challenge.targetWords];
  for (let i = shuffledWords.length - 1; i > 0; i--) {
    const j = Math.floor(Math.max(0, Math.min(0.999999, rng())) * (i + 1));
    [shuffledWords[i], shuffledWords[j]] = [shuffledWords[j], shuffledWords[i]];
  }
  if (twists.length === 0) {
    return { ...challenge, targetWords: shuffledWords };
  }
  const extraIdx = Math.floor(Math.max(0, Math.min(0.999999, rng())) * twists.length);
  const useBonusTwist = rng() > 0.35;
  return {
    ...challenge,
    targetWords: shuffledWords,
    scenarioTwist: useBonusTwist
      ? `${challenge.scenarioTwist} — ${twists[extraIdx]}`
      : challenge.scenarioTwist,
  };
}

export const CATEGORY_LABELS: Record<SpeakingChallengeCategory | 'ALL', string> = {
  ALL: 'All Topics',
  DEBATE: 'Debate Duel',
  CRISIS: 'Crisis Rescue',
  PITCH: '60s Pitch',
  STORY: 'Story Twist',
  DILEMMA: 'Hard Dilemma',
};

export const CATEGORY_LABELS_AR: Record<SpeakingChallengeCategory | 'ALL', string> = {
  ALL: 'كل المواضيع',
  DEBATE: 'مناظرة سريعة',
  CRISIS: 'إنقاذ موقف طارئ',
  PITCH: 'فكرة بـ 60 ثانية',
  STORY: 'قصّة بمفاجأة',
  DILEMMA: 'موقف صعب',
};

export function getSpeakingCategoryLabel(
  category: SpeakingChallengeCategory | 'ALL',
  lang: 'en' | 'ar' = 'en'
): string {
  return lang === 'ar' ? CATEGORY_LABELS_AR[category] : CATEGORY_LABELS[category];
}

export function pickRandomSpeakingChallenge({
  cefrFilter = 'ALL',
  categoryFilter = 'ALL',
  excludeIds = [],
  rng = Math.random,
}: {
  cefrFilter?: string;
  categoryFilter?: string;
  excludeIds?: string[];
  rng?: () => number;
} = {}): SpeakingChallenge {
  let pool = SPEAKING_COMPETITION_CHALLENGES.filter((item) => {
    const cefrOk = !cefrFilter || cefrFilter === 'ALL' || item.cefrLevel === cefrFilter;
    const catOk = !categoryFilter || categoryFilter === 'ALL' || item.category === categoryFilter;
    return cefrOk && catOk;
  });

  if (pool.length === 0) {
    pool = [...SPEAKING_COMPETITION_CHALLENGES];
  }

  const fresh = pool.filter((item) => !excludeIds.includes(item.id));
  const candidates = fresh.length > 0 ? fresh : pool;
  const idx = Math.floor(Math.max(0, Math.min(0.999999, rng())) * candidates.length);
  return candidates[idx];
}

function tokenizeWords(text: string): string[] {
  return String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s']/g, ' ')
    .split(/\s+/)
    .map((w) => w.replace(/^'+|'+$/g, ''))
    .filter(Boolean);
}

/**
 * Lightweight phonetic key for English ASR near-match comparison
 * (e.g. "delicious" ~ "delishus", "recipe" ~ "resepe", "alibi" ~ "alaby").
 */
export function normalizePhoneticKey(word: string): string {
  const clean = String(word || '').toLowerCase().replace(/[^a-z]/g, '');
  if (!clean) return '';
  let s = clean
    .replace(/tion|sion|cian/g, 'shn')
    .replace(/igh/g, 'i')
    .replace(/ph/g, 'f')
    .replace(/qu/g, 'kw')
    .replace(/kn/g, 'n')
    .replace(/wr/g, 'r')
    .replace(/c([eiy])/g, 's$1')
    .replace(/c/g, 'k')
    .replace(/x/g, 'ks')
    .replace(/z/g, 's')
    .replace(/v/g, 'f');

  if (s.length > 3 && s.endsWith('e')) {
    s = s.slice(0, -1);
  }
  // Collapse consecutive duplicate characters
  s = s.replace(/(.)\1+/g, '$1');
  // Preserve leading vowel/consonant then reduce interior vowels to 'a' for fuzzy phonetic alignment
  const first = s[0] || '';
  const rest = s.slice(1).replace(/[aeiouy]+/g, 'a');
  return first + rest;
}

export function levenshteinDistance(a: string, b: string): number {
  const left = a.toLowerCase();
  const right = b.toLowerCase();
  if (left === right) return 0;
  if (!left.length) return right.length;
  if (!right.length) return left.length;

  const prev = Array.from({ length: right.length + 1 }, (_, idx) => idx);
  const curr = new Array<number>(right.length + 1);

  for (let i = 1; i <= left.length; i++) {
    curr[0] = i;
    for (let j = 1; j <= right.length; j++) {
      const cost = left[i - 1] === right[j - 1] ? 0 : 1;
      curr[j] = Math.min(curr[j - 1] + 1, prev[j] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j <= right.length; j++) prev[j] = curr[j];
  }
  return prev[right.length];
}

export function scoreWordPronunciation(
  targetWord: string,
  spokenTokens: readonly string[]
): TargetWordValidation {
  const cleanTarget = targetWord.toLowerCase().trim();
  if (!cleanTarget || spokenTokens.length === 0) {
    return {
      word: targetWord,
      status: 'PENDING',
      similarityPct: 0,
      matchedToken: null,
      heardAs: null,
    };
  }

  // Direct exact or inflected match (e.g. smile -> smiled, smiling)
  const exactToken = spokenTokens.find(
    (tok) =>
      tok === cleanTarget ||
      tok === `${cleanTarget}s` ||
      tok === `${cleanTarget}ed` ||
      tok === `${cleanTarget}d` ||
      tok === `${cleanTarget}ing` ||
      (cleanTarget.length >= 4 && tok.startsWith(cleanTarget.slice(0, Math.min(cleanTarget.length, 5))) && Math.abs(tok.length - cleanTarget.length) <= 3)
  );
  if (exactToken) {
    return {
      word: targetWord,
      status: 'MATCHED',
      similarityPct: exactToken === cleanTarget ? 100 : 94,
      matchedToken: exactToken,
      heardAs: exactToken,
    };
  }

  const targetPhonetic = normalizePhoneticKey(cleanTarget);
  let bestSim = 0;
  let bestToken: string | null = null;

  for (const tok of spokenTokens) {
    if (tok.length < 2) continue;
    const maxLen = Math.max(cleanTarget.length, tok.length);
    const rawDist = levenshteinDistance(cleanTarget, tok);
    const rawSim = Math.round(((maxLen - rawDist) / maxLen) * 100);

    const tokPhonetic = normalizePhoneticKey(tok);
    const phMax = Math.max(targetPhonetic.length, tokPhonetic.length, 1);
    const phDist = levenshteinDistance(targetPhonetic, tokPhonetic);
    const phSim = Math.round(((phMax - phDist) / phMax) * 100);

    const combined = tokPhonetic === targetPhonetic ? Math.max(88, Math.round(rawSim * 0.4 + phSim * 0.6)) : Math.max(rawSim, Math.round(rawSim * 0.45 + phSim * 0.55));
    if (combined > bestSim) {
      bestSim = combined;
      bestToken = tok;
    }
  }

  if (bestSim >= 88 && bestToken) {
    return {
      word: targetWord,
      status: 'MATCHED',
      similarityPct: Math.min(98, bestSim),
      matchedToken: bestToken,
      heardAs: bestToken,
    };
  }

  if (bestSim >= 62 && bestToken) {
    return {
      word: targetWord,
      status: 'CLOSE',
      similarityPct: bestSim,
      matchedToken: null,
      heardAs: bestToken,
    };
  }

  return {
    word: targetWord,
    status: 'PENDING',
    similarityPct: Math.max(0, bestSim),
    matchedToken: null,
    heardAs: bestSim >= 45 ? bestToken : null,
  };
}

export function evaluateSpeakingTurn({
  challenge,
  transcript,
  durationSec,
  selectedTargetWords,
  confidenceSamples,
  lang = 'en',
}: {
  challenge: SpeakingChallenge;
  transcript: string;
  durationSec: number;
  selectedTargetWords?: readonly string[];
  confidenceSamples?: readonly number[];
  lang?: 'en' | 'ar';
}): SpeakingTurnEvaluation {
  const activeTargets =
    selectedTargetWords && selectedTargetWords.length > 0
      ? challenge.targetWords.filter((w) => selectedTargetWords.includes(w))
      : [...challenge.targetWords];
  const effectiveTargets = activeTargets.length > 0 ? activeTargets : [...challenge.targetWords];

  const validConf = (confidenceSamples || []).filter(
    (c) => typeof c === 'number' && Number.isFinite(c) && c > 0
  );
  const averageConfidencePct =
    validConf.length > 0
      ? Math.round((validConf.reduce((s, c) => s + Math.min(1, Math.max(0, c)), 0) / validConf.length) * 100)
      : null;

  const tokens = tokenizeWords(transcript);
  const wordCount = tokens.length;
  const safeDuration = Math.max(5, Math.round(durationSec || 1));
  const wpm = Math.round((wordCount / safeDuration) * 60);

  if (wordCount === 0) {
    const emptyValidations = effectiveTargets.map((word) => ({
      word,
      status: 'PENDING' as const,
      similarityPct: 0,
      matchedToken: null,
      heardAs: null,
    }));
    return {
      clarityScore: 0,
      scenarioScore: 0,
      vocabBonusScore: 0,
      totalScore: 0,
      pronunciationScore: 0,
      averageConfidencePct,
      selectedTargetWords: effectiveTargets,
      wordValidations: emptyValidations,
      matchedTargetWords: [],
      missedTargetWords: [...effectiveTargets],
      wordCount: 0,
      wpm: 0,
      feedbackSummary:
        lang === 'ar'
          ? 'ما تسجّل أي حكي بهالجولة لهلق.'
          : 'No speech transcript captured for this turn.',
      coachTip:
        lang === 'ar'
          ? 'اختار الكلمات المطلوبة، واكبس شغّل المايك أو اكتب جملتين تلاتة كاملين.'
          : 'Select target words, tap Start Microphone, or type at least 2–3 complete sentences.',
    };
  }

  const tokenSet = new Set(tokens);
  const uniqueRatio = tokenSet.size / wordCount;

  // Validate selected target words with phonetic + fuzzy matching
  const wordValidations = effectiveTargets.map((target) => scoreWordPronunciation(target, tokens));
  const matchedTargetWords = wordValidations
    .filter((v) => v.status === 'MATCHED')
    .map((v) => v.word);
  const closeWords = wordValidations.filter((v) => v.status === 'CLOSE');
  const missedTargetWords = wordValidations
    .filter((v) => v.status !== 'MATCHED')
    .map((v) => v.word);

  const avgWordSimilarity = wordValidations.length
    ? wordValidations.reduce((sum, v) => {
        if (v.status === 'MATCHED') return sum + Math.max(92, v.similarityPct);
        if (v.status === 'CLOSE') return sum + v.similarityPct * 0.7;
        return sum + Math.min(25, v.similarityPct * 0.25);
      }, 0) / wordValidations.length
    : 75;

  // Real-time pronunciation accuracy blends word match similarity, speech confidence (when present), and clean articulation density
  const fluencyArticulationBonus = Math.min(18, Math.round(uniqueRatio * 20));
  const rawPronunciation =
    averageConfidencePct !== null
      ? Math.round(avgWordSimilarity * 0.65 + averageConfidencePct * 0.25 + fluencyArticulationBonus * 0.55)
      : Math.round(avgWordSimilarity * 0.8 + fluencyArticulationBonus);
  const pronunciationScore = Math.min(100, Math.max(wordCount >= 4 ? 22 : 10, rawPronunciation));

  // 1) Clarity & Fluency (0 - 40 pts)
  const lengthPts = Math.min(24, Math.round((wordCount / 30) * 24));
  const diversityPts = Math.min(12, Math.round(uniqueRatio * 15));
  const confBoost = averageConfidencePct !== null ? Math.round((averageConfidencePct / 100) * 4) : 2;
  const clarityScore = Math.min(40, Math.max(8, lengthPts + diversityPts + confBoost));

  // 2) Scenario Relevance & Structure (0 - 35 pts)
  const promptKeywords = tokenizeWords(`${challenge.title} ${challenge.topicPrompt} ${challenge.scenarioTwist}`)
    .filter((w) => w.length >= 4);
  const uniquePromptKw = Array.from(new Set(promptKeywords));
  const contextHits = uniquePromptKw.filter((kw) => tokenSet.has(kw)).length;
  const sentenceCount = Math.max(
    1,
    String(transcript || '')
      .split(/[.!?]+/)
      .filter((s) => s.trim().length > 2).length
  );
  const contextPts = Math.min(23, contextHits * 5 + (wordCount >= 18 ? 8 : 3));
  const structurePts = Math.min(12, sentenceCount * 4);
  const scenarioScore = Math.min(35, Math.max(8, contextPts + structurePts));

  // 3) Target Vocabulary & Pronunciation Bonus (0 - 25 pts)
  const partialCloseCredit = closeWords.length * 0.45;
  const vocabBonusScore = effectiveTargets.length
    ? Math.min(
        25,
        Math.round(((matchedTargetWords.length + partialCloseCredit) / effectiveTargets.length) * 25)
      )
    : 15;

  const totalScore = Math.min(100, clarityScore + scenarioScore + vocabBonusScore);

  const feedbackSummary =
    lang === 'ar'
      ? totalScore >= 85
        ? `أداء خرّاق! دقّة نطق ${pronunciationScore}% مع إتقان ممتاز للسيناريو.`
        : totalScore >= 65
        ? `جولة حلوة كتير! دقّة نطق ${pronunciationScore}% وربط واضح مع مفاجأة الموقف.`
        : `بداية منيحة (${pronunciationScore}% نطق). انطق الكلمات المطلوبة بوضوح لترفع نقاطك.`
      : totalScore >= 85
      ? `Commanding delivery! ${pronunciationScore}% pronunciation precision with strong scenario mastery.`
      : totalScore >= 65
      ? `Solid competitive turn! ${pronunciationScore}% pronunciation score and clear twist connection.`
      : `Good start (${pronunciationScore}% pronunciation). Speak clearly on each selected target word to boost points.`;

  const coachTip =
    lang === 'ar'
      ? closeWords.length > 0
        ? `قربت كتير من "${closeWords[0].word}" (انسمعت "${closeWords[0].heardAs}") — وضّح مخارج الحروف بالجولة الجاية!`
        : missedTargetWords.length > 0
        ? `جرّب تفوّت هالكلمات بجملتك بوضوح: ${missedTargetWords.slice(0, 3).join(', ')}`
        : 'كل الكلمات المطلوبة اننطقت صح مية بالمية! كمّل على هالنفس الحلو.'
      : closeWords.length > 0
      ? `Close pronunciation on "${closeWords[0].word}" (heard "${closeWords[0].heardAs}") — enunciate clearly next turn!`
      : missedTargetWords.length > 0
      ? `Try weaving in clearly: ${missedTargetWords.slice(0, 3).join(', ')}`
      : 'All selected target words pronounced accurately! Keep that crisp pace.';

  return {
    clarityScore,
    scenarioScore,
    vocabBonusScore,
    totalScore,
    pronunciationScore,
    averageConfidencePct,
    selectedTargetWords: effectiveTargets,
    wordValidations,
    matchedTargetWords,
    missedTargetWords,
    wordCount,
    wpm,
    feedbackSummary,
    coachTip,
  };
}

export function analyzeLiveVoicePronunciation({
  challenge,
  transcript,
  durationSec,
  selectedTargetWords,
  confidenceSamples,
  interimText = '',
  lang = 'en',
}: {
  challenge: SpeakingChallenge;
  transcript: string;
  durationSec: number;
  selectedTargetWords?: readonly string[];
  confidenceSamples?: readonly number[];
  interimText?: string;
  lang?: 'en' | 'ar';
}): LiveVoiceAnalysis {
  const evaluation = evaluateSpeakingTurn({
    challenge,
    transcript,
    durationSec,
    selectedTargetWords,
    confidenceSamples,
    lang,
  });

  const matchedCount = evaluation.wordValidations.filter((v) => v.status === 'MATCHED').length;
  const closeCount = evaluation.wordValidations.filter((v) => v.status === 'CLOSE').length;
  const pendingCount = evaluation.wordValidations.filter((v) => v.status === 'PENDING').length;

  let liveCoachCue =
    lang === 'ar'
      ? 'اكبس على أي كلمة لتسمعها، اختار الكلمات المطلوبة، وبعدين احكي بوضوح.'
      : 'Tap a word to listen, toggle target words to validate, then speak clearly.';
  if (interimText.trim()) {
    liveCoachCue =
      lang === 'ar'
        ? `عم نسمعك لايف: "${interimText.trim()}"`
        : `Listening live: "${interimText.trim()}"`;
  } else if (evaluation.wordCount === 0) {
    liveCoachCue =
      lang === 'ar'
        ? `جاهز: حاول تدخّل بالكلام: ${evaluation.selectedTargetWords.slice(0, 3).join(', ')}.`
        : `Ready: aim for ${evaluation.selectedTargetWords.slice(0, 3).join(', ')}.`;
  } else if (closeCount > 0) {
    const closeItem = evaluation.wordValidations.find((v) => v.status === 'CLOSE');
    if (closeItem) {
      liveCoachCue =
        lang === 'ar'
          ? `قربت! سمعنا "${closeItem.heardAs}" بدل "${closeItem.word}" (${closeItem.similarityPct}%). عيد "${closeItem.word}" بوضوح.`
          : `Almost! Heard "${closeItem.heardAs}" for "${closeItem.word}" (${closeItem.similarityPct}% match). Repeat "${closeItem.word}" clearly.`;
    }
  } else if (pendingCount === 0 && evaluation.selectedTargetWords.length > 0) {
    liveCoachCue =
      lang === 'ar'
        ? `كل الـ ${matchedCount} كلمات مطابقة تمام! اختم جملتك بنهاية قوية للمفاجأة.`
        : `All ${matchedCount} target words validated! Finish with a bold twist line.`;
  } else if (matchedCount > 0) {
    const remaining = evaluation.wordValidations
      .filter((v) => v.status === 'PENDING')
      .map((v) => v.word)
      .slice(0, 2);
    liveCoachCue =
      lang === 'ar'
        ? `${matchedCount}/${evaluation.selectedTargetWords.length} اننطقوا صح — الجاي: ${remaining.join(', ')}.`
        : `${matchedCount}/${evaluation.selectedTargetWords.length} validated — next up: ${remaining.join(', ')}.`;
  }

  return {
    selectedWords: evaluation.selectedTargetWords,
    wordValidations: evaluation.wordValidations,
    matchedCount,
    closeCount,
    pendingCount,
    pronunciationAccuracyPct: evaluation.pronunciationScore,
    speechConfidencePct: evaluation.averageConfidencePct,
    wordCount: evaluation.wordCount,
    wpm: evaluation.wpm,
    projectedScore: evaluation.totalScore,
    evaluation,
    liveCoachCue,
  };
}

export function computeSpeakingStandings(
  competitors: readonly SpeakingCompetitor[],
  turns: readonly SpeakingTurnRecord[]
): SpeakingStanding[] {
  const rows: SpeakingStanding[] = competitors.map((player) => {
    const mine = turns.filter((t) => t.playerId === player.id);
    const totalScore = mine.reduce((s, t) => s + Number(t.evaluation.totalScore || 0), 0);
    const bestTurnScore = mine.reduce(
      (mx, t) => Math.max(mx, Number(t.evaluation.totalScore || 0)),
      0
    );
    const bonusWordsMatched = mine.reduce(
      (s, t) => s + (t.evaluation.matchedTargetWords?.length || 0),
      0
    );
    return {
      playerId: player.id,
      playerName: player.name,
      accentColor: player.accentColor,
      totalScore,
      turnsPlayed: mine.length,
      bestTurnScore,
      bonusWordsMatched,
      rank: 1,
    };
  });

  rows.sort(
    (a, b) =>
      b.totalScore - a.totalScore ||
      b.bestTurnScore - a.bestTurnScore ||
      b.bonusWordsMatched - a.bonusWordsMatched
  );

  rows.forEach((row, idx) => {
    row.rank = idx + 1;
  });
  return rows;
}

export const SPEAKING_MILESTONE_TARGET = 5;
export const SPEAKING_GOAL_OPTIONS = [3, 5, 8] as const;
export type SpeakingMilestoneTier = 'BRONZE' | 'SILVER' | 'GOLD';

export interface SpeakingMilestoneSummary {
  speakerName: string;
  matchedCount: number;
  targetGoal: number;
  tier: SpeakingMilestoneTier;
  pronunciationAccuracyPct: number;
  wpm: number;
  projectedScore: number;
  matchedWords: TargetWordValidation[];
  headline: string;
  subline: string;
}

export function getSpeakingMilestoneTier(
  targetGoal: number,
  pronunciationPct: number
): SpeakingMilestoneTier {
  if (targetGoal >= 8 || (targetGoal >= 5 && pronunciationPct >= 92)) return 'GOLD';
  if (targetGoal >= 5 || pronunciationPct >= 88) return 'SILVER';
  return 'BRONZE';
}

export function shouldTriggerSpeakingMilestone({
  matchedCount,
  alreadyCelebrated,
  targetThreshold = SPEAKING_MILESTONE_TARGET,
}: {
  matchedCount: number;
  alreadyCelebrated: boolean;
  targetThreshold?: number;
}): boolean {
  if (alreadyCelebrated) return false;
  const safeTarget = Math.max(1, Math.min(12, Math.round(targetThreshold)));
  return matchedCount >= safeTarget;
}

export function buildSpeakingMilestoneSummary(
  analysis: LiveVoiceAnalysis,
  speakerName: string,
  targetGoal: number = SPEAKING_MILESTONE_TARGET,
  lang: 'en' | 'ar' = 'en'
): SpeakingMilestoneSummary {
  const cleanSpeaker = String(speakerName || (lang === 'ar' ? 'المتحدّث' : 'Speaker')).trim() || (lang === 'ar' ? 'المتحدّث' : 'Speaker');
  const safeTarget = Math.max(1, Math.min(12, Math.round(targetGoal)));
  const matchedWords = analysis.wordValidations
    .filter((v) => v.status === 'MATCHED')
    .slice(0, Math.max(safeTarget, analysis.matchedCount));

  const tier = getSpeakingMilestoneTier(safeTarget, analysis.pronunciationAccuracyPct);
  const tierAr = tier === 'GOLD' ? 'الذهبي' : tier === 'SILVER' ? 'الفضّي' : 'البرونزي';
  const highPrecision = analysis.pronunciationAccuracyPct >= 90;
  return {
    speakerName: cleanSpeaker,
    matchedCount: analysis.matchedCount,
    targetGoal: safeTarget,
    tier,
    pronunciationAccuracyPct: analysis.pronunciationAccuracyPct,
    wpm: analysis.wpm,
    projectedScore: analysis.projectedScore,
    matchedWords,
    headline:
      lang === 'ar'
        ? highPrecision
          ? `سلسلة نطق مثالية لـ ${safeTarget} كلمات!`
          : `أتمّيت ${safeTarget}/${safeTarget} من الكلمات المطلوبة!`
        : highPrecision
        ? `Flawless ${safeTarget}-Word Streak!`
        : `${safeTarget}/${safeTarget} Target Words Mastered!`,
    subline:
      lang === 'ar'
        ? `${cleanSpeaker} فتح إنجاز النطق ${tierAr} (${safeTarget} كلمات اتطابقوا لايف).`
        : `${cleanSpeaker} unlocked the ${tier} pronunciation milestone (${safeTarget} validated words live).`,
  };
}

