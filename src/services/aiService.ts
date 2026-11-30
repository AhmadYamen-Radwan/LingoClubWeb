import {
  CefrLevel,
  QuizPack,
  QuizQuestion,
  QuizQuestionType,
  RoleplayScenario,
  SpeechEvaluationApiResult,
  SpeechEvaluationResult,
} from '../types';
import { OfflineRoleplayGenerator } from '../data/curatedContent';
import { isArabicText, STUDIO_MEDIA_PRESETS } from '../utils/constants';
import { ALL_QUIZ_QUESTION_TYPES, normalizeQuizQuestion } from '../utils/quizLogic';
import { uiLanguageManager } from '../hooks/useUiLanguage';

export function buildOfflineQuizDraft({
  prompt,
  cefrLevel = CefrLevel.B1,
  questionCount = 5,
  questionTypes = 'MIXED',
}: {
  prompt: string;
  cefrLevel?: CefrLevel | string;
  questionCount?: number;
  questionTypes?: QuizQuestionType[] | 'MIXED';
}): QuizPack {
  const cleanPrompt = (prompt || '').trim() || 'Everyday English & Smart Clues';
  const count = Math.min(Math.max(Number(questionCount) || 5, 3), 12);
  const arabic = isArabicText(cleanPrompt);
  const allowedTypes: QuizQuestionType[] =
    questionTypes === 'MIXED' || !Array.isArray(questionTypes) || questionTypes.length === 0
      ? ALL_QUIZ_QUESTION_TYPES
      : questionTypes;

  if (arabic) {
    const arByType: Record<QuizQuestionType, QuizQuestion[]> = {
      MULTIPLE_CHOICE: [
        {
          questionType: 'MULTIPLE_CHOICE',
          prompt: `في موضوع "${cleanPrompt}"، ما العنصر الأهم للتأكد من صحة الرواية؟`,
          options: ['مقارنة التوقيت والأدلة المادية', 'الاعتماد على الشائعات فقط', 'تجاهل الشهود', 'تخمين الإجابة عشوائياً'],
          correctIndex: 0,
          timeLimitSec: 20,
          tip: 'التحقق من الأدلة والتسلسل الزمني يكشف التناقضات فوراً.',
        },
        {
          questionType: 'MULTIPLE_CHOICE',
          prompt: `عند اكتشاف معلومة جديدة في "${cleanPrompt}"، ماذا تفعل أولاً؟`,
          options: ['التحقق من مصدرها ومطابقتها مع المعطيات', 'نسيانها مباشرة', 'رفضها دون فحص', 'تجاهل السياق'],
          correctIndex: 0,
          timeLimitSec: 20,
          tip: 'التثبت من السياق والمصدر أساس التفكير العلمي والتحقيقي.',
        },
      ],
      IMAGE_CHOICE: [
        {
          questionType: 'IMAGE_CHOICE',
          prompt: `انظر إلى المشهد البصري المرتبط بموضوع "${cleanPrompt}": أي وصف يطابق روح التحدي الجماعي؟`,
          imageUrl: STUDIO_MEDIA_PRESETS[0].url,
          imageCaption: STUDIO_MEDIA_PRESETS[0].arHint,
          options: [
            'مسابقة سريعة بروح الفريق والمنافسة الشريفة',
            'الانسحاب قبل سماع السؤال',
            'إغلاق المسرح وإطفاء الأضواء',
            'تجاهل القواعد والعمل بشكل عشوائي',
          ],
          correctIndex: 0,
          timeLimitSec: 20,
          tip: 'قراءة المشهد البصري تساعد في استنتاج المعنى السياقي.',
        },
        {
          questionType: 'IMAGE_CHOICE',
          prompt: `في صورة المسرح التفاعلي هذه، ما المهارة الأبرز للمتحدثين؟`,
          imageUrl: STUDIO_MEDIA_PRESETS[1].url,
          imageCaption: STUDIO_MEDIA_PRESETS[1].arHint,
          options: [
            'الحوار المباشر وتبادل الأدوار بثقة',
            'الصمت التام طوال الجلسة',
            'القراءة المنفردة بدون مستمعين',
            'تأجيل النقاش إلى الأسبوع القادم',
          ],
          correctIndex: 0,
          timeLimitSec: 20,
          tip: 'المسرح التفاعلي يركّز على التفاعل الفوري والارتجال.',
        },
      ],
      SLIDE: [
        {
          questionType: 'SLIDE',
          prompt: `🎞️ شريحة تمهيدية: أساسيات "${cleanPrompt}"`,
          slideTitle: `🎞️ شريحة تمهيدية: أساسيات "${cleanPrompt}"`,
          slideBody: `بطاقة معرفية سريعة قبل التحدي التالي حول ${cleanPrompt}. راجع النقاط الذهبية ثم اضغط متابعة!`,
          slideBullets: [
            'اقرأ الكلمة المفتاحية واربطها بالصورة أو السياق',
            'قارن المعنى العام قبل اختيار الإجابة الأسرع',
          ],
          imageUrl: STUDIO_MEDIA_PRESETS[3].url,
          imageCaption: STUDIO_MEDIA_PRESETS[3].arHint,
          options: ['Continue'],
          correctIndex: 0,
          timeLimitSec: 20,
          tip: 'شرائح المعلومات تمنحك مراجعة بدون خصم نقاط.',
        },
      ],
      TRUE_FALSE: [
        {
          questionType: 'TRUE_FALSE',
          prompt: `صح أم خطأ: مقارنة أكثر من مصدر ترفع دقة فهم موضوع "${cleanPrompt}".`,
          options: ['صح', 'خطأ'],
          correctIndex: 0,
          timeLimitSec: 15,
          tip: 'تعدد المصادر الموثوقة يقلل الأخطاء.',
        },
        {
          questionType: 'TRUE_FALSE',
          prompt: `صح أم خطأ: التسرع في الحكم قبل قراءة التفاصيل هو أفضل استراتيجية في "${cleanPrompt}".`,
          options: ['صح', 'خطأ'],
          correctIndex: 1,
          timeLimitSec: 15,
          tip: 'قراءة المعطيات بهدوء توفر وقتاً وتمنع الفخاخ.',
        },
      ],
      TYPE_ANSWER: [
        {
          questionType: 'TYPE_ANSWER',
          prompt: `اكتب كلمة عربية من 4 حروف تعني "البرهان أو ما يثبت الحقيقة":`,
          options: ['دليل', '—'],
          correctIndex: 0,
          acceptedAnswers: ['دليل', 'الدليل', 'برهان'],
          timeLimitSec: 24,
          tip: 'الدليل أو البرهان هو حجر الأساس في أي تحليل.',
        },
        {
          questionType: 'TYPE_ANSWER',
          prompt: `اكتب عكس كلمة "مظلم" بكلمة واحدة:`,
          options: ['مضيء', '—'],
          correctIndex: 0,
          acceptedAnswers: ['مضيء', 'منير', 'ساطع', 'نور'],
          timeLimitSec: 22,
          tip: 'مضيء أو منير هما الضدان الأكثر شيوعاً لكلمة مظلم.',
        },
      ],
      CLOZE: [
        {
          questionType: 'CLOZE',
          prompt: 'أكمل الجملة التالية بالكلمة الأنسب:',
          beforeBlank: 'اعتمد الفريق في تحليله على',
          afterBlank: 'موثوقة لحل اللغز.',
          options: ['أدلة', 'أعذار', 'شائعات', 'فوضى'],
          correctIndex: 0,
          timeLimitSec: 20,
          tip: '"أدلة" تتناسب مع كلمة "موثوقة" وحل اللغز.',
        },
        {
          questionType: 'CLOZE',
          prompt: 'أكمل العبارة الحوارية:',
          beforeBlank: 'قبل إعلان النتيجة النهائية، دعنا',
          afterBlank: 'كل التفاصيل معاً.',
          options: ['نراجع', 'نهمل', 'نخفي', 'ننسى'],
          correctIndex: 0,
          timeLimitSec: 20,
          tip: 'المراجعة الجماعية تضمن دقة الفريق.',
        },
      ],
      ORDER_WORDS: [
        {
          questionType: 'ORDER_WORDS',
          prompt: 'رتّب الكلمات التالية لتكوين جملة صحيحة:',
          tokens: ['التعاون', 'يقود', 'الفريق', 'إلى', 'النجاح'],
          options: ['التعاون يقود الفريق إلى النجاح', 'النجاح إلى الفريق يقود التعاون'],
          correctIndex: 0,
          timeLimitSec: 25,
          tip: 'ابدأ بالمبتدأ (التعاون) ثم الفعل (يقود).',
        },
        {
          questionType: 'ORDER_WORDS',
          prompt: 'رتّب الكلمات لصناعة نصيحة ذكية:',
          tokens: ['تحقق', 'دائماً', 'من', 'صحة', 'الدليل'],
          options: ['تحقق دائماً من صحة الدليل', 'الدليل صحة من دائماً تحقق'],
          correctIndex: 0,
          timeLimitSec: 25,
          tip: 'جملة فعلية تبدأ بفعل الأمر: تحقق دائماً...',
        },
      ],
    };

    const questions: QuizQuestion[] = [];
    for (let i = 0; i < count; i++) {
      const qType = allowedTypes[i % allowedTypes.length];
      const list = arByType[qType];
      questions.push(list[Math.floor(i / allowedTypes.length) % list.length]);
    }

    return {
      id: `draft_${Date.now()}`,
      title: cleanPrompt.slice(0, 56),
      topic: cleanPrompt.slice(0, 36),
      cefrLevel,
      language: 'AR',
      questions,
      source: 'OFFLINE',
      isOfflineFallback: true,
      createdAtMs: Date.now(),
    };
  }

  const enByType: Record<QuizQuestionType, QuizQuestion[]> = {
    MULTIPLE_CHOICE: [
      {
        questionType: 'MULTIPLE_CHOICE',
        prompt: `Imagine you are talking with friends about "${cleanPrompt}". Which opener sounds most natural at ${cefrLevel}?`,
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
        questionType: 'MULTIPLE_CHOICE',
        prompt: `Your teammate makes a sharp point during ${cleanPrompt}. How can you praise them naturally?`,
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
    ],
    IMAGE_CHOICE: [
      {
        questionType: 'IMAGE_CHOICE',
        prompt: `Look at this live scene related to "${cleanPrompt}". Which phrase describes the energy?`,
        imageUrl: STUDIO_MEDIA_PRESETS[0].url,
        imageCaption: STUDIO_MEDIA_PRESETS[0].sceneHint,
        options: [
          'Think on your feet in the buzzer round',
          'Take a quiet nap outside',
          'Forget all your study notes',
          'Leave the room before the bell',
        ],
        correctIndex: 0,
        timeLimitSec: 20,
        tip: 'Visual context helps lock new expressions into memory faster.',
      },
      {
        questionType: 'IMAGE_CHOICE',
        prompt: `Inspect the club card table visual for "${cleanPrompt}". What is the players' goal?`,
        imageUrl: STUDIO_MEDIA_PRESETS[2].url,
        imageCaption: STUDIO_MEDIA_PRESETS[2].sceneHint,
        options: [
          'Collaborate and swap fast vocabulary clues',
          'Sit in total silence without speaking',
          'Hide the cards under a locked desk',
          'Turn off the scoreboard permanently',
        ],
        correctIndex: 0,
        timeLimitSec: 20,
        tip: 'Tabletop cue cards turn abstract idioms into fast action.',
      },
    ],
    SLIDE: [
      {
        questionType: 'SLIDE',
        prompt: `🎞️ Club Briefing: "${cleanPrompt}"`,
        slideTitle: `🎞️ Club Briefing: "${cleanPrompt}"`,
        slideBody: `Here is a quick teaching slide for ${cefrLevel} on "${cleanPrompt}". Review these points before continuing!`,
        slideBullets: [
          'Spot context clues in visuals and headlines first',
          'Pair idioms with natural tone so conversation stays relaxed',
        ],
        imageUrl: STUDIO_MEDIA_PRESETS[3].url,
        imageCaption: STUDIO_MEDIA_PRESETS[3].sceneHint,
        options: ['Continue'],
        correctIndex: 0,
        timeLimitSec: 22,
        tip: 'Briefing slides keep streaks intact and never count against accuracy.',
      },
    ],
    TRUE_FALSE: [
      {
        questionType: 'TRUE_FALSE',
        prompt: `True or False: Saying "Let's get on the same page" about ${cleanPrompt} means making sure everyone agrees on the plan.`,
        options: ['True', 'False'],
        correctIndex: 0,
        timeLimitSec: 15,
        tip: '"On the same page" is one of the most useful teamwork idioms!',
      },
      {
        questionType: 'TRUE_FALSE',
        prompt: `True or False: Telling someone "spill the beans" means asking them to sweep the floor.`,
        options: ['True', 'False'],
        correctIndex: 1,
        timeLimitSec: 15,
        tip: '"Spill the beans" actually means revealing a secret or surprise.',
      },
    ],
    TYPE_ANSWER: [
      {
        questionType: 'TYPE_ANSWER',
        prompt: `Type the missing verb in the phrasal verb: "Let's ____ out the plan for ${cleanPrompt} together."`,
        options: ['figure', '—'],
        correctIndex: 0,
        acceptedAnswers: ['figure', 'work', 'sort'],
        timeLimitSec: 24,
        tip: '"Figure out" (or "work out") means solve or understand clearly.',
      },
      {
        questionType: 'TYPE_ANSWER',
        prompt: `Type the one-word noun for a helpful piece of proof or fact in a mystery or ${cleanPrompt}:`,
        options: ['clue', '—'],
        correctIndex: 0,
        acceptedAnswers: ['clue', 'evidence', 'proof', 'hint'],
        timeLimitSec: 22,
        tip: 'Common detective answers: clue, evidence, or proof.',
      },
    ],
    CLOZE: [
      {
        questionType: 'CLOZE',
        prompt: `Complete the natural sentence about ${cleanPrompt}:`,
        beforeBlank: 'If plans change unexpectedly, we can',
        afterBlank: 'and stay flexible.',
        options: ['play it by ear', 'freeze the clock', 'drop the ice', 'pack the roof'],
        correctIndex: 0,
        timeLimitSec: 20,
        tip: '"Play it by ear" means improvising calmly as things unfold.',
      },
      {
        questionType: 'CLOZE',
        prompt: 'Choose the best linker for polite contrast:',
        beforeBlank: 'That idea saves time;',
        afterBlank: 'we should double-check the budget first.',
        options: ['on the other hand,', 'nevertheless banana,', 'because of yesterday,', 'inside the blue moon,'],
        correctIndex: 0,
        timeLimitSec: 20,
        tip: '"On the other hand" keeps group discussions friendly and fluent.',
      },
    ],
    ORDER_WORDS: [
      {
        questionType: 'ORDER_WORDS',
        prompt: `Tap the tiles to build a natural opener for ${cleanPrompt}:`,
        tokens: ['What', 'is', 'your', 'take', 'on', 'this?'],
        options: ['What is your take on this?', 'this? on take your is What'],
        correctIndex: 0,
        timeLimitSec: 25,
        tip: 'Questions with "What" start with the question word followed by "is".',
      },
      {
        questionType: 'ORDER_WORDS',
        prompt: 'Arrange the words into a natural encouraging phrase:',
        tokens: ['Let', 'us', 'figure', 'this', 'out', 'together.'],
        options: ['Let us figure this out together.', 'together. out this figure us Let'],
        correctIndex: 0,
        timeLimitSec: 25,
        tip: 'Start with "Let us" + base verb ("figure") + object.',
      },
    ],
  };

  const questions: QuizQuestion[] = [];
  for (let i = 0; i < count; i++) {
    const qType = allowedTypes[i % allowedTypes.length];
    const list = enByType[qType];
    questions.push(list[Math.floor(i / allowedTypes.length) % list.length]);
  }

  return {
    id: `draft_${Date.now()}`,
    title: cleanPrompt.slice(0, 56),
    topic: cleanPrompt.slice(0, 36),
    cefrLevel,
    language: 'EN',
    customPrompt: cleanPrompt,
    questions,
    source: 'OFFLINE',
    isOfflineFallback: true,
    createdAtMs: Date.now(),
  };
}

export function evaluateSpeechDeterministically(expected: string, spoken: string): SpeechEvaluationResult {
  const isAr = uiLanguageManager.getLanguage() === 'ar' || isArabicText(expected);
  const norm = (s: string) =>
    String(s || '')
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s]/gu, ' ')
      .split(/\s+/)
      .filter(Boolean);

  const targetTokens = norm(expected);
  const spokenTokens = norm(spoken);
  if (!spokenTokens.length) {
    return isAr
      ? {
          score: 0,
          summary: 'لسّا ما لقطنا كلام واضح.',
          clarityFeedback: 'احكي قريب عالمايك أو اكتب جملتك فوق.',
          naturalnessFeedback: 'حاول تحكي بنبرة هادية وواضحة بين الكلمات.',
          practiceTip: 'اسمع الجملة أوّل شي من زر السماعة، وبعدين عيدها وراها بصوت عالي.',
        }
      : {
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

  if (isAr) {
    return {
      score: accuracyPct,
      summary:
        accuracyPct >= 85
          ? 'عاش! نطقك بياخد العقل، تقريباً كل الكلمات طلعت صح.'
          : accuracyPct >= 60
          ? 'شغل حلو كتير! في كم كلمة بدها شوية تركيز أكتر.'
          : 'بداية موفقة! جرّب تحكي عمهلك شوي عند كل كلمة مهمّة.',
      clarityFeedback: `طابقت ${matched} من أصل ${targetTokens.length} كلمة مطلوبة (${accuracyPct}%).`,
      naturalnessFeedback:
        accuracyPct >= 80
          ? 'إيقاع حكي طبيعي وسلس.'
          : 'تدرّب توصل العبارات ببعضها بدون استعجال.',
      practiceTip:
        accuracyPct >= 85
          ? 'جرّب تعيد نفس الجملة بنبرة تمثيل أو تحطّلها لمسة حماس!'
          : `اسمع "${expected}" وعيدها عمهلك مرّة، بعدين جربها بسرعة عادية.`,
    };
  }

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
    cefrLevel = CefrLevel.B1,
    questionCount = 5,
    questionTypes = 'MIXED',
  }: {
    prompt: string;
    cefrLevel?: CefrLevel | string;
    questionCount?: number;
    questionTypes?: QuizQuestionType[] | 'MIXED';
  }): Promise<QuizPack> {
    const cleanPrompt = (prompt || '').trim();
    if (!cleanPrompt) throw new Error('Enter a quiz topic or prompt first.');

    try {
      const res = await fetch('/api/ai/quiz', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: cleanPrompt,
          topic: cleanPrompt.slice(0, 60),
          language: isArabicText(cleanPrompt) ? 'AR' : 'EN',
          cefrLevel,
          questionCount,
          questionTypes: questionTypes === 'MIXED' ? 'MIXED' : questionTypes,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data?.questions) && data.questions.length > 0) {
          return {
            id: `ai_quiz_${Date.now()}`,
            title: String(data.title || cleanPrompt).slice(0, 70),
            topic: String(data.topic || cleanPrompt).slice(0, 40),
            cefrLevel: data.cefrLevel || cefrLevel,
            language: data.language === 'AR' || isArabicText(cleanPrompt) ? 'AR' : 'EN',
            customPrompt: cleanPrompt,
            questions: data.questions.slice(0, 60).map((q: Partial<QuizQuestion>) => normalizeQuizQuestion(q)),
            source: 'AI',
            createdAtMs: Date.now(),
          };
        }
      }
    } catch {
      // Fallback smoothly to offline generator
    }

    return buildOfflineQuizDraft({ prompt: cleanPrompt, cefrLevel, questionCount, questionTypes });
  },

  async generateRoleplay({
    topic,
    cefrLevel = CefrLevel.B1,
    tone = 'Friendly',
    language,
  }: {
    topic: string;
    cefrLevel?: CefrLevel | string;
    tone?: string;
    language?: 'EN' | 'AR';
  }): Promise<RoleplayScenario> {
    const cleanTopic = (topic || '').trim() || 'Café & Bakery Order';
    const langHint = language || (uiLanguageManager.getLanguage() === 'ar' || isArabicText(cleanTopic) ? 'AR' : 'EN');
    try {
      const res = await fetch('/api/ai/roleplay', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ topic: cleanTopic, cefrLevel, tone, language: langHint }),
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
    language,
  }: {
    expected: string;
    spoken: string;
    cefrLevel?: CefrLevel | string;
    language?: 'EN' | 'AR';
  }): Promise<SpeechEvaluationApiResult> {
    const isArUi = language ? language === 'AR' : uiLanguageManager.getLanguage() === 'ar';
    const langHint = language || (isArUi ? 'AR' : 'EN');
    try {
      const res = await fetch('/api/ai/evaluate-speech', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ expected, spoken, cefrLevel, language: langHint }),
      });
      if (res.ok) {
        const data = await res.json();
        const accuracy = Number(data?.accuracyPct);
        if (Number.isFinite(accuracy)) {
          return {
            score: Math.min(100, Math.max(0, Math.round(accuracy))),
            summary: String(data.feedback || (isArUi ? 'محاولة حلوة كتير!' : 'Nice spoken attempt!')),
            clarityFeedback: isArUi
              ? `طابقت ${Math.round(accuracy)}% من الكلمات المطلوبة بشكل واضح.`
              : `Matched ${Math.round(accuracy)}% of target words cleanly.`,
            naturalnessFeedback: isArUi
              ? accuracy >= 80
                ? 'إيقاع طبيعي ونبرة واضحة.'
                : 'خلي نبرتك ثابتة ومرتاحة بين الكلمات.'
              : accuracy >= 80
              ? 'Natural pacing and clear stress.'
              : 'Keep steady pacing between phrases.',
            practiceTip: String(
              data.tip || (isArUi ? 'اسمع الجملة مرّة تانية وعيدها بنفس الإيقاع.' : 'Replay the prompt and shadow the rhythm once more.')
            ),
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
