import {
  CefrLevel,
  QuizPack,
  QuizQuestion,
  RoleplayScenario,
  SpeechEvaluationApiResult,
  SpeechEvaluationResult,
} from '../types';
import { OfflineRoleplayGenerator } from '../data/curatedContent';
import { isArabicText } from '../utils/constants';

export type QuizFormatMode = 'SLIDES_AND_QUIZ' | 'MIXED' | 'MCQ' | 'TRUE_FALSE' | 'TYPE_ANSWER';
export type QuizSubjectDomain =
  | 'GENERAL_KNOWLEDGE'
  | 'SCIENCE_TECH'
  | 'HISTORY_GEO'
  | 'POP_CULTURE'
  | 'CODING_MATH'
  | 'LOGIC_RIDDLES'
  | 'LANGUAGE_EN'
  | 'LANGUAGE_AR'
  | 'CUSTOM_NOTES';
export type QuizOutputLanguage = 'AUTO' | 'EN' | 'AR' | 'BILINGUAL';
export type QuizDifficultySetting = 'EASY' | 'MEDIUM' | 'HARD' | 'EXPERT';

export class AiGenerationError extends Error {
  status: number;
  code: string;
  constructor(message: string, status = 500, code = 'AI_REQUEST_FAILED') {
    super(message);
    this.name = 'AiGenerationError';
    this.status = status;
    this.code = code;
  }
}

export const QUIZ_SUBJECT_DOMAINS: Array<{ id: QuizSubjectDomain; label: string; icon: string }> = [
  { id: 'GENERAL_KNOWLEDGE', label: 'General Trivia', icon: '🌍' },
  { id: 'SCIENCE_TECH', label: 'Science & Tech', icon: '🔬' },
  { id: 'HISTORY_GEO', label: 'History & Geo', icon: '🏛️' },
  { id: 'CODING_MATH', label: 'Coding & Math', icon: '💻' },
  { id: 'LOGIC_RIDDLES', label: 'Logic & Riddles', icon: '🕵️' },
  { id: 'POP_CULTURE', label: 'Pop Culture', icon: '🎬' },
  { id: 'LANGUAGE_EN', label: 'English CEFR', icon: '📘' },
  { id: 'LANGUAGE_AR', label: 'Arabic Studio', icon: '🌙' },
  { id: 'CUSTOM_NOTES', label: 'Study Notes', icon: '📝' },
];

function extractNoteFacts(sourceText: string): Array<{
  sentence: string;
  term: string;
  definition: string;
  blankedPrompt: string;
  answer: string;
}> {
  const lines = String(sourceText || '')
    .split(/\r?\n|[.!؟؛]+/)
    .map((s) => s.replace(/^[-*•\d.)\s]+/, '').trim())
    .filter((s) => s.length >= 16 && s.length <= 240);

  const facts: Array<{
    sentence: string;
    term: string;
    definition: string;
    blankedPrompt: string;
    answer: string;
  }> = [];

  for (const sentence of lines) {
    const colonMatch = sentence.match(/^([^:–\-—>]{2,48})\s*(?::|->|–|—|-)\s*(.{6,})$/);
    if (colonMatch) {
      const term = colonMatch[1].trim();
      const definition = colonMatch[2].trim();
      facts.push({
        sentence,
        term,
        definition,
        blankedPrompt: `Fill in the key term that matches: "${definition}"`,
        answer: term,
      });
      continue;
    }

    const words = sentence.split(/\s+/).filter((w) => w.replace(/[^\p{L}\p{N}-]/gu, '').length >= 4);
    if (words.length >= 3) {
      const targetWordRaw = words.reduce((best, cur) =>
        cur.replace(/[^\p{L}\p{N}-]/gu, '').length > best.replace(/[^\p{L}\p{N}-]/gu, '').length
          ? cur
          : best
      );
      const cleanAnswer = targetWordRaw.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
      if (cleanAnswer.length >= 4) {
        const blanked = sentence.replace(targetWordRaw, '______');
        facts.push({
          sentence,
          term: cleanAnswer,
          definition: sentence,
          blankedPrompt: `Complete from your notes: "${blanked}"`,
          answer: cleanAnswer,
        });
      }
    }
  }
  return facts.slice(0, 14);
}

