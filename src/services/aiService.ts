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
    const tabMatch = sentence.match(/^([^\t;]{2,48})\s*(?:\t|;)\s*(.{6,})$/);
    if (colonMatch || tabMatch) {
      const m = (colonMatch || tabMatch)!;
      const term = m[1].trim();
      const definition = m[2].trim();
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
  return facts.slice(0, 30);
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
        prompt: 'صح أم خطأ: يدور كوكب الأرض حول الشمس مرة كل ٣٦٥ يوماً وربع تقريباً.',
        type: 'TRUE_FALSE',
        options: ['صحيح', 'خطأ'],
        correctIndex: 0,
        timeLimitSec: 18,
        tip: 'بسبب هذا الربع الإضافي نحصل على سنة كبيسة كل 4 سنوات.',
      },
      {
        prompt: 'أي غاز يُشكّل النسبة الأكبر من الغلاف الجوي لكوكب الأرض؟',
        type: 'MULTIPLE_CHOICE',
        options: ['النيتروجين (~78%)', 'الأكسجين (~78%)', 'الهيدروجين (~50%)', 'ثاني أكسيد الكربون'],
        correctIndex: 0,
        timeLimitSec: 20,
        tip: 'النيتروجين يمثل نحو 78% يليه الأكسجين بنحو 21%.',
      },
      {
        prompt: 'اكتب اسم أضخم كوكب في المجموعة الشمسية:',
        type: 'TYPE_ANSWER',
        options: ['المشتري'],
        acceptedAnswers: ['المشتري', 'مشتري', 'jupiter'],
        correctIndex: 0,
        timeLimitSec: 24,
        tip: 'المشتري هو أكبر كواكب المجموعة الشمسية على الإطلاق.',
      },
      {
        prompt: 'صح أم خطأ: ينعكس الضوء من القمر لأنه يولّد طاقته النووية بنفسه مثل الشمس.',
        type: 'TRUE_FALSE',
        options: ['صحيح', 'خطأ'],
        correctIndex: 1,
        timeLimitSec: 18,
        tip: 'خطأ — القمر جسم معتم يعكس ضوء الشمس الساقط عليه.',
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
      {
        prompt: 'كم حرفاً في اللغة العربية الفصحى؟',
        type: 'TYPE_ANSWER',
        options: ['28'],
        acceptedAnswers: ['28', '٢٨', 'ثمانية وعشرون', 'ثمانية وعشرين'],
        correctIndex: 0,
        timeLimitSec: 20,
        tip: 'تتكون الأبجدية العربية من 28 حرفاً أساسياً.',
      },
      {
        prompt: 'ما أسرع حيوان بري على وجه الأرض في المسافات القصيرة؟',
        type: 'MULTIPLE_CHOICE',
        options: ['الفهد (الشيتا)', 'الغزال', 'الأسد', 'الذئب'],
        correctIndex: 0,
        timeLimitSec: 18,
        tip: 'تصل سرعة الفهد إلى أكثر من 100 كم/ساعة خلال ثوانٍ.',
      },
      {
        prompt: 'صح أم خطأ: نهر النيل هو أطول أنهار قارة أفريقيا.',
        type: 'TRUE_FALSE',
        options: ['صحيح', 'خطأ'],
        correctIndex: 0,
        timeLimitSec: 18,
        tip: 'يمتد نهر النيل لأكثر من 6650 كيلومتراً عبر شرق وشمال أفريقيا.',
      },
      {
        prompt: 'ما جمع كلمة "مفتاح" في اللغة العربية الفصحى؟',
        type: 'TYPE_ANSWER',
        options: ['مفاتيح'],
        acceptedAnswers: ['مفاتيح', 'المفاتيح'],
        correctIndex: 0,
        timeLimitSec: 20,
        tip: 'صيغة منتهى الجموع لكلمة مفتاح هي مفاتيح.',
      },
      {
        prompt: 'من مؤلف كتاب "المقدمة" الشهير في علم الاجتماع والتاريخ؟',
        type: 'MULTIPLE_CHOICE',
        options: ['ابن خلدون', 'ابن سينا', 'الجاحظ', 'الفارابي'],
        correctIndex: 0,
        timeLimitSec: 20,
        tip: 'أسس عبد الرحمن بن خلدون علم العمران البشري في مقدمته.',
      },
      {
        prompt: 'بطاقة تفكير: استراتيجية الإجابة السريعة',
        type: 'SLIDE',
        options: [],
        correctIndex: 0,
        timeLimitSec: 0,
        slideLayout: 'SPOTLIGHT',
        slideAccent: 'AMBER',
        slideEmoji: '⚡',
        slideSubtitle: 'كيف ترفع نقاط السلسلة الذهبية؟',
        bullets: [
          'اقرأ الجملة كاملة قبل اختيار الإجابة حتى لا تقع في فخ النفي.',
          'الإجابات المتتالية الصحيحة تضاعف نقاط السرعة تلقائياً.',
        ],
        tip: 'استعد للنصف الثاني من التحدي!',
      },
      {
        prompt: 'صح أم خطأ: يغلي الماء النقي عند مستوى سطح البحر عند درجة حرارة 80 مئوية.',
        type: 'TRUE_FALSE',
        options: ['صحيح', 'خطأ'],
        correctIndex: 1,
        timeLimitSec: 18,
        tip: 'خطأ — يغلي الماء النقي عند سطح البحر عند 100 درجة مئوية.',
      },
      {
        prompt: 'أي مدينة عربية عُرفت تاريخياً بلقب "مدينة الياسمين" ومن أقدم عواصم العالم المأهولة؟',
        type: 'MULTIPLE_CHOICE',
        options: ['دمشق', 'فاس', 'مسقط', 'المنامة'],
        correctIndex: 0,
        timeLimitSec: 20,
        tip: 'دمشق عاصمة مأهولة منذ آلاف السنين وتشتهر بالياسمين الدمشقي.',
      },
      {
        prompt: 'اكتب مرادف كلمة "شجاع" باللغة العربية:',
        type: 'TYPE_ANSWER',
        options: ['جريء'],
        acceptedAnswers: ['جريء', 'باسل', 'مقدام', 'جسور', 'بطل'],
        correctIndex: 0,
        timeLimitSec: 22,
        tip: 'باسل، مقدام، وجريء كلها مرادفات دقيقة لكلمة شجاع.',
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
        prompt: 'True or False: Light takes roughly 8 seconds to travel from the Sun to Earth.',
        type: 'TRUE_FALSE',
        options: ['True', 'False'],
        correctIndex: 1,
        timeLimitSec: 18,
        tip: 'False — sunlight takes about 8 minutes and 20 seconds to reach Earth.',
      },
      {
        prompt: 'What powerhouse organelle generates ATP inside eukaryotic cells?',
        type: 'TYPE_ANSWER',
        options: ['Mitochondria'],
        acceptedAnswers: ['Mitochondria', 'mitochondrion', 'mitochondria'],
        correctIndex: 0,
        timeLimitSec: 22,
        tip: 'Mitochondria convert nutrients into usable cellular ATP energy.',
      },
      {
        prompt: 'Which planet rotates on its side at an axial tilt of nearly 98 degrees?',
        type: 'MULTIPLE_CHOICE',
        options: ['Uranus', 'Mars', 'Mercury', 'Venus'],
        correctIndex: 0,
        timeLimitSec: 20,
        tip: 'Uranus essentially rolls around the Sun on its side.',
      },
      {
        prompt: 'Which subatomic particle carries a negative electrical charge?',
        type: 'MULTIPLE_CHOICE',
        options: ['Electron', 'Proton', 'Neutron', 'Positron'],
        correctIndex: 0,
        timeLimitSec: 18,
        tip: 'Electrons carry a -1 charge, protons +1, and neutrons 0.',
      },
      {
        prompt: 'True or False: DNA molecules adopt a double-helix structure.',
        type: 'TRUE_FALSE',
        options: ['True', 'False'],
        correctIndex: 0,
        timeLimitSec: 16,
        tip: 'Two complementary strands twist around each other in a double helix.',
      },
      {
        prompt: 'Type the chemical symbol for Gold on the periodic table:',
        type: 'TYPE_ANSWER',
        options: ['Au'],
        acceptedAnswers: ['Au', 'au'],
        correctIndex: 0,
        timeLimitSec: 20,
        tip: 'Au comes from the Latin word "aurum" meaning shining dawn.',
      },
      {
        prompt: 'What SI unit measures electrical resistance?',
        type: 'MULTIPLE_CHOICE',
        options: ['Ohm', 'Watt', 'Volt', 'Ampere'],
        correctIndex: 0,
        timeLimitSec: 18,
        tip: 'Ohm (Ω) measures resistance; Volt measures potential difference.',
      },
      {
        prompt: 'True or False: Viruses can replicate independently on bare glass without any host cell.',
        type: 'TRUE_FALSE',
        options: ['True', 'False'],
        correctIndex: 1,
        timeLimitSec: 18,
        tip: 'False — viruses require a living host cell’s machinery to reproduce.',
      },
      {
        prompt: 'Type the name of the force that keeps planets in orbit around stars:',
        type: 'TYPE_ANSWER',
        options: ['Gravity'],
        acceptedAnswers: ['gravity', 'gravitation'],
        correctIndex: 0,
        timeLimitSec: 18,
        tip: 'Gravitational attraction pulls orbiting bodies toward the center of mass.',
      },
      {
        prompt: 'Science Spotlight: Energy & Scale',
        type: 'SLIDE',
        options: [],
        correctIndex: 0,
        timeLimitSec: 0,
        slideLayout: 'SPOTLIGHT',
        slideAccent: 'INDIGO',
        slideEmoji: '🚀',
        slideSubtitle: 'Watch orders of magnitude & physical constants',
        bullets: [
          'Speed of light in a vacuum is ~299,792 km/s.',
          'Solid < liquid < gas spacing drives heat conduction and sound velocity.',
        ],
        tip: 'Keep your combo streak going!',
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
        prompt: 'True or False: In JavaScript, `typeof null` evaluates to `"null"`.',
        type: 'TRUE_FALSE',
        options: ['True', 'False'],
        correctIndex: 1,
        timeLimitSec: 18,
        tip: 'False — due to a famous legacy quirk since JS 1.0, `typeof null` returns `"object"`.',
      },
      {
        prompt: 'What is the only even prime number?',
        type: 'TYPE_ANSWER',
        options: ['2'],
        acceptedAnswers: ['2', 'two'],
        correctIndex: 0,
        timeLimitSec: 16,
        tip: 'Every other even number is divisible by 2.',
      },
      {
        prompt: 'Which SQL clause filters groups AFTER `GROUP BY` aggregation?',
        type: 'MULTIPLE_CHOICE',
        options: ['HAVING', 'WHERE', 'ORDER BY', 'DISTINCT'],
        correctIndex: 0,
        timeLimitSec: 20,
        tip: '`WHERE` filters raw rows before grouping; `HAVING` filters aggregated groups.',
      },
      {
        prompt: 'How many bits make up one byte?',
        type: 'TYPE_ANSWER',
        options: ['8'],
        acceptedAnswers: ['8', 'eight'],
        correctIndex: 0,
        timeLimitSec: 16,
        tip: 'A byte contains 8 bits (256 possible values).',
      },
      {
        prompt: 'Which graph traversal explores neighbors level-by-level using a queue?',
        type: 'MULTIPLE_CHOICE',
        options: ['Breadth-First Search (BFS)', 'Depth-First Search (DFS)', 'QuickSort', 'Topological Stack'],
        correctIndex: 0,
        timeLimitSec: 20,
        tip: 'BFS expands layer by layer using a FIFO queue.',
      },
      {
        prompt: 'True or False: The sum of interior angles inside any flat triangle equals 180 degrees.',
        type: 'TRUE_FALSE',
        options: ['True', 'False'],
        correctIndex: 0,
        timeLimitSec: 16,
        tip: 'In Euclidean geometry, a triangle’s angles always total 180°.',
      },
      {
        prompt: 'In Git, which command creates and switches to a new branch in one modern command?',
        type: 'MULTIPLE_CHOICE',
        options: ['git switch -c feat', 'git merge --abort', 'git clean -fd', 'git stash pop'],
        correctIndex: 0,
        timeLimitSec: 20,
        tip: '`git switch -c <branch>` (or `git checkout -b`) creates and checks out the branch.',
      },
      {
        prompt: 'Type the decimal value of the binary number 1010:',
        type: 'TYPE_ANSWER',
        options: ['10'],
        acceptedAnswers: ['10', 'ten'],
        correctIndex: 0,
        timeLimitSec: 20,
        tip: '8 + 0 + 2 + 0 = 10.',
      },
      {
        prompt: 'True or False: HTTPS uses TLS/SSL encryption to protect traffic over the network.',
        type: 'TRUE_FALSE',
        options: ['True', 'False'],
        correctIndex: 0,
        timeLimitSec: 16,
        tip: 'TLS encrypts payloads and verifies server identity.',
      },
      {
        prompt: 'Speed Code Check: Big-O & Data Structures',
        type: 'SLIDE',
        options: [],
        correctIndex: 0,
        timeLimitSec: 0,
        slideLayout: 'KEY_TAKEAWAY',
        slideAccent: 'MINT',
        slideEmoji: '⚡',
        slideSubtitle: 'Average-case lookups & complexity intuition',
        bullets: [
          'Hash map lookup averages O(1); balanced tree lookup averages O(log n).',
          'Watch edge cases around empty inputs, off-by-one bounds, and base conversions.',
        ],
        tip: 'Keep pushing your streak!',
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
      {
        prompt: 'True or False: Australia is both the smallest continent and larger in land area than Brazil.',
        type: 'TRUE_FALSE',
        options: ['True', 'False'],
        correctIndex: 1,
        timeLimitSec: 20,
        tip: 'False — Brazil (~8.5M km²) is larger in land area than Australia (~7.7M km²).',
      },
      {
        prompt: 'Which mountain range separates Europe and Asia through western Russia?',
        type: 'MULTIPLE_CHOICE',
        options: ['Ural Mountains', 'Andes', 'Alps', 'Appalachians'],
        correctIndex: 0,
        timeLimitSec: 20,
        tip: 'The Urals run north-to-south as the traditional geographic divide.',
      },
      {
        prompt: 'Type the name of the ancient civilization that built Machu Picchu in the Andes:',
        type: 'TYPE_ANSWER',
        options: ['Inca'],
        acceptedAnswers: ['Inca', 'Incan', 'Incas'],
        correctIndex: 0,
        timeLimitSec: 22,
        tip: 'Machu Picchu was a 15th-century citadel of the Inca Empire.',
      },
      {
        prompt: 'Which river carries the largest volume of water by discharge on Earth?',
        type: 'MULTIPLE_CHOICE',
        options: ['Amazon River', 'Nile River', 'Danube River', 'Mississippi River'],
        correctIndex: 0,
        timeLimitSec: 18,
        tip: 'The Amazon accounts for about a fifth of all river flow entering the oceans.',
      },
      {
        prompt: 'True or False: The Gutenberg movable-type printing press appeared in Europe during the 15th century.',
        type: 'TRUE_FALSE',
        options: ['True', 'False'],
        correctIndex: 0,
        timeLimitSec: 18,
        tip: 'Johannes Gutenberg introduced movable type in Mainz around the 1440s.',
      },
      {
        prompt: 'Type the capital city of Egypt:',
        type: 'TYPE_ANSWER',
        options: ['Cairo'],
        acceptedAnswers: ['Cairo', 'cairo', 'Al-Qahirah'],
        correctIndex: 0,
        timeLimitSec: 18,
        tip: 'Cairo sits beside the Nile Delta.',
      },
      {
        prompt: 'Which strait connects the Atlantic Ocean to the Mediterranean Sea?',
        type: 'MULTIPLE_CHOICE',
        options: ['Strait of Gibraltar', 'Bering Strait', 'Strait of Malacca', 'Bosporus Strait'],
        correctIndex: 0,
        timeLimitSec: 20,
        tip: 'The Strait of Gibraltar lies between southern Spain and northern Morocco.',
      },
      {
        prompt: 'True or False: Iceland sits entirely inside the Southern Hemisphere.',
        type: 'TRUE_FALSE',
        options: ['True', 'False'],
        correctIndex: 1,
        timeLimitSec: 16,
        tip: 'False — Iceland lies just south of the Arctic Circle in the Northern Hemisphere.',
      },
      {
        prompt: 'Atlas Spotlight: Trade Routes & Capitals',
        type: 'SLIDE',
        options: [],
        correctIndex: 0,
        timeLimitSec: 0,
        slideLayout: 'KEY_TAKEAWAY',
        slideAccent: 'INDIGO',
        slideEmoji: '🧭',
        slideSubtitle: 'Distinguish iconic cities from national capitals',
        bullets: [
          'Reminder: Canberra is Australia’s capital (not Sydney), Ottawa is Canada’s (not Toronto).',
          'Watch strait locations connecting major seas and trade corridors.',
        ],
        tip: 'Continue for the next history round!',
      },
      {
        prompt: 'Type the capital city of Canada:',
        type: 'TYPE_ANSWER',
        options: ['Ottawa'],
        acceptedAnswers: ['Ottawa', 'ottawa'],
        correctIndex: 0,
        timeLimitSec: 18,
        tip: 'Ottawa sits in Ontario along the Ottawa River.',
      },
      {
        prompt: 'Explorer Poll: Which historic wonder would you visit first?',
        type: 'POLL',
        options: ['Petra (Jordan)', 'Pyramids of Giza', 'Kyoto Temples', 'Machu Picchu'],
        correctIndex: 0,
        timeLimitSec: 18,
        tip: 'Open poll — everyone earns participation points!',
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
      {
        prompt: 'True or False: A pound of iron weighs significantly more than a pound of feathers.',
        type: 'TRUE_FALSE',
        options: ['True', 'False'],
        correctIndex: 1,
        timeLimitSec: 16,
        tip: 'False — both weigh exactly one pound!',
      },
      {
        prompt: 'Riddle: What gets wetter the more it dries?',
        type: 'TYPE_ANSWER',
        options: ['towel'],
        acceptedAnswers: ['towel', 'a towel'],
        correctIndex: 0,
        timeLimitSec: 22,
        tip: 'A towel absorbs water as it dries things.',
      },
      {
        prompt: 'If 5 machines take 5 minutes to build 5 widgets, how long do 100 machines take to build 100 widgets?',
        type: 'MULTIPLE_CHOICE',
        options: ['5 minutes', '100 minutes', '20 minutes', '1 minute'],
        correctIndex: 0,
        timeLimitSec: 20,
        tip: 'Each machine builds 1 widget in 5 minutes, so 100 machines in parallel still take 5 minutes.',
      },
      {
        prompt: 'What comes next in the Fibonacci sequence: 1, 1, 2, 3, 5, 8, 13, __?',
        type: 'TYPE_ANSWER',
        options: ['21'],
        acceptedAnswers: ['21', 'twenty-one', 'twenty one'],
        correctIndex: 0,
        timeLimitSec: 20,
        tip: '8 + 13 = 21.',
      },
      {
        prompt: 'A farmer has 17 sheep. All but 9 run away. How many sheep remain with the farmer?',
        type: 'MULTIPLE_CHOICE',
        options: ['9', '8', '17', '0'],
        correctIndex: 0,
        timeLimitSec: 18,
        tip: '"All but 9" means 9 stayed behind!',
      },
      {
        prompt: 'True or False: If "Some A are B" and "No B are C", it logically follows that "No A are C".',
        type: 'TRUE_FALSE',
        options: ['True', 'False'],
        correctIndex: 1,
        timeLimitSec: 20,
        tip: 'False — other A items outside B might still be C.',
      },
      {
        prompt: 'Riddle: What has hands and a face, yet cannot clap or smile?',
        type: 'MULTIPLE_CHOICE',
        options: ['A clock', 'A mirror', 'A teapot', 'A compass'],
        correctIndex: 0,
        timeLimitSec: 18,
        tip: 'A clock has hour/minute hands and a dial face.',
      },
      {
        prompt: 'Logic Tip: Spot False Premises Fast',
        type: 'SLIDE',
        options: [],
        correctIndex: 0,
        timeLimitSec: 0,
        slideLayout: 'KEY_TAKEAWAY',
        slideAccent: 'INDIGO',
        slideEmoji: '🧠',
        slideSubtitle: 'Read the wording literally before computing',
        bullets: [
          'Check for phrases like "all but", parallel rates, and unit tricks.',
          'Look at differences between consecutive terms in number puzzles.',
        ],
        tip: 'Press Continue to finish strong!',
      },
      {
        prompt: 'Which month in a leap year has 29 days?',
        type: 'MULTIPLE_CHOICE',
        options: ['February (and technically all 12 have at least 28)', 'April', 'September', 'November'],
        correctIndex: 0,
        timeLimitSec: 18,
        tip: 'February gains the 29th day every leap year.',
      },
      {
        prompt: 'True or False: The day after tomorrow’s yesterday is tomorrow.',
        type: 'TRUE_FALSE',
        options: ['True', 'False'],
        correctIndex: 0,
        timeLimitSec: 20,
        tip: 'Day after tomorrow (+2) -> yesterday (-1) = +1 (tomorrow)!',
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
      {
        prompt: 'In chess, how many total squares are on a standard board?',
        type: 'TYPE_ANSWER',
        options: ['64'],
        acceptedAnswers: ['64', 'sixty-four', 'sixty four'],
        correctIndex: 0,
        timeLimitSec: 16,
        tip: 'An 8 × 8 grid equals 64 alternating light and dark squares.',
      },
      {
        prompt: 'True or False: In basketball, a free throw counts for 2 points.',
        type: 'TRUE_FALSE',
        options: ['True', 'False'],
        correctIndex: 1,
        timeLimitSec: 16,
        tip: 'False — each free throw counts for 1 point.',
      },
      {
        prompt: 'Which fictional detective famously lives at 221B Baker Street in London?',
        type: 'MULTIPLE_CHOICE',
        options: ['Sherlock Holmes', 'Hercule Poirot', 'Nancy Drew', 'Arsène Lupin'],
        correctIndex: 0,
        timeLimitSec: 18,
        tip: 'Created by Sir Arthur Conan Doyle.',
      },
      {
        prompt: 'How many strings does a standard Spanish acoustic guitar have?',
        type: 'TYPE_ANSWER',
        options: ['6'],
        acceptedAnswers: ['6', 'six'],
        correctIndex: 0,
        timeLimitSec: 16,
        tip: 'Standard tuning from low to high is E-A-D-G-B-E.',
      },
      {
        prompt: 'Which video game franchise features Creepers, Redstone, and the Nether?',
        type: 'MULTIPLE_CHOICE',
        options: ['Minecraft', 'Terraria', 'Roblox', 'Fortnite'],
        correctIndex: 0,
        timeLimitSec: 16,
        tip: 'Minecraft launched publicly in 2009 and became the best-selling game ever.',
      },
      {
        prompt: 'True or False: The Olympic Games flag has five interlocking colored rings.',
        type: 'TRUE_FALSE',
        options: ['True', 'False'],
        correctIndex: 0,
        timeLimitSec: 16,
        tip: 'Blue, yellow, black, green, and red on a white field.',
      },
      {
        prompt: 'Which musical instrument uses a sliding U-shaped tube to change pitch?',
        type: 'MULTIPLE_CHOICE',
        options: ['Trombone', 'Clarinet', 'Oboe', 'French Horn'],
        correctIndex: 0,
        timeLimitSec: 18,
        tip: 'Most brass instruments use valves, whereas the trombone uses a hand slide.',
      },
      {
        prompt: 'Type the name of the fictional metal used to make Captain America’s shield:',
        type: 'TYPE_ANSWER',
        options: ['Vibranium'],
        acceptedAnswers: ['Vibranium', 'vibranium'],
        correctIndex: 0,
        timeLimitSec: 20,
        tip: 'Wakanda’s vibration-absorbing Vibranium!',
      },
      {
        prompt: 'Stage Intermission: Fast Buzzer Bonus',
        type: 'SLIDE',
        options: [],
        correctIndex: 0,
        timeLimitSec: 0,
        slideLayout: 'SPOTLIGHT',
        slideAccent: 'AMBER',
        slideEmoji: '🏆',
        slideSubtitle: 'Pop culture speed clues ahead',
        bullets: [
          'Combine film, gaming, sports, and music trivia for maximum streak points.',
        ],
        tip: 'Hit Continue to play on!',
      },
      {
        prompt: 'True or False: Beethoven composed his Ninth Symphony after becoming profoundly deaf.',
        type: 'TRUE_FALSE',
        options: ['True', 'False'],
        correctIndex: 0,
        timeLimitSec: 18,
        tip: 'Beethoven premiered Symphony No. 9 ("Ode to Joy") in 1824 while deaf.',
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
        prompt: 'True or False: Penguins live naturally at both the North Pole and the South Pole.',
        type: 'TRUE_FALSE',
        options: ['True', 'False'],
        correctIndex: 1,
        timeLimitSec: 18,
        tip: 'False — penguins live naturally only in the Southern Hemisphere (plus the Galápagos near the equator).',
      },
      {
        prompt: 'Which mammal is capable of sustained true powered flight?',
        type: 'MULTIPLE_CHOICE',
        options: ['Bat', 'Flying Squirrel', 'Sugar Glider', 'Colugo'],
        correctIndex: 0,
        timeLimitSec: 18,
        tip: 'Bats are the only mammals capable of sustained powered flight (others only glide).',
      },
      {
        prompt: 'How many degrees make up a full circle?',
        type: 'TYPE_ANSWER',
        options: ['360'],
        acceptedAnswers: ['360', 'three hundred sixty', 'three hundred and sixty'],
        correctIndex: 0,
        timeLimitSec: 16,
        tip: 'A circle divides into 360 degrees.',
      },
      {
        prompt: 'Which vitamin does human skin synthesize naturally when exposed to sunlight?',
        type: 'MULTIPLE_CHOICE',
        options: ['Vitamin D', 'Vitamin C', 'Vitamin B12', 'Vitamin K'],
        correctIndex: 0,
        timeLimitSec: 18,
        tip: 'UVB rays convert precursors in skin into Vitamin D3.',
      },
      {
        prompt: 'True or False: Water expands slightly when it freezes into solid ice.',
        type: 'TRUE_FALSE',
        options: ['True', 'False'],
        correctIndex: 0,
        timeLimitSec: 16,
        tip: 'Ice’s hexagonal crystal lattice is less dense than liquid water, which is why ice floats.',
      },
      {
        prompt: 'Type the largest organ on the outside of the human body:',
        type: 'TYPE_ANSWER',
        options: ['Skin'],
        acceptedAnswers: ['Skin', 'the skin'],
        correctIndex: 0,
        timeLimitSec: 18,
        tip: 'The skin makes up roughly 15% of an adult’s total body weight.',
      },
      {
        prompt: 'Which metallic element is liquid at standard room temperature?',
        type: 'MULTIPLE_CHOICE',
        options: ['Mercury', 'Aluminum', 'Titanium', 'Zinc'],
        correctIndex: 0,
        timeLimitSec: 18,
        tip: 'Mercury melts at -38.8°C, making it liquid at room temperature.',
      },
      {
        prompt: 'True or False: Mount Kilimanjaro is the highest mountain peak in South America.',
        type: 'TRUE_FALSE',
        options: ['True', 'False'],
        correctIndex: 1,
        timeLimitSec: 18,
        tip: 'False — Mount Kilimanjaro is in Tanzania (Africa); Aconcagua is South America’s highest peak.',
      },
      {
        prompt: 'Type the name of the longest bone in the human body (thigh bone):',
        type: 'TYPE_ANSWER',
        options: ['Femur'],
        acceptedAnswers: ['Femur', 'femur', 'thigh bone'],
        correctIndex: 0,
        timeLimitSec: 20,
        tip: 'The femur runs from the hip to the knee.',
      },
      {
        prompt: 'Halftime Briefing: Keep Your Streak Alive',
        type: 'SLIDE',
        options: [],
        correctIndex: 0,
        timeLimitSec: 0,
        slideLayout: 'SPOTLIGHT',
        slideAccent: 'MINT',
        slideEmoji: '⚡',
        slideSubtitle: 'Sharp accuracy beats rushed guessing',
        bullets: [
          'Double-check True/False statements for geographical or unit traps.',
          'Type-Answer questions accept clear short keywords.',
        ],
        tip: 'Tap Continue for the next question!',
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

  const englishPool: QuizQuestion[] = [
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
      prompt: 'True or False: Calling a task "a piece of cake" means it is nearly impossible to finish.',
      type: 'TRUE_FALSE',
      options: ['True', 'False'],
      correctIndex: 1,
      timeLimitSec: 18,
      tip: 'False — "a piece of cake" means very easy!',
    },
    {
      prompt: 'Choose the best phrasal verb: "We had to ____ the outdoor meetup until Sunday because of rain."',
      type: 'MULTIPLE_CHOICE',
      options: ['put off', 'turn in', 'give up on', 'run into'],
      correctIndex: 0,
      timeLimitSec: 20,
      tip: '"Put off" means postpone to a later time.',
    },
    {
      prompt: 'Type the missing preposition: "Looking forward ____ meeting the whole team tomorrow!"',
      type: 'TYPE_ANSWER',
      options: ['to'],
      acceptedAnswers: ['to'],
      correctIndex: 0,
      timeLimitSec: 18,
      tip: 'Remember: "look forward to" + noun or -ing verb!',
    },
    {
      prompt: 'What does "break the ice" mean in social conversation?',
      type: 'MULTIPLE_CHOICE',
      options: [
        'Help people feel relaxed and start talking',
        'End a meeting abruptly',
        'Spill a cold drink accidentally',
        'Disagree loudly in public',
      ],
      correctIndex: 0,
      timeLimitSec: 18,
      tip: 'An icebreaker helps strangers or teammates warm up socially.',
    },
    {
      prompt: 'True or False: Saying "Once in a blue moon" describes something that happens very rarely.',
      type: 'TRUE_FALSE',
      options: ['True', 'False'],
      correctIndex: 0,
      timeLimitSec: 16,
      tip: 'True — it refers to rare events.',
    },
    {
      prompt: 'Type a polite synonym for "fix" or "solve" used at work ("Let’s ____ this issue"): ',
      type: 'TYPE_ANSWER',
      options: ['resolve'],
      acceptedAnswers: ['resolve', 'fix', 'address', 'handle', 'solve'],
      correctIndex: 0,
      timeLimitSec: 22,
      tip: '"Resolve this issue" sounds crisp and professional.',
    },
    {
      prompt: 'Which reply gracefully asks someone to repeat something politely?',
      type: 'MULTIPLE_CHOICE',
      options: [
        'Sorry, could you say that one more time?',
        'Repeat loudly now.',
        'I ignore your sentence.',
        'Wait zero seconds.',
      ],
      correctIndex: 0,
      timeLimitSec: 18,
      tip: '"Could you say that one more time?" is polite and natural in any setting.',
    },
    {
      prompt: 'Vocab Spotlight: Collocations That Sound Fluent',
      type: 'SLIDE',
      options: [],
      correctIndex: 0,
      timeLimitSec: 0,
      slideLayout: 'VOCAB_CARD',
      slideAccent: 'MINT',
      slideEmoji: '💬',
      slideSubtitle: 'Pairs native speakers use automatically',
      bullets: [
        '"Make a decision" (never "do a decision")',
        '"Take a break" · "Keep in touch" · "Run out of time"',
      ],
      slideArabicNote: 'التلازمات اللفظية ترفع طلاقتك فوراً: make a decision / take a break.',
      tip: 'Press Continue for the final stretch!',
    },
    {
      prompt: 'True or False: In formal English, we say "do a mistake" rather than "make a mistake".',
      type: 'TRUE_FALSE',
      options: ['True', 'False'],
      correctIndex: 1,
      timeLimitSec: 18,
      tip: 'False — the natural collocation is "make a mistake".',
    },
    {
      prompt: 'Type the missing word: "I accidentally ran ____ an old classmate at the train station!"',
      type: 'TYPE_ANSWER',
      options: ['into'],
      acceptedAnswers: ['into'],
      correctIndex: 0,
      timeLimitSec: 20,
      tip: '"Run into someone" means bump into them unexpectedly.',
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

  if (domain !== 'LANGUAGE_EN' && DOMAIN_POOLS[domain]) {
    return DOMAIN_POOLS[domain]!;
  }
  return englishPool;
}

function getAllDomainFallbackPools(topicLabel: string, arabic: boolean, cefrLevel: string): QuizQuestion[] {
  const orderedDomains: QuizSubjectDomain[] = arabic
    ? ['LANGUAGE_AR']
    : ['GENERAL_KNOWLEDGE', 'SCIENCE_TECH', 'HISTORY_GEO', 'CODING_MATH', 'LOGIC_RIDDLES', 'POP_CULTURE', 'LANGUAGE_EN'];
  const combined: QuizQuestion[] = [];
  const seen = new Set<string>();
  for (const dom of orderedDomains) {
    for (const q of getDomainQuestionPool(dom, topicLabel, arabic, cefrLevel)) {
      const key = q.prompt.toLowerCase().trim();
      if (!seen.has(key)) {
        seen.add(key);
        combined.push(q);
      }
    }
  }
  return combined;
}

export function buildOfflineQuizDraft({
  prompt,
  cefrLevel = CefrLevel.B1,
  questionCount = 10,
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
  const count = Math.min(Math.max(Number(questionCount) || 10, 3), 60);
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

      const altFact = noteFacts.length > 1 ? noteFacts[(idx + 1) % noteFacts.length] : null;
      const makeFalseStmt = idx % 2 === 1 && altFact && altFact.term !== fact.term;
      rawPool.push({
        prompt: makeFalseStmt
          ? arabic
            ? `صح أم خطأ: يشير مصطلح "${fact.term}" في ملاحظاتك إلى: "${altFact!.definition.slice(0, 110)}".`
            : `True or False: According to your notes, "${fact.term}" refers to: "${altFact!.definition.slice(0, 110)}".`
          : `${arabic ? 'صح أم خطأ:' : 'True or False:'} ${fact.sentence}`,
        type: 'TRUE_FALSE',
        options: arabic ? ['صحيح', 'خطأ'] : ['True', 'False'],
        correctIndex: makeFalseStmt ? 1 : 0,
        timeLimitSec: 18,
        tip: makeFalseStmt
          ? fact.sentence
          : arabic
          ? 'هذه العبارة مأخوذة مباشرة من ملاحظاتك.'
          : 'This statement matches your notes directly.',
      });
    });
  } else {
    rawPool = getDomainQuestionPool(subjectDomain, cleanPrompt, arabic, String(cefrLevel));
  }

  const filterByMode = (pool: QuizQuestion[]): QuizQuestion[] => {
    if (questionMode === 'MCQ') {
      return pool.filter((q) => (q.type || 'MULTIPLE_CHOICE') === 'MULTIPLE_CHOICE');
    }
    if (questionMode === 'TRUE_FALSE') {
      return pool.filter((q) => q.type === 'TRUE_FALSE');
    }
    if (questionMode === 'TYPE_ANSWER') {
      return pool.filter((q) => q.type === 'TYPE_ANSWER');
    }
    if (questionMode === 'MIXED') {
      return pool.filter((q) => q.type !== 'SLIDE');
    }
    return pool;
  };

  let filteredPool = filterByMode(rawPool);

  // When requesting more unique questions than the primary domain holds (e.g. 15-60 items),
  // top up cleanly with non-duplicate items from supplemental curated trivia domains.
  if (filteredPool.length < count) {
    const seen = new Set(filteredPool.map((q) => q.prompt.toLowerCase().trim()));
    const extraCandidates = filterByMode(
      getAllDomainFallbackPools(cleanPrompt, arabic, String(cefrLevel))
    );
    for (const candidate of extraCandidates) {
      if (filteredPool.length >= count) break;
      const key = candidate.prompt.toLowerCase().trim();
      if (!seen.has(key)) {
        seen.add(key);
        filteredPool.push(candidate);
      }
    }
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
      slideArabicNote: 'تسلسل الأسئلة محفوظ ليتطابق مع مسار القصة.',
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

export function resolveAiApiUrl(endpointPath: string): string {
  const cleanPath = endpointPath.startsWith('/') ? endpointPath : `/${endpointPath}`;
  const rawBase = String((import.meta as any)?.env?.VITE_AI_API_BASE_URL || '').trim();
  if (!rawBase) return cleanPath;
  return `${rawBase.replace(/\/+$/, '')}${cleanPath}`;
}

export async function checkAiHealth(): Promise<{
  ok: boolean;
  aiConfigured: boolean;
  model?: string;
  staticHost?: boolean;
}> {
  try {
    const res = await fetch(resolveAiApiUrl('/api/health'));
    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      return { ok: false, aiConfigured: false, staticHost: true };
    }
    if (!res.ok) {
      return { ok: false, aiConfigured: false, staticHost: false };
    }
    const data = await res.json();
    return {
      ok: Boolean(data?.ok),
      aiConfigured: Boolean(data?.aiConfigured),
      model: typeof data?.model === 'string' ? data.model : undefined,
      staticHost: false,
    };
  } catch {
    return { ok: false, aiConfigured: false, staticHost: false };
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
    questionCount = 10,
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
      res = await fetch(resolveAiApiUrl('/api/ai/quiz'), {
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

    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      throw new AiGenerationError(
        'This host is serving static files without the /api/ai/quiz server route. Open your AI Studio app URL (with GEMINI_API_KEY in Settings > Secrets) or deploy the Cloudflare Worker backend (wrangler.jsonc + worker.ts) with GEMINI_API_KEY set in Worker Secrets — or tap Quick Offline Builder below.',
        res.status || 502,
        'AI_BACKEND_UNREACHABLE'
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
        'Gemini returned an empty quiz deck. Try rephrasing your topic.',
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
      const res = await fetch(resolveAiApiUrl('/api/ai/roleplay'), {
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
      const res = await fetch(resolveAiApiUrl('/api/ai/evaluate-speech'), {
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