function getDomainQuestionPool(
  domain: QuizSubjectDomain,
  topicLabel: string,
  arabic: boolean,
  cefrLevel: string
): QuizQuestion[] {
  if (arabic || domain === 'LANGUAGE_AR') {
    return [
      {
        prompt: `بطاقة معرفة: ${topicLabel}`,
        type: 'SLIDE',
        options: [],
        correctIndex: 0,
        timeLimitSec: 0,
        slideLayout: 'KEY_TAKEAWAY',
        slideAccent: 'INDIGO',
        slideEmoji: '📖',
        slideSubtitle: `ملخص تمهيدي سريع حول ${topicLabel}`,
        bullets: [
          `اربط كل معلومة في "${topicLabel}" بمثال عملي واضح.`,
          'استبعد الخيارات المتناقضة بالتحقق من السبب والنتيجة.',
          'تعاون مع فريقك في جولة التصويت والأسئلة السريعة.',
        ],
        slideArabicNote: 'شريحة تمهيدية بدون احتساب وقت لتنشيط الذاكرة.',
        tip: 'اضغط متابعة للانتقال إلى السؤال الأول!',
      },
      {
        prompt: `صح أم خطأ: يدور كوكب الأرض حول الشمس مرة كل ٣٦٥ يوماً وربع تقريباً.`,
        type: 'TRUE_FALSE',
        options: ['صحيح', 'خطأ'],
        correctIndex: 0,
        timeLimitSec: 18,
        tip: 'بسبب هذا الربع الإضافي نحصل على سنة كبيسة كل 4 سنوات.',
      },
      {
        prompt: `أي غاز يُشكّل النسبة الأكبر من الغلاف الجوي لكوكب الأرض؟`,
        type: 'MULTIPLE_CHOICE',
        options: ['النيتروجين (~78%)', 'الأكسجين (~78%)', 'الهيدروجين (~50%)', 'ثاني أكسيد الكربون'],
        correctIndex: 0,
        timeLimitSec: 20,
        tip: 'النيتروجين يمثل نحو 78% يليه الأكسجين بنحو 21%.',
      },
      {
        prompt: `اكتب اسم أضخم كوكب في المجموعة الشمسية:`,
        type: 'TYPE_ANSWER',
        options: ['المشتري'],
        acceptedAnswers: ['المشتري', 'مشتري', 'jupiter'],
        correctIndex: 0,
        timeLimitSec: 24,
        tip: 'المشتري هو أكبر كواكب المجموعة الشمسية على الإطلاق.',
      },
      {
        prompt: `تصويت الفريق: أي جانب في "${topicLabel}" تفضّل التعمق فيه الآن؟`,
        type: 'POLL',
        options: ['الحقائق العلمية', 'الألغاز الذهنية', 'التاريخ والجغرافيا', 'تحدي السرعة'],
        correctIndex: 0,
        timeLimitSec: 18,
        tip: 'تصويت مفتوح يمنح نقاط مشاركة للجميع!',
      },
      {
        prompt: `في لغز عن "${topicLabel}"، ما الخطوة الأذكى عند مقارنة شهادتين متعارضتين؟`,
        type: 'MULTIPLE_CHOICE',
        options: ['مطابقة التسلسل الزمني مع الأدلة المادية', 'اختيار الشهادة الأطول', 'تجاهل التوقيت', 'التخمين السريع'],
        correctIndex: 0,
        timeLimitSec: 20,
        tip: 'الزمن والدليل المادي يحسمان التناقض فوراً.',
      },
    ];
  }

  const DOMAIN_POOLS: Partial<Record<QuizSubjectDomain, QuizQuestion[]>> = {
    SCIENCE_TECH: [
      {
        prompt: `Science Briefing: ${topicLabel}`,
        type: 'SLIDE',
        options: [],
        correctIndex: 0,
        timeLimitSec: 0,
        slideLayout: 'KEY_TAKEAWAY',
        slideAccent: 'MINT',
        slideEmoji: '🔬',
        slideSubtitle: 'Core scientific instincts before the speed timer begins',
        bullets: [
          'Check conservation laws, scale, and units when ruling out distractors.',
          'Remember how atmosphere, gravity, and energy transfer drive physical phenomena.',
        ],
        tip: 'Press Continue for Question 1!',
      },
      {
        prompt: 'True or False: Sound travels faster through steel than through open air.',
        type: 'TRUE_FALSE',
        options: ['True', 'False'],
        correctIndex: 0,
        timeLimitSec: 18,
        tip: 'Tightly packed molecules in solids transmit mechanical vibrations much faster.',
      },
      {
        prompt: 'Which gas makes up roughly 78% of Earth’s atmosphere?',
        type: 'MULTIPLE_CHOICE',
        options: ['Nitrogen', 'Oxygen', 'Carbon dioxide', 'Argon'],
        correctIndex: 0,
        timeLimitSec: 20,
        tip: 'Nitrogen (~78%) and oxygen (~21%) make up 99% of dry air.',
      },
      {
        prompt: 'Type the chemical symbol for Water (case-insensitive):',
        type: 'TYPE_ANSWER',
        options: ['H2O'],
        acceptedAnswers: ['H2O', 'h2o'],
        correctIndex: 0,
        timeLimitSec: 20,
        tip: 'Two hydrogen atoms bonded to one oxygen atom.',
      },
      {
        prompt: 'Which organ is primarily responsible for filtering waste from human blood?',
        type: 'MULTIPLE_CHOICE',
        options: ['Kidneys', 'Lungs', 'Pancreas', 'Gallbladder'],
        correctIndex: 0,
        timeLimitSec: 20,
        tip: 'Each kidney filters dozens of gallons of fluid every day.',
      },
      {
        prompt: 'Team Poll: Which tech breakthrough excites you most this decade?',
        type: 'POLL',
        options: ['Clean Fusion Energy', 'Medical Robotics', 'Space Telescopes', 'Quantum Computing'],
        correctIndex: 0,
        timeLimitSec: 18,
        tip: 'Open vote — everyone earns participation points!',
      },
    ],
    CODING_MATH: [
      {
        prompt: `Logic & Code Warm-Up: ${topicLabel}`,
        type: 'SLIDE',
        options: [],
        correctIndex: 0,
        timeLimitSec: 0,
        slideLayout: 'KEY_TAKEAWAY',
        slideAccent: 'INDIGO',
        slideEmoji: '💻',
        slideSubtitle: 'Algorithmic thinking & crisp problem solving',
        bullets: [
          'Watch binary search, HTTP semantics, and off-by-one edge cases.',
          'For Type-Answer rounds, give the exact concise keyword or value.',
        ],
        tip: 'Hit Continue to test your speed!',
      },
      {
        prompt: 'In binary search on a sorted array of N items, what is the worst-case time complexity?',
        type: 'MULTIPLE_CHOICE',
        options: ['O(log n)', 'O(n)', 'O(n log n)', 'O(1)'],
        correctIndex: 0,
        timeLimitSec: 20,
        tip: 'Halving the search range each step gives logarithmic time O(log n).',
      },
      {
        prompt: 'True or False: HTTP status code 404 means the requested resource was not found.',
        type: 'TRUE_FALSE',
        options: ['True', 'False'],
        correctIndex: 0,
        timeLimitSec: 16,
        tip: '2xx = success, 4xx = client error (404 Not Found), 5xx = server error.',
      },
      {
        prompt: 'Type the value of 2^6 (two to the power of six):',
        type: 'TYPE_ANSWER',
        options: ['64'],
        acceptedAnswers: ['64', 'sixty-four', 'sixty four'],
        correctIndex: 0,
        timeLimitSec: 20,
        tip: '2, 4, 8, 16, 32, 64.',
      },
      {
        prompt: 'Which data structure follows Last-In, First-Out (LIFO) ordering?',
        type: 'MULTIPLE_CHOICE',
        options: ['Stack', 'Queue', 'Hash Table', 'Binary Heap'],
        correctIndex: 0,
        timeLimitSec: 18,
        tip: 'A Stack pushes and pops from the top; Queues are FIFO.',
      },
      {
        prompt: 'Dev Poll: Which debugging superpower would you pick?',
        type: 'POLL',
        options: ['Zero Race Conditions', 'Instant Root Cause', 'Self-Updating Docs', 'Perfect CSS Grid'],
        correctIndex: 0,
        timeLimitSec: 18,
        tip: 'Open vote — points awarded for sharing your pick!',
      },
    ],
    HISTORY_GEO: [
      {
        prompt: `World Atlas Brief: ${topicLabel}`,
        type: 'SLIDE',
        options: [],
        correctIndex: 0,
        timeLimitSec: 0,
        slideLayout: 'SPOTLIGHT',
        slideAccent: 'AMBER',
        slideEmoji: '🏛️',
        slideSubtitle: 'Landmarks, timelines & civilizations',
        bullets: [
          'Connect famous rivers, trade routes, and capitals across continents.',
          'Watch carefully for continents vs. countries in speed rounds.',
        ],
        tip: 'Press Continue when ready!',
      },
      {
        prompt: 'Which ancient Silk Road city is often cited as one of the oldest continuously inhabited cities in the world?',
        type: 'MULTIPLE_CHOICE',
        options: ['Damascus', 'Reykjavik', 'Brasilia', 'Canberra'],
        correctIndex: 0,
        timeLimitSec: 20,
        tip: 'Damascus has millennia of continuous recorded urban life.',
      },
      {
        prompt: 'True or False: The Mediterranean Sea borders continents in Europe, Asia, and Africa.',
        type: 'TRUE_FALSE',
        options: ['True', 'False'],
        correctIndex: 0,
        timeLimitSec: 18,
        tip: 'True — three continents meet around the Mediterranean basin.',
      },
      {
        prompt: 'Type the capital city of Japan:',
        type: 'TYPE_ANSWER',
        options: ['Tokyo'],
        acceptedAnswers: ['Tokyo', 'tokyo'],
        correctIndex: 0,
        timeLimitSec: 20,
        tip: 'Tokyo became the capital in 1868 (replacing Kyoto).',
      },
      {
        prompt: 'Which desert covers most of northern Africa?',
        type: 'MULTIPLE_CHOICE',
        options: ['The Sahara', 'The Gobi', 'The Atacama', 'The Mojave'],
        correctIndex: 0,
        timeLimitSec: 18,
        tip: 'The Sahara spans ~9.2 million square kilometers across North Africa.',
      },
    ],
    LOGIC_RIDDLES: [
      {
        prompt: `Mind-Bender Warm-Up: ${topicLabel}`,
        type: 'SLIDE',
        options: [],
        correctIndex: 0,
        timeLimitSec: 0,
        slideLayout: 'QUOTE',
        slideAccent: 'CORAL',
        slideEmoji: '🕵️',
        slideSubtitle: 'Think laterally before locking in your answer',
        bullets: [
          'Riddles reward double meanings and everyday objects described in disguise.',
          'Verify sequence numbers carefully on logic questions.',
        ],
        tip: 'Ready to crack the clues? Press Continue!',
      },
      {
        prompt: 'Riddle: I have cities, but no houses; mountains, but no trees; and water, but no fish. What am I?',
        type: 'TYPE_ANSWER',
        options: ['map'],
        acceptedAnswers: ['map', 'a map', 'atlas'],
        correctIndex: 0,
        timeLimitSec: 25,
        tip: 'A classic wordplay riddle — a map!',
      },
      {
        prompt: 'True or False: If all Bloops are Razzies and all Razzies are Lazzies, then all Bloops are definitely Lazzies.',
        type: 'TRUE_FALSE',
        options: ['True', 'False'],
        correctIndex: 0,
        timeLimitSec: 18,
        tip: 'Transitive subset logic holds: A ⊂ B ⊂ C implies A ⊂ C.',
      },
      {
        prompt: 'You overtake the runner in 2nd place right before the finish line. What place are you in now?',
        type: 'MULTIPLE_CHOICE',
        options: ['2nd place', '1st place', '3rd place', 'Tied for 1st'],
        correctIndex: 0,
        timeLimitSec: 18,
        tip: 'Taking 2nd place puts you into 2nd — you have not passed 1st yet!',
      },
      {
        prompt: 'What comes next in the sequence: 2, 6, 12, 20, 30, __?',
        type: 'TYPE_ANSWER',
        options: ['42'],
        acceptedAnswers: ['42', 'forty-two'],
        correctIndex: 0,
        timeLimitSec: 24,
        tip: 'Differences grow by +2 each step: +4, +6, +8, +10, +12 -> 42.',
      },
    ],
    POP_CULTURE: [
      {
        prompt: `Spotlight Stage: ${topicLabel}`,
        type: 'SLIDE',
        options: [],
        correctIndex: 0,
        timeLimitSec: 0,
        slideLayout: 'SPOTLIGHT',
        slideAccent: 'CORAL',
        slideEmoji: '🎬',
        slideSubtitle: 'Cinema, music, gaming & global entertainment',
        bullets: [
          'Fast buzzer instincts count most on iconic soundtracks and records.',
          'Polls let friends vote without losing streak points.',
        ],
        tip: 'Tap Continue to jump into the show!',
      },
      {
        prompt: 'Which animated studio created "Spirited Away" and "My Neighbor Totoro"?',
        type: 'MULTIPLE_CHOICE',
        options: ['Studio Ghibli', 'Pixar', 'DreamWorks', 'Aardman'],
        correctIndex: 0,
        timeLimitSec: 18,
        tip: 'Directed by Hayao Miyazaki at Studio Ghibli.',
      },
      {
        prompt: 'True or False: A standard FIFA World Cup football match has two 45-minute halves.',
        type: 'TRUE_FALSE',
        options: ['True', 'False'],
        correctIndex: 0,
        timeLimitSec: 16,
        tip: '90 minutes of regulation play plus stoppage time.',
      },
      {
        prompt: 'How many keys are on a standard full-size modern piano?',
        type: 'TYPE_ANSWER',
        options: ['88'],
        acceptedAnswers: ['88', 'eighty-eight', 'eighty eight'],
        correctIndex: 0,
        timeLimitSec: 20,
        tip: '52 white keys + 36 black keys = 88.',
      },
      {
        prompt: 'Party Poll: Best snack while hosting game night?',
        type: 'POLL',
        options: ['Popcorn', 'Pizza Slices', 'Arabic Coffee & Dates', 'Nachos'],
        correctIndex: 0,
        timeLimitSec: 18,
        tip: 'Everyone scores participation points!',
      },
    ],
    GENERAL_KNOWLEDGE: [
      {
        prompt: `Club Arena Briefing: ${topicLabel}`,
        type: 'SLIDE',
        options: [],
        correctIndex: 0,
        timeLimitSec: 0,
        slideLayout: 'KEY_TAKEAWAY',
        slideAccent: 'INDIGO',
        slideEmoji: '🌍',
        slideSubtitle: 'Fast-paced mixed trivia across science, world facts & logic',
        bullets: [
          'Speed counts: faster locked-in answers earn up to +500 bonus points.',
          'Use True/False and Type-Answer rounds to build a streak multiplier.',
        ],
        tip: 'Press Continue to kick off Question 1!',
      },
      {
        prompt: 'True or False: Honeybees communicate flower locations to hive mates using a "waggle dance".',
        type: 'TRUE_FALSE',
        options: ['True', 'False'],
        correctIndex: 0,
        timeLimitSec: 18,
        tip: 'Karl von Frisch won a Nobel Prize for decoding the bee waggle dance.',
      },
      {
        prompt: 'Which ocean is the deepest on Earth (home to the Mariana Trench)?',
        type: 'MULTIPLE_CHOICE',
        options: ['Pacific Ocean', 'Atlantic Ocean', 'Indian Ocean', 'Arctic Ocean'],
        correctIndex: 0,
        timeLimitSec: 18,
        tip: 'Challenger Deep in the Pacific reaches ~10,900 meters deep.',
      },
      {
        prompt: 'Type the planet famous for its prominent icy ring system:',
        type: 'TYPE_ANSWER',
        options: ['Saturn'],
        acceptedAnswers: ['Saturn', 'saturn'],
        correctIndex: 0,
        timeLimitSec: 20,
        tip: 'Saturn’s rings are mostly water ice and rocky dust.',
      },
      {
        prompt: 'What natural phenomenon causes wind?',
        type: 'MULTIPLE_CHOICE',
        options: [
          'Differences in atmospheric air pressure',
          'Ocean tides pulling the sky',
          'Volcanic ash clouds only',
          'Magnetic poles flipping daily',
        ],
        correctIndex: 0,
        timeLimitSec: 20,
        tip: 'Air flows from high-pressure zones toward low-pressure zones.',
      },
      {
        prompt: 'Squad Poll: Which round type do you win most often?',
        type: 'POLL',
        options: ['Multiple Choice', 'True / False', 'Type Answer', 'Team Buzzer'],
        correctIndex: 0,
        timeLimitSec: 18,
        tip: 'Open vote — no wrong answers!',
      },
    ],
  };

  if (domain !== 'LANGUAGE_EN' && DOMAIN_POOLS[domain]) {
    return DOMAIN_POOLS[domain]!;
  }

  return [
    {
      prompt: `Studio Briefing: ${topicLabel}`,
      type: 'SLIDE',
      options: [],
      correctIndex: 0,
      timeLimitSec: 0,
      slideLayout: 'VOCAB_CARD',
      slideAccent: 'INDIGO',
      slideEmoji: '✨',
      slideSubtitle: `Essential ${cefrLevel} expressions before you race`,
      bullets: [
        '"On the same page" -> Sharing the same plan or understanding',
        '"Figure out" -> Solve or understand something clearly',
        '"Play it by ear" -> Stay flexible as plans evolve',
      ],
      slideArabicNote: 'مفتاح الفهم السريع: تأمل هذه العبارات قبل دخول جولة النقاط.',
      tip: 'Press Continue when you are ready for Question 1!',
    },
    {
      prompt: `True or False: Telling friends "Let's get on the same page" helps everyone align on ${topicLabel}.`,
      type: 'TRUE_FALSE',
      options: ['True', 'False'],
      correctIndex: 0,
      timeLimitSec: 18,
      tip: 'True! It is a friendly everyday phrase for group alignment.',
    },
    {
      prompt: `Type the missing verb: "Let's ____ out the best approach for ${topicLabel}."`,
      type: 'TYPE_ANSWER',
      options: ['figure'],
      acceptedAnswers: ['figure', 'work', 'sort'],
      correctIndex: 0,
      timeLimitSec: 24,
      tip: '"Figure out" means solve or understand step by step.',
    },
    {
      prompt: `Talking with friends about "${topicLabel}", which opener sounds most natural at ${cefrLevel}?`,
      type: 'MULTIPLE_CHOICE',
      options: [
        'By the way, what is your take on this?',
        'Yesterday table window green.',
        'Speak immediately without listening.',
        'No one likes talking about anything.',
      ],
      correctIndex: 0,
      timeLimitSec: 20,
      tip: '"What is your take on..." invites friends naturally into conversation.',
    },
    {
      prompt: `Your teammate makes a sharp point during ${topicLabel}. How can you praise them naturally?`,
      type: 'MULTIPLE_CHOICE',
      options: [
        'You hit the nail on the head!',
        'You broke the table!',
        'Put off your umbrella!',
        'Once in a green chair!',
      ],
      correctIndex: 0,
      timeLimitSec: 18,
      tip: '"Hit the nail on the head" means getting something 100% right.',
    },
    {
      prompt: `Live Poll: Which style fits ${topicLabel} best for your squad today?`,
      type: 'POLL',
      options: ['Quick Idioms', 'Real-Life Roleplay', 'Speed Trivia', 'Mystery Clues'],
      correctIndex: 0,
      timeLimitSec: 18,
      tip: 'Poll round — everyone earns participation points!',
    },
  ];
}

export function buildOfflineQuizDraft({
  prompt,
  cefrLevel = CefrLevel.B1,
  questionCount = 6,
  questionMode = 'MIXED',
  subjectDomain = 'GENERAL_KNOWLEDGE',
  difficultyLevel = 'MEDIUM',
  language = 'AUTO',
  sourceText = '',
  isStoryline = false,
}: {
  prompt: string;
  cefrLevel?: CefrLevel | string;
  questionCount?: number;
  questionMode?: QuizFormatMode;
  subjectDomain?: QuizSubjectDomain;
  difficultyLevel?: QuizDifficultySetting;
  language?: QuizOutputLanguage;
  sourceText?: string;
  isStoryline?: boolean;
}): QuizPack {
  const cleanPrompt = (prompt || '').trim() || (sourceText ? 'Study Notes Challenge' : 'World Knowledge Mix');
  const cleanNotes = (sourceText || '').trim();
  const count = Math.min(Math.max(Number(questionCount) || 6, 3), 25);
  const arabic =
    language === 'AR' ||
    (language !== 'EN' && language !== 'BILINGUAL' && isArabicText(`${cleanPrompt} ${cleanNotes}`));

  const noteFacts = cleanNotes ? extractNoteFacts(cleanNotes) : [];
  let rawPool: QuizQuestion[] = [];

  if (noteFacts.length > 0) {
    const summarySlide: QuizQuestion = {
      prompt: arabic ? `ملخص الملاحظات: ${cleanPrompt}` : `Study Notes Overview: ${cleanPrompt}`,
      type: 'SLIDE',
      options: [],
      correctIndex: 0,
      timeLimitSec: 0,
      slideLayout: 'KEY_TAKEAWAY',
      slideAccent: 'INDIGO',
      slideEmoji: '📝',
      slideSubtitle: arabic
        ? `تم استخراج ${noteFacts.length} نقاط أساسية من النص`
        : `Extracted ${noteFacts.length} key concepts from your notes`,
      bullets: noteFacts.slice(0, 4).map((f) => f.sentence.slice(0, 140)),
      tip: arabic ? 'راجع النقاط ثم اضغط متابعة!' : 'Review these highlights, then tap Continue!',
    };
    rawPool.push(summarySlide);

    const allTerms = Array.from(new Set(noteFacts.map((f) => f.answer)));
    noteFacts.forEach((fact, idx) => {
      rawPool.push({
        prompt: fact.blankedPrompt,
        type: 'TYPE_ANSWER',
        options: [fact.answer],
        acceptedAnswers: [fact.answer],
        correctIndex: 0,
        timeLimitSec: 24,
        tip: fact.sentence,
      });
      const wrongPool = allTerms.filter((t) => t.toLowerCase() !== fact.answer.toLowerCase());
      const fallbacks = arabic
        ? ['مفهوم آخر', 'خيار بديل', 'ملاحظة عامة']
        : ['Unrelated concept', 'Alternative step', 'General summary'];
      const distractors = [...wrongPool, ...fallbacks].slice(0, 3);
      rawPool.push({
        prompt: arabic
          ? `ما المصطلح المرتبط بهذه المعلومة: "${fact.definition.slice(0, 130)}"؟`
          : `Which concept matches this note: "${fact.definition.slice(0, 130)}"?`,
        type: 'MULTIPLE_CHOICE',
        options: [fact.answer, ...distractors],
        correctIndex: 0,
        timeLimitSec: 20,
        tip: fact.sentence,
      });
      if (idx % 2 === 0) {
        rawPool.push({
          prompt: `${arabic ? 'صح أم خطأ:' : 'True or False:'} ${fact.sentence}`,
          type: 'TRUE_FALSE',
          options: arabic ? ['صحيح', 'خطأ'] : ['True', 'False'],
          correctIndex: 0,
          timeLimitSec: 18,
          tip: arabic ? 'هذه العبارة مأخوذة مباشرة من ملاحظاتك.' : 'This statement matches your notes directly.',
        });
      }
    });
  } else {
    rawPool = getDomainQuestionPool(subjectDomain, cleanPrompt, arabic, String(cefrLevel));
  }

  let filteredPool = rawPool;
  if (questionMode === 'MCQ') {
    filteredPool = rawPool.filter((q) => (q.type || 'MULTIPLE_CHOICE') === 'MULTIPLE_CHOICE');
  } else if (questionMode === 'TRUE_FALSE') {
    filteredPool = rawPool.filter((q) => q.type === 'TRUE_FALSE');
  } else if (questionMode === 'TYPE_ANSWER') {
    filteredPool = rawPool.filter((q) => q.type === 'TYPE_ANSWER');
  } else if (questionMode === 'MIXED') {
    filteredPool = rawPool.filter((q) => q.type !== 'SLIDE');
  }

  if (filteredPool.length === 0) {
    filteredPool = getDomainQuestionPool(subjectDomain, cleanPrompt, arabic, String(cefrLevel));
  }

  const questions: QuizQuestion[] = [];
  if (isStoryline && !filteredPool.some((q) => q.type === 'SLIDE')) {
    questions.push({
      prompt: arabic ? `مقدمة القصة: ${cleanPrompt}` : `Story Chapter 1: ${cleanPrompt}`,
      type: 'SLIDE',
      options: [],
      correctIndex: 0,
      timeLimitSec: 0,
      slideLayout: 'SPOTLIGHT',
      slideAccent: 'AMBER',
      slideEmoji: '📖',
      slideSubtitle: arabic
        ? 'اقرأ مشهد القصة بدقة قبل بدء الأسئلة'
        : 'Read the opening story briefing before answering the next question',
      bullets: arabic
        ? ['تابع تسلسل الأحداث خطوة بخطوة', 'اضغط (أنهيت القراءة) عند الجاهزية للمتابعة']
        : ['Follow every clue in chapter order', 'Tap Finished Reading when your squad is ready'],
      slideArabicNote: arabic
        ? 'تسلسل الأسئلة محفوظ ليتطابق مع مسار القصة.'
        : 'تسلسل الأسئلة محفوظ ليتطابق مع مسار القصة.',
      tip: arabic ? 'اضغط أنهيت القراءة للانتقال!' : 'Press Finished Reading to continue!',
    });
  }
  const targetRemaining = Math.max(1, count - questions.length);
  for (let i = 0; i < targetRemaining; i++) {
    questions.push({ ...filteredPool[i % filteredPool.length] });
  }

  return {
    id: `draft_${Date.now()}`,
    title: cleanPrompt.slice(0, 56),
    topic: cleanPrompt.slice(0, 36),
    subjectDomain,
    cefrLevel,
    difficulty: difficultyLevel,
    language: arabic ? 'AR' : 'EN',
    ...(isStoryline ? { isStoryline: true } : {}),
    customPrompt: cleanPrompt,
    questions,
    source: noteFacts.length > 0 ? 'NOTES' : 'OFFLINE',
    isOfflineFallback: noteFacts.length === 0,
    createdAtMs: Date.now(),
  };
}

export async function checkAiHealth(): Promise<{ ok: boolean; aiConfigured: boolean }> {
  try {
    const res = await fetch('/api/health');
    if (!res.ok) return { ok: false, aiConfigured: false };
    const data = await res.json();
    return {
      ok: Boolean(data?.ok),
      aiConfigured: Boolean(data?.aiConfigured),
    };
  } catch {
    return { ok: false, aiConfigured: false };
  }
}

export function evaluateSpeechDeterministically(expected: string, spoken: string): SpeechEvaluationResult {
  const norm = (s: string) =>
    String(s || '')
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter(Boolean);

  const targetTokens = norm(expected);
  const spokenTokens = norm(spoken);
  if (!spokenTokens.length) {
    return {
      score: 0,
      summary: 'No spoken words detected yet.',
      clarityFeedback: 'Speak aloud near your microphone or type your sentence above.',
      naturalnessFeedback: 'Aim for steady pacing and clear pauses between phrases.',
      practiceTip: 'Listen once with the speaker button, then shadow the sentence out loud.',
    };
  }

  const spokenSet = new Set(spokenTokens);
  const matched = targetTokens.filter((t) => spokenSet.has(t)).length;
  const accuracyPct = targetTokens.length
    ? Math.min(100, Math.round((matched / targetTokens.length) * 100))
    : 75;

  return {
    score: accuracyPct,
    summary:
      accuracyPct >= 85
        ? 'Crisp delivery! Nearly every key word landed accurately.'
        : accuracyPct >= 60
        ? 'Good flow! A few target words can be pronounced more clearly.'
        : 'Nice start! Try slowing down slightly on each stressed word.',
    clarityFeedback: `${matched} of ${targetTokens.length} target words matched (${accuracyPct}%).`,
    naturalnessFeedback:
      accuracyPct >= 80
        ? 'Smooth conversational rhythm.'
        : 'Practice linking phrases smoothly without rushing.',
    practiceTip:
      accuracyPct >= 85
        ? 'Try delivering the same line again with expressive tone or a plot twist!'
        : `Shadow-read "${expected}" slowly once, then try at normal speed.`,
  };
}

export const aiService = {
  async generateQuiz({
    prompt,
    subjectDomain = 'GENERAL_KNOWLEDGE',
    difficultyLevel = 'MEDIUM',
    cefrLevel = CefrLevel.B1,
    language = 'AUTO',
    questionCount = 6,
    questionMode = 'SLIDES_AND_QUIZ',
    sourceText = '',
    customPrompt = '',
    isStoryline = false,
  }: {
    prompt: string;
    subjectDomain?: QuizSubjectDomain;
    difficultyLevel?: QuizDifficultySetting;
    cefrLevel?: CefrLevel | string;
    language?: QuizOutputLanguage;
    questionCount?: number;
    questionMode?: QuizFormatMode;
    sourceText?: string;
    customPrompt?: string;
    isStoryline?: boolean;
  }): Promise<QuizPack> {
    const cleanPrompt = (prompt || '').trim();
    const cleanNotes = (sourceText || '').trim();
    if (!cleanPrompt && !cleanNotes) {
      throw new AiGenerationError('Enter a quiz topic or paste study notes first.', 400, 'INVALID_INPUT');
    }

    let res: Response;
    try {
      res = await fetch('/api/ai/quiz', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: cleanPrompt,
          topic: (cleanPrompt || 'Study Notes').slice(0, 80),
          subjectDomain,
          difficultyLevel,
          language,
          cefrLevel,
          questionCount,
          questionMode: isStoryline ? 'SLIDES_AND_QUIZ' : questionMode,
          sourceText: cleanNotes,
          customPrompt: isStoryline
            ? `${customPrompt ? `${customPrompt} ` : ''}Format as a sequential storyline mystery/narrative with SLIDE chapter cards followed by clues and questions.`
            : customPrompt,
        }),
      });
    } catch {
      throw new AiGenerationError(
        'Could not reach the quiz generator server. Check your connection or build locally from Topic / Study Notes.',
        0,
        'NETWORK_ERROR'
      );
    }

    const payload = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new AiGenerationError(
        String(payload?.error || `AI request failed (${res.status}).`),
        res.status,
        String(payload?.code || 'AI_REQUEST_FAILED')
      );
    }

    if (!Array.isArray(payload?.questions) || payload.questions.length === 0) {
      throw new AiGenerationError(
        'The AI returned an empty quiz deck. Try rephrasing your topic.',
        502,
        'EMPTY_AI_RESPONSE'
      );
    }

    return {
      id: `ai_quiz_${Date.now()}`,
      title: String(payload.title || cleanPrompt || 'AI Quiz Deck').slice(0, 75),
      topic: String(payload.topic || cleanPrompt || 'General').slice(0, 40),
      subjectDomain: payload.subjectDomain || subjectDomain,
      cefrLevel: payload.cefrLevel || cefrLevel,
      difficulty: payload.difficulty || difficultyLevel,
      language:
        payload.language === 'AR' || (language === 'AR' || (language === 'AUTO' && isArabicText(cleanPrompt)))
          ? 'AR'
          : 'EN',
      ...(isStoryline ? { isStoryline: true } : {}),
      customPrompt: cleanPrompt || cleanNotes.slice(0, 120),
      questions: payload.questions.slice(0, 60),
      source: 'AI',
      createdAtMs: Date.now(),
    };
  },

  async generateRoleplay({
    topic,
    cefrLevel = CefrLevel.B1,
    tone = 'Friendly',
  }: {
    topic: string;
    cefrLevel?: CefrLevel | string;
    tone?: string;
  }): Promise<RoleplayScenario> {
    const cleanTopic = (topic || '').trim() || 'Café & Bakery Order';
    try {
      const res = await fetch('/api/ai/roleplay', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ topic: cleanTopic, cefrLevel, tone }),
      });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data?.lines) && data.lines.length > 0) {
          return {
            id: `ai_rp_${Date.now()}`,
            title: String(data.title || cleanTopic).slice(0, 80),
            setting: String(data.setting || `${cleanTopic} (${tone})`),
            cefrLevel: data.cefrLevel || cefrLevel,
            roleAName: String(data.roleAName || 'Speaker A'),
            roleBName: String(data.roleBName || 'Speaker B'),
            goal: String(data.goal || 'Practice natural turn-taking and idioms.'),
            source: 'AI',
            lines: data.lines,
            plotTwists: Array.isArray(data.plotTwists) ? data.plotTwists : [],
            createdAtMs: Date.now(),
          };
        }
      }
    } catch {
      // Fallback smoothly to offline generator
    }
    return {
      ...OfflineRoleplayGenerator.generate(cleanTopic, cefrLevel, tone),
      isOfflineFallback: true,
    };
  },

  async evaluateSpeech({
    expected,
    spoken,
    cefrLevel = CefrLevel.B1,
  }: {
    expected: string;
    spoken: string;
    cefrLevel?: CefrLevel | string;
  }): Promise<SpeechEvaluationApiResult> {
    try {
      const res = await fetch('/api/ai/evaluate-speech', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ expected, spoken, cefrLevel }),
      });
      if (res.ok) {
        const data = await res.json();
        const accuracy = Number(data?.accuracyPct);
        if (Number.isFinite(accuracy)) {
          return {
            score: Math.min(100, Math.max(0, Math.round(accuracy))),
            summary: String(data.feedback || 'Nice spoken attempt!'),
            clarityFeedback: `Matched ${Math.round(accuracy)}% of target words cleanly.`,
            naturalnessFeedback: accuracy >= 80 ? 'Natural pacing and clear stress.' : 'Keep steady pacing between phrases.',
            practiceTip: String(data.tip || 'Replay the prompt and shadow the rhythm once more.'),
            isOfflineFallback: false,
          };
        }
      }
    } catch {
      // Fallback to deterministic local evaluation
    }
    return {
      ...evaluateSpeechDeterministically(expected, spoken),
      isOfflineFallback: true,
    };
  },
};
