export interface JsonDocAttribute {
  name: string;
  type: string;
  required?: boolean;
  defaultValue?: string;
  constraints?: string;
  descriptionEn: string;
  descriptionAr: string;
  runtimeNoteEn?: string;
  runtimeNoteAr?: string;
}

export interface JsonDocSection {
  id: 'root' | 'lesson' | 'vocabItem' | 'quiz' | 'quizQuestion' | 'playlistItem' | 'attachment' | 'playlistSlide';
  titleEn: string;
  titleAr: string;
  summaryEn: string;
  summaryAr: string;
  attributes: JsonDocAttribute[];
}

export interface EnumDocItem {
  name: string;
  values: string[];
  descriptionEn: string;
  descriptionAr: string;
}

export interface BuiltInFeatureGroup {
  id: string;
  titleEn: string;
  titleAr: string;
  summaryEn: string;
  summaryAr: string;
  items: Array<{
    nameEn: string;
    nameAr: string;
    codeTag?: string;
    detailEn: string;
    detailAr: string;
  }>;
}

export interface ShortcutDocItem {
  key: string;
  scope: 'ALL' | 'HOST';
  descriptionEn: string;
  descriptionAr: string;
}

export interface UrlDocItem {
  path: string;
  descriptionEn: string;
  descriptionAr: string;
}

export const PACK_DOCS_META = {
  format: 'lingoclub-pack',
  version: 1,
  extension: '.lingoclub.json',
  schemaPath: '/schemas/lingoclub-pack.schema.json',
  maxFileBytesLabel: '1.5 MB (1,500,000 bytes)',
  maxLessons: 40,
  maxQuizzes: 40,
  maxQuestionsPerQuiz: 60,
  maxPlaylistItems: 40,
  maxSlidesPerItem: 30,
  maxAttachmentsPerItem: 12,
};

export const JSON_DOC_SECTIONS: JsonDocSection[] = [
  {
    id: 'root',
    titleEn: 'Root Pack Envelope',
    titleAr: 'الغلاف الجذري للملف',
    summaryEn: 'Top-level JSON object for every .lingoclub.json file (Lesson, Quiz, Playlist, or combined Bundle).',
    summaryAr: 'الكائن الجذري لكل ملف .lingoclub.json (درس، اختبار، قائمة جلسة، أو حزمة مجمّعة).',
    attributes: [
      {
        name: '$schema',
        type: 'string',
        constraints: 'Optional URI/path',
        descriptionEn: 'Optional path or URL to /schemas/lingoclub-pack.schema.json for VS Code autocomplete and validation.',
        descriptionAr: 'مسار اختياري إلى ملف المخطط /schemas/lingoclub-pack.schema.json لتفعيل الإكمال التلقائي والتحقق في VS Code.',
      },
      {
        name: 'format',
        type: 'const "lingoclub-pack"',
        required: true,
        descriptionEn: 'Format identifier. Must always be exactly "lingoclub-pack".',
        descriptionAr: 'معرّف الصيغة ويجب أن يكون دائماً "lingoclub-pack".',
      },
      {
        name: 'version',
        type: 'const 1',
        required: true,
        descriptionEn: 'Pack format version. Currently must be integer 1.',
        descriptionAr: 'رقم إصدار الصيغة ويجب أن يكون 1 حالياً.',
      },
      {
        name: 'kind',
        type: 'enum',
        required: true,
        constraints: 'LESSON | QUIZ | PLAYLIST | BUNDLE',
        descriptionEn: 'Pack type. Use BUNDLE when combining lessons, quizzes, and playlistItems in one file.',
        descriptionAr: 'نوع الحزمة. استخدم BUNDLE عند جمع الدروس والاختبارات وقائمة الجلسة في ملف واحد.',
        runtimeNoteEn: 'If omitted or unrecognized during import, the parser infers it from non-empty arrays.',
        runtimeNoteAr: 'إذا كان غير معروف عند الاستيراد يتم استنتاجه تلقائياً من المصفوفات غير الفارغة.',
      },
      {
        name: 'title',
        type: 'string',
        constraints: 'maxLength: 80',
        defaultValue: '"Imported Pack"',
        descriptionEn: 'Human-readable pack name used for display and exported filenames.',
        descriptionAr: 'عنوان واضح للحزمة يُستخدم في العرض وتسمية الملف المصدّر.',
      },
      {
        name: 'exportedAtMs',
        type: 'integer',
        constraints: 'Unix ms timestamp',
        descriptionEn: 'Optional export timestamp in milliseconds since Unix epoch.',
        descriptionAr: 'طابع زمني اختياري لوقت التصدير بالملي ثانية.',
      },
      {
        name: 'lessons',
        type: 'lesson[]',
        constraints: 'maxItems: 40',
        descriptionEn: 'Array of lesson objects to import into Tutor Chamber Lessons.',
        descriptionAr: 'مصفوفة من الدروس تُستورد إلى تبويب الدروس في قاعة المعلم.',
      },
      {
        name: 'quizzes',
        type: 'quiz[]',
        constraints: 'maxItems: 40',
        descriptionEn: 'Array of quiz objects supporting multiple choice, multi-select, true/false, type answer, polls, and slides.',
        descriptionAr: 'مصفوفة من الاختبارات تدعم كل أنواع الأسئلة والشرائح والاستطلاعات.',
      },
      {
        name: 'playlistItems',
        type: 'playlistItem[]',
        constraints: 'maxItems: 40',
        descriptionEn: 'Ordered array of live classroom playlist items (transcripts, slides, speaking prompts, media, linked items).',
        descriptionAr: 'مصفوفة مرتبة من عناصر قائمة الجلسة المباشرة (نصوص، شرائح، محادثة، وسائط، روابط).',
      },
    ],
  },
  {
    id: 'lesson',
    titleEn: 'lesson',
    titleAr: 'الدرس (lesson)',
    summaryEn: 'Bilingual lesson document stored in a Tutor Chamber with clickable vocabulary and optional whiteboard snapshot.',
    summaryAr: 'مستند درس ثنائي اللغة داخل قاعة المعلم مع مفردات قابلة للنقر ولقطة سبورة اختيارية.',
    attributes: [
      {
        name: 'title',
        type: 'string',
        required: true,
        constraints: 'maxLength: 100',
        descriptionEn: 'Lesson title. Entries with empty titles are skipped during import.',
        descriptionAr: 'عنوان الدرس. يتم تجاهل أي درس بدون عنوان أثناء الاستيراد.',
      },
      {
        name: 'summary',
        type: 'string',
        constraints: 'maxLength: 260',
        descriptionEn: 'Short overview shown on the lesson card.',
        descriptionAr: 'ملخص قصير يظهر على بطاقة الدرس.',
      },
      {
        name: 'bodyEn',
        type: 'string',
        constraints: 'schema maxLength: 12000',
        descriptionEn: 'Main English lesson body text.',
        descriptionAr: 'النص الأساسي للدرس باللغة الإنجليزية.',
        runtimeNoteEn: 'Runtime importer truncates bodyEn to 8,000 characters.',
        runtimeNoteAr: 'يتم اقتطاع النص عند الاستيراد إلى 8,000 حرف كحد أقصى.',
      },
      {
        name: 'bodyAr',
        type: 'string',
        constraints: 'schema maxLength: 12000',
        descriptionEn: 'Main Arabic lesson body text (supports RTL seamlessly).',
        descriptionAr: 'النص الأساسي للدرس باللغة العربية (يدعم RTL تلقائياً).',
        runtimeNoteEn: 'Runtime importer truncates bodyAr to 8,000 characters.',
        runtimeNoteAr: 'يتم اقتطاع النص عند الاستيراد إلى 8,000 حرف كحد أقصى.',
      },
      {
        name: 'vocab',
        type: 'vocabItem[]',
        constraints: 'schema maxItems: 60',
        descriptionEn: 'Vocabulary items used inside lesson cards, audio playback, and instant Chamber Games.',
        descriptionAr: 'مفردات الدرس المستخدمة في البطاقات والنطق والألعاب الفورية.',
        runtimeNoteEn: 'Runtime importer caps vocab at 40 items per lesson.',
        runtimeNoteAr: 'يتم تحديد الحد الأقصى للمفردات بـ 40 مفردة لكل درس عند الاستيراد.',
      },
      {
        name: 'resourceUrl',
        type: 'string',
        constraints: 'http:// or https:// (max 500)',
        descriptionEn: 'Optional external link to lesson slides, PDF, or audio.',
        descriptionAr: 'رابط خارجي اختياري لشرائح الدرس أو ملف PDF أو صوت.',
        runtimeNoteEn: 'Unsafe schemes (e.g. javascript:, data:) are stripped with a validator warning.',
        runtimeNoteAr: 'الروابط غير الآمنة تُحذف تلقائياً مع إظهار تحذير في أداة التحقق.',
      },
      {
        name: 'boardSnapshotJson',
        type: 'string',
        constraints: 'maxLength: 120000',
        descriptionEn: 'Optional serialized whiteboard snapshot JSON saved with the lesson.',
        descriptionAr: 'لقطة سبورة محفوظة بصيغة JSON اختيارياً مع الدرس.',
      },
      {
        name: 'status',
        type: 'enum',
        constraints: 'DRAFT | PUBLISHED',
        defaultValue: '"DRAFT"',
        descriptionEn: 'Publication status. The import modal also lets tutors force all items to import as DRAFT.',
        descriptionAr: 'حالة النشر. يمكن للمعلم إجبار الاستيراد كمسودة DRAFT من نافذة الاستيراد.',
      },
    ],
  },
  {
    id: 'vocabItem',
    titleEn: 'vocabItem',
    titleAr: 'المفردة (vocabItem)',
    summaryEn: 'Single vocabulary entry inside lesson.vocab.',
    summaryAr: 'عنصر مفردات واحد داخل قائمة lesson.vocab.',
    attributes: [
      {
        name: 'term',
        type: 'string',
        required: true,
        constraints: 'maxLength: 80',
        descriptionEn: 'Target word or phrase.',
        descriptionAr: 'الكلمة أو العبارة المستهدفة.',
      },
      {
        name: 'meaningAr',
        type: 'string',
        constraints: 'maxLength: 120',
        descriptionEn: 'Arabic translation or short meaning.',
        descriptionAr: 'المعنى أو الترجمة العربية القصيرة.',
      },
      {
        name: 'example',
        type: 'string',
        constraints: 'maxLength: 200',
        descriptionEn: 'Optional example sentence showing the term in context.',
        descriptionAr: 'جملة مثال اختيارية توضّح الكلمة في السياق.',
      },
    ],
  },
  {
    id: 'quiz',
    titleEn: 'quiz',
    titleAr: 'الاختبار (quiz)',
    summaryEn: 'Tutor Chamber quiz containing 1–60 questions or inline teaching slides.',
    summaryAr: 'اختبار داخل قاعة المعلم يحتوي من 1 إلى 60 سؤالاً أو شريحة تعليمية.',
    attributes: [
      {
        name: 'title',
        type: 'string',
        required: true,
        constraints: 'maxLength: 80',
        descriptionEn: 'Quiz title shown in the chamber and live turn queue.',
        descriptionAr: 'عنوان الاختبار المعروض في القاعة وقائمة الأدوار المباشرة.',
      },
      {
        name: 'topic',
        type: 'string',
        constraints: 'maxLength: 60',
        descriptionEn: 'Optional subject label (e.g., Travel, Grammar, Verbs).',
        descriptionAr: 'وسم اختياري للموضوع (مثل السفر، القواعد، الأفعال).',
      },
      {
        name: 'cefrLevel',
        type: 'enum',
        constraints: 'schema: A1–C2',
        defaultValue: '"A2"',
        descriptionEn: 'Difficulty level label for English quizzes (hidden for Arabic-only chambers).',
        descriptionAr: 'مستوى الصعوبة للاختبارات الإنجليزية (لا يُعرض للقاعات العربية فقط).',
        runtimeNoteEn: 'Runtime importer clamps values outside A1/A2/B1/B2 back to A2.',
        runtimeNoteAr: 'يعيد المستورد أي قيمة خارج A1/A2/B1/B2 إلى A2 تلقائياً.',
      },
      {
        name: 'language',
        type: 'enum',
        constraints: 'EN | AR',
        defaultValue: '"EN"',
        descriptionEn: 'Primary quiz language and text direction.',
        descriptionAr: 'اللغة الأساسية واتجاه العرض للاختبار.',
      },
      {
        name: 'dueDateKey',
        type: 'string',
        constraints: 'YYYY-MM-DD (max 10 chars)',
        descriptionEn: 'Optional assignment due date.',
        descriptionAr: 'تاريخ استحقاق اختياري بصيغة YYYY-MM-DD.',
      },
      {
        name: 'maxAttempts',
        type: 'integer',
        constraints: '1–20',
        defaultValue: '3',
        descriptionEn: 'Maximum submission attempts per student.',
        descriptionAr: 'الحد الأقصى لمحاولات الإجابة لكل طالب.',
      },
      {
        name: 'linkedLessonId',
        type: 'string',
        constraints: 'maxLength: 128',
        descriptionEn: 'Optional chamber lesson ID linked to this quiz.',
        descriptionAr: 'معرّف درس اختياري مرتبط بهذا الاختبار.',
      },
      {
        name: 'status',
        type: 'enum',
        constraints: 'DRAFT | PUBLISHED',
        defaultValue: '"DRAFT"',
        descriptionEn: 'Controls whether students can see and submit the quiz.',
        descriptionAr: 'يحدّد ما إذا كان الاختبار مرئياً ومتاحاً للطلاب.',
      },
      {
        name: 'shareStudentAnswers',
        type: 'boolean',
        defaultValue: 'false',
        descriptionEn: 'When true, students can see peers’ answers during live turn quizzes; otherwise only the tutor sees them.',
        descriptionAr: 'عند التفعيل يرى الطلاب إجابات زملائهم في الاختبار المباشر، وإلا تبقى مرئية للمعلم فقط.',
      },
      {
        name: 'questions',
        type: 'quizQuestion[]',
        required: true,
        constraints: 'minItems: 1, maxItems: 60',
        descriptionEn: 'Ordered array of questions and optional SLIDE cards.',
        descriptionAr: 'مصفوفة مرتبة من الأسئلة والشرائح التوضيحية.',
      },
    ],
  },
  {
    id: 'quizQuestion',
    titleEn: 'quizQuestion',
    titleAr: 'سؤال الاختبار (quizQuestion)',
    summaryEn: 'Supports MULTIPLE_CHOICE (single or multi-select), TRUE_FALSE, TYPE_ANSWER, POLL, and SLIDE cards.',
    summaryAr: 'يدعم الاختيار من متعدد (مفرد أو متعدد)، صح/خطأ، الإجابة الكتابية، الاستطلاع، وبطاقات الشرائح.',
    attributes: [
      {
        name: 'type',
        type: 'enum',
        constraints: 'MULTIPLE_CHOICE | TRUE_FALSE | TYPE_ANSWER | POLL | SLIDE',
        defaultValue: '"MULTIPLE_CHOICE"',
        descriptionEn: 'Question or slide behavior type.',
        descriptionAr: 'نوع السؤال أو الشريحة داخل الاختبار.',
      },
      {
        name: 'prompt',
        type: 'string',
        required: true,
        constraints: 'maxLength: 400',
        descriptionEn: 'Question text, poll prompt, or slide headline.',
        descriptionAr: 'نص السؤال أو الاستطلاع أو عنوان الشريحة.',
      },
      {
        name: 'options',
        type: 'string[]',
        constraints: 'maxItems: 12, each maxLength: 200',
        descriptionEn: 'Answer choices. Requires ≥2 for MULTIPLE_CHOICE/POLL. Defaults to ["True","False"] for TRUE_FALSE if omitted.',
        descriptionAr: 'خيارات الإجابة. يتطلب خيارين على الأقل للاختيار من متعدد أو الاستطلاع، ويستخدم صح/خطأ افتراضياً.',
      },
      {
        name: 'correctIndex',
        type: 'integer',
        constraints: 'minimum: 0',
        defaultValue: '0',
        descriptionEn: 'Zero-based index of the single correct option (ignored for POLL and SLIDE).',
        descriptionAr: 'فهرس الإجابة الصحيحة (يبدأ من 0)، ويُتجاهل في POLL وSLIDE.',
      },
      {
        name: 'correctIndices',
        type: 'integer[]',
        constraints: '0-based valid option indices',
        descriptionEn: 'Zero-based indices for multi-select MULTIPLE_CHOICE questions.',
        descriptionAr: 'مصفوفة فهارس الإجابات الصحيحة للأسئلة متعددة الاختيارات.',
        runtimeNoteEn: 'Automatically updates correctIndex to the first item and maxSelections to length if omitted.',
        runtimeNoteAr: 'يتم ضبط correctIndex لأول عنصر وتعيين maxSelections تلقائياً إن لم يُحدد.',
      },
      {
        name: 'maxSelections',
        type: 'integer',
        constraints: '1..options.length',
        descriptionEn: 'Limits how many options a student can pick on MULTIPLE_CHOICE or POLL questions.',
        descriptionAr: 'يحدّد أقصى عدد خيارات يمكن للطالب اختيارها في الاختيار من متعدد أو الاستطلاع.',
      },
      {
        name: 'acceptedAnswers',
        type: 'string[]',
        constraints: 'maxItems: 12, each maxLength: 120',
        descriptionEn: 'Case-insensitive accepted text responses for TYPE_ANSWER questions.',
        descriptionAr: 'قائمة الإجابات النصية المقبولة لأسئلة TYPE_ANSWER بدون حساسية لحالة الأحرف.',
      },
      {
        name: 'timeLimitSec',
        type: 'integer',
        constraints: '5–300',
        descriptionEn: 'Optional per-question countdown timer in seconds.',
        descriptionAr: 'مؤقت اختياري بالثواني لهذا السؤال.',
      },
      {
        name: 'tip',
        type: 'string',
        constraints: 'maxLength: 300',
        descriptionEn: 'Optional hint or explanation shown to learners.',
        descriptionAr: 'تلميح أو شرح اختياري يظهر للطلاب.',
      },
      {
        name: 'slideSubtitle',
        type: 'string',
        constraints: 'maxLength: 200',
        descriptionEn: 'Subtitle text shown under the headline on SLIDE items.',
        descriptionAr: 'عنوان فرعي يظهر أسفل العنوان الرئيسي للشريحة.',
      },
      {
        name: 'slideLayout',
        type: 'enum',
        constraints: 'SPOTLIGHT | KEY_TAKEAWAY | VOCAB_CARD | QUOTE',
        descriptionEn: 'Visual presentation layout for SLIDE cards.',
        descriptionAr: 'نمط العرض البصري لبطاقة الشريحة.',
      },
      {
        name: 'bullets',
        type: 'string[]',
        constraints: 'maxItems: 10, each maxLength: 220',
        descriptionEn: 'Bullet points displayed on SLIDE cards.',
        descriptionAr: 'نقاط مختصرة تُعرض داخل بطاقة الشريحة.',
      },
      {
        name: 'slideEmoji',
        type: 'string',
        constraints: 'maxLength: 12',
        descriptionEn: 'Optional decorative emoji shown on SLIDE cards.',
        descriptionAr: 'رمز تعبيري اختياري يظهر على بطاقة الشريحة.',
      },
      {
        name: 'slideAccent',
        type: 'enum',
        constraints: 'INDIGO | MINT | AMBER | CORAL',
        descriptionEn: 'Accent palette for SLIDE cards.',
        descriptionAr: 'لون التمييز لبطاقة الشريحة.',
      },
      {
        name: 'slideArabicNote',
        type: 'string',
        constraints: 'maxLength: 600',
        descriptionEn: 'Arabic helper note shown cleanly with RTL direction on SLIDE cards.',
        descriptionAr: 'ملاحظة عربية مساعدة تُعرض باتجاه RTL على الشريحة.',
      },
      {
        name: 'imageUrl',
        type: 'string',
        constraints: 'https://, http://, or /path (max 1000)',
        descriptionEn: 'Optional inline image URL displayed with the question or slide.',
        descriptionAr: 'رابط صورة اختياري يُعرض مع السؤال أو الشريحة.',
      },
      {
        name: 'imageCaption',
        type: 'string',
        constraints: 'maxLength: 180',
        descriptionEn: 'Optional caption beneath imageUrl.',
        descriptionAr: 'تعليق نصي اختياري أسفل الصورة.',
      },
    ],
  },
  {
    id: 'playlistItem',
    titleEn: 'playlistItem',
    titleAr: 'عنصر قائمة الجلسة (playlistItem)',
    summaryEn: 'Live session agenda item pushed to spotlight, slides viewer, or speaking prompts inside Live Classroom.',
    summaryAr: 'عنصر في جدول الجلسة المباشرة يُعرض في منطقة التركيز أو عارض الشرائح أو فقرات التحدّث.',
    attributes: [
      {
        name: 'id',
        type: 'string',
        constraints: 'maxLength: 64 ([a-zA-Z0-9_-])',
        descriptionEn: 'Optional unique item ID. Regenerated automatically on import to prevent collisions when requested.',
        descriptionAr: 'معرّف اختياري فريد، ويمكن إعادة توليده تلقائياً عند الاستيراد لتجنب التعارض.',
      },
      {
        name: 'kind',
        type: 'enum',
        required: true,
        constraints: 'TRANSCRIPT | QUIZ | SPEAKING | NOTE | ROLEPLAY | GAME | SLIDES | MEDIA',
        descriptionEn: 'Playlist item type controlling icon, controls, and rendering behavior.',
        descriptionAr: 'نوع العنصر الذي يحدّد الأيقونة والأدوات وطريقة العرض.',
      },
      {
        name: 'title',
        type: 'string',
        required: true,
        constraints: 'maxLength: 100',
        descriptionEn: 'Headline shown in the playlist queue and spotlight bar.',
        descriptionAr: 'عنوان العنصر داخل القائمة ومنطقة التركيز.',
      },
      {
        name: 'speaker',
        type: 'string',
        constraints: 'maxLength: 48',
        descriptionEn: 'Optional speaker label on TRANSCRIPT items (e.g. "Tutor", "Narrator").',
        descriptionAr: 'اسم المتحدث الاختياري لعناصر TRANSCRIPT.',
      },
      {
        name: 'body',
        type: 'string',
        constraints: 'maxLength: 8000',
        descriptionEn: 'Main transcript text, tutor note, or speaking prompt instructions.',
        descriptionAr: 'نص الحوار أو الملاحظة أو تعليمات نشاط التحدّث.',
      },
      {
        name: 'refId',
        type: 'string',
        constraints: 'maxLength: 128 ([a-zA-Z0-9_-])',
        descriptionEn: 'Optional ID linking to an existing chamber QUIZ, ROLEPLAY, or GAME pack.',
        descriptionAr: 'معرّف اختياري لربط العنصر باختبار أو مشهد أو لعبة محفوظة في القاعة.',
      },
      {
        name: 'lessonId',
        type: 'string',
        constraints: 'maxLength: 128 ([a-zA-Z0-9_-])',
        descriptionEn: 'Optional ID linking this playlist step to a TutorLesson for guided lesson-to-playlist flows.',
        descriptionAr: 'معرّف اختياري يربط عنصر القائمة بدرس محدد لبناء مسار تعليمي متكامل.',
      },
      {
        name: 'stepTag',
        type: 'enum',
        constraints: 'WARMUP | LEARN | VOCAB | PRACTICE | QUIZ | RECAP',
        descriptionEn: 'Optional instructional phase tag shown in the live session progress stepper.',
        descriptionAr: 'وسم المرحلة التعليمية الاختياري الذي يظهر في شريط تقدّم الجلسة المباشرة.',
      },
      {
        name: 'imageUrl',
        type: 'string',
        constraints: 'https://, http://, or /path (max 1000)',
        descriptionEn: 'Optional inline image URL rendered on the item.',
        descriptionAr: 'رابط صورة اختياري يظهر داخل العنصر.',
      },
      {
        name: 'mediaCaption',
        type: 'string',
        constraints: 'maxLength: 200',
        descriptionEn: 'Optional caption shown beneath imageUrl.',
        descriptionAr: 'تعليق اختياري يظهر أسفل الصورة.',
      },
      {
        name: 'attachments',
        type: 'attachment[]',
        constraints: 'maxItems: 12',
        descriptionEn: 'Optional external resource chips (Slides, PDF, Audio, Video, Docs, Links).',
        descriptionAr: 'روابط خارجية اختيارية لمواد الدرس (شرائح، PDF، صوت، فيديو، مستندات).',
      },
      {
        name: 'slides',
        type: 'playlistSlide[]',
        constraints: 'maxItems: 30',
        descriptionEn: 'Optional inline slide deck navigable directly inside the Live Classroom.',
        descriptionAr: 'مجموعة شرائح مدمجة يمكن التنقل بينها مباشرة داخل الجلسة.',
      },
      {
        name: 'visibleToStudents',
        type: 'boolean',
        defaultValue: 'false',
        descriptionEn: 'When false, only tutors/co-hosts see the item until revealed live.',
        descriptionAr: 'عندما تكون false يرى المعلم والمساعد فقط العنصر حتى إظهاره للطلاب.',
      },
      {
        name: 'speakingAccess',
        type: 'enum',
        constraints: 'APPROVED_ONLY | OPEN',
        defaultValue: '"APPROVED_ONLY"',
        descriptionEn: 'Microphone permission gate for SPEAKING playlist items.',
        descriptionAr: 'صلاحية فتح المايك لعناصر التحدّث SPEAKING.',
      },
      {
        name: 'order',
        type: 'integer',
        constraints: 'minimum: 0',
        descriptionEn: 'Zero-based display sort order (re-indexed sequentially during sanitization).',
        descriptionAr: 'ترتيب العرض ويبدأ من 0 (يُعاد ترتيبه تلقائياً عند التحقق).',
      },
    ],
  },
  {
    id: 'attachment',
    titleEn: 'attachment',
    titleAr: 'المرفق (attachment)',
    summaryEn: 'External material link inside playlistItem.attachments.',
    summaryAr: 'رابط مادة خارجية داخل مصفوفة playlistItem.attachments.',
    attributes: [
      {
        name: 'label',
        type: 'string',
        required: true,
        constraints: 'maxLength: 80',
        defaultValue: '"Material"',
        descriptionEn: 'Short button label displayed to tutors and students.',
        descriptionAr: 'اسم الرابط القصير المعروض للمعلم والطلاب.',
      },
      {
        name: 'url',
        type: 'string',
        required: true,
        constraints: 'https://, http://, or /path (max 1000)',
        descriptionEn: 'Destination URL. Unsafe schemes are stripped during validation.',
        descriptionAr: 'رابط الملف أو المورد. تُحذف البروتوكولات غير الآمنة عند التحقق.',
      },
      {
        name: 'type',
        type: 'enum',
        constraints: 'SLIDES | PDF | AUDIO | VIDEO | IMAGE | DOC | LINK | FILE',
        defaultValue: '"LINK"',
        descriptionEn: 'Icon and category tag for the attachment.',
        descriptionAr: 'نوع المرفق لتحديد الأيقونة المناسبة.',
      },
    ],
  },
  {
    id: 'playlistSlide',
    titleEn: 'playlistSlide',
    titleAr: 'شريحة القائمة (playlistSlide)',
    summaryEn: 'Individual navigable card inside playlistItem.slides (with tutor-only speaker notes).',
    summaryAr: 'بطاقة شريحة فردية داخل playlistItem.slides مع دعم ملاحظات خاصة بالمعلم.',
    attributes: [
      {
        name: 'title',
        type: 'string',
        constraints: 'maxLength: 120',
        descriptionEn: 'Slide headline.',
        descriptionAr: 'عنوان الشريحة.',
      },
      {
        name: 'subtitle',
        type: 'string',
        constraints: 'maxLength: 180',
        descriptionEn: 'Secondary heading beneath the title.',
        descriptionAr: 'عنوان فرعي أسفل العنوان الرئيسي.',
      },
      {
        name: 'body',
        type: 'string',
        constraints: 'maxLength: 4000',
        descriptionEn: 'Main paragraph content.',
        descriptionAr: 'النص الرئيسي للشريحة.',
      },
      {
        name: 'bullets',
        type: 'string[]',
        constraints: 'maxItems: 10, each maxLength: 220',
        descriptionEn: 'Structured bullet points.',
        descriptionAr: 'قائمة نقاط منظّمة داخل الشريحة.',
      },
      {
        name: 'arabicNote',
        type: 'string',
        constraints: 'maxLength: 800',
        descriptionEn: 'Optional Arabic explanation displayed in RTL.',
        descriptionAr: 'ملاحظة عربية مساعدة تُعرض باتجاه RTL.',
      },
      {
        name: 'imageUrl',
        type: 'string',
        constraints: 'https://, http://, or /path (max 1000)',
        descriptionEn: 'Optional image URL shown on the slide.',
        descriptionAr: 'رابط صورة اختياري داخل الشريحة.',
      },
      {
        name: 'imageCaption',
        type: 'string',
        constraints: 'maxLength: 180',
        descriptionEn: 'Caption below the slide image.',
        descriptionAr: 'تعليق نصي أسفل صورة الشريحة.',
      },
      {
        name: 'notes',
        type: 'string',
        constraints: 'maxLength: 1500',
        descriptionEn: 'Tutor-only speaker notes (hidden from students during live class).',
        descriptionAr: 'ملاحظات خاصة بالمعلم فقط وتبقى مخفية عن الطلاب أثناء البث.',
      },
      {
        name: 'layout',
        type: 'enum',
        constraints: 'SPOTLIGHT | KEY_TAKEAWAY | VOCAB_CARD | QUOTE',
        descriptionEn: 'Visual slide template.',
        descriptionAr: 'تخطيط عرض الشريحة.',
      },
      {
        name: 'accent',
        type: 'enum',
        constraints: 'INDIGO | MINT | AMBER | CORAL',
        descriptionEn: 'Color accent theme.',
        descriptionAr: 'لون التمييز البصري للشريحة.',
      },
      {
        name: 'emoji',
        type: 'string',
        constraints: 'maxLength: 12',
        descriptionEn: 'Optional emoji emblem.',
        descriptionAr: 'رمز تعبيري اختياري.',
      },
    ],
  },
];

export const ENUM_DOCS: EnumDocItem[] = [
  {
    name: 'kind (pack)',
    values: ['LESSON', 'QUIZ', 'PLAYLIST', 'BUNDLE'],
    descriptionEn: 'Top-level .lingoclub.json envelope category.',
    descriptionAr: 'نوع ملف الحزمة على المستوى الجذري.',
  },
  {
    name: 'status',
    values: ['DRAFT', 'PUBLISHED'],
    descriptionEn: 'Visibility state for lessons and quizzes.',
    descriptionAr: 'حالة النشر للدروس والاختبارات.',
  },
  {
    name: 'quizQuestion.type',
    values: ['MULTIPLE_CHOICE', 'TRUE_FALSE', 'TYPE_ANSWER', 'POLL', 'SLIDE'],
    descriptionEn: 'Supported question & presentation slide formats.',
    descriptionAr: 'أنواع الأسئلة والشرائح المدعومة داخل الاختبارات.',
  },
  {
    name: 'playlistItem.kind',
    values: ['TRANSCRIPT', 'QUIZ', 'SPEAKING', 'NOTE', 'ROLEPLAY', 'GAME', 'SLIDES', 'MEDIA'],
    descriptionEn: 'Agenda item types in the Live Classroom playlist.',
    descriptionAr: 'أنواع العناصر داخل قائمة الجلسة المباشرة.',
  },
  {
    name: 'attachment.type',
    values: ['SLIDES', 'PDF', 'AUDIO', 'VIDEO', 'IMAGE', 'DOC', 'LINK', 'FILE'],
    descriptionEn: 'Supported attachment resource categories.',
    descriptionAr: 'فئات المرفقات الخارجية المدعومة.',
  },
  {
    name: 'slideLayout',
    values: ['SPOTLIGHT', 'KEY_TAKEAWAY', 'VOCAB_CARD', 'QUOTE'],
    descriptionEn: 'Presentation layout styles for quiz and playlist slides.',
    descriptionAr: 'أنماط العرض للشرائح التعليمية.',
  },
  {
    name: 'slideAccent',
    values: ['INDIGO', 'MINT', 'AMBER', 'CORAL'],
    descriptionEn: 'Curated accent color tokens for slide cards.',
    descriptionAr: 'الألوان المخصّصة لتمييز بطاقات الشرائح.',
  },
  {
    name: 'speakingAccess',
    values: ['APPROVED_ONLY', 'OPEN'],
    descriptionEn: 'Microphone speaking gate for SPEAKING playlist items.',
    descriptionAr: 'نظام صلاحية التحدث لعناصر المحادثة.',
  },
];

export const BUILT_IN_FEATURE_GROUPS: BuiltInFeatureGroup[] = [
  {
    id: 'tutor-chamber',
    titleEn: 'Tutor Chamber & Roster Management',
    titleAr: 'قاعة المعلم وإدارة الطلاب',
    summaryEn: 'Private approval-gated cohorts with instant QR onboarding, role controls, and student records.',
    summaryAr: 'فصول خاصة بنظام موافقة مسبقة، انضمام فوري عبر رمز QR، وصلاحيات واضحة وسجلات للطلاب.',
    items: [
      {
        nameEn: 'QR Code Join & Projector Mode',
        nameAr: 'الانضمام برمز QR ووضع العرض الكبير',
        codeTag: 'ChamberQrModal',
        detailEn: 'Generates scannable QR codes encoding /?view=tutor&join=CODE, supports high-res PNG download, Copy Code/Link, and fullscreen projector display right from the chamber or live stage.',
        detailAr: 'يولّد رمز QR جاهزاً للمسح يحمل رابط الدعوة مباشرة مع تنزيل PNG عالي الدقة ووضع العرض الكبير داخل القاعة أو أثناء البث المباشر.',
      },
      {
        nameEn: '6-Character Invite Codes & Approval Queue',
        nameAr: 'رموز دعوة من 6 أحرف وقائمة الموافقات',
        codeTag: 'TUTOR / CO_HOST / STUDENT',
        detailEn: 'Uses unambiguous uppercase codes (no O/0/I/1). Pending requests wait for tutor/co-host approval before accessing chamber content.',
        detailAr: 'رموز واضحة بدون أحرف ملتبسة، مع قائمة انتظار لموافقة المعلم أو المساعد قبل الدخول للمحتوى.',
      },
      {
        nameEn: 'Student Records & Auto Attendance',
        nameAr: 'سجلات الطلاب والحضور التلقائي',
        detailEn: 'Combines status tags (NEW, ON_TRACK, STAR, NEEDS_SUPPORT), tutor notes, quiz averages, completed lessons, assigned roleplay roles, and automatic attendance increments when live sessions end.',
        detailAr: 'يجمع حالة الطالب وملاحظات المعلم ومتوسط الاختبارات والدروس المكتملة والأدوار المعيّنة وتحديث الحضور تلقائياً عند إنهاء الجلسة.',
      },
      {
        nameEn: 'Pack Import/Export & Live Validator',
        nameAr: 'استيراد/تصدير الحزم وأداة التحقق المباشرة',
        codeTag: '.lingoclub.json',
        detailEn: 'Drag-and-drop or paste JSON packs up to 1.5 MB with real-time checks (Size, JSON syntax, Format, Version, Content), unsafe URL stripping warnings, optional Draft-only import, and VS Code schema support.',
        detailAr: 'سحب وإفلات أو لصق ملفات JSON حتى 1.5 ميجابايت مع فحص فوري للحجم والصيغة والإصدار والمحتوى وتحذيرات الروابط وخيار الاستيراد كمسودة.',
      },
      {
        nameEn: 'AI Starter Pack Builder',
        nameAr: 'مولّد الحزمة التعليمية التمهيدية',
        detailEn: 'Generates draft bilingual Lesson + Quiz + Vocabulary Game packs for a chosen topic and level in one click (when server AI is configured).',
        detailAr: 'ينشئ مسودة درس واختبار ولعبة مفردات ثنائية اللغة لأي موضوع ومستوى بنقرة واحدة.',
      },
    ],
  },
  {
    id: 'live-stage',
    titleEn: 'Live Classroom Stage',
    titleAr: 'منصة الفصل المباشر',
    summaryEn: 'Real-time WebSocket classroom state paired with optional Agora voice rooms for 10+ learners.',
    summaryAr: 'حالة صف لحظية عبر WebSocket مع دعم غرف صوتية لأكثر من 10 طلاب.',
    items: [
      {
        nameEn: 'Multi-Page Whiteboard',
        nameAr: 'سبورة تفاعلية متعددة الصفحات',
        detailEn: 'Up to 12 pages (1200×700 virtual canvas), pen, highlighter, eraser, line, arrow, rect, ellipse, text, live laser pointer, undo/redo, lesson card backgrounds, handwriting-to-text, and PNG export.',
        detailAr: 'حتى 12 صفحة مع قلم وتظليل وممحاة وأشكال ونصوص ومؤشر ليزر وتراجع/إعادة وخلفيات دروس وتحويل الكتابة اليدوية لنص وتنزيل PNG.',
      },
      {
        nameEn: 'Audio Controls & Speaking Queue',
        nameAr: 'التحكم الصوتي وطابور التحدث',
        detailEn: 'Raise Hand queue with Call Next, Mute All, Open Mic toggle, Push-to-Talk (PTT) hold mode, Listen-Only fallback, and network quality diagnostics popover.',
        detailAr: 'رفع اليد مع استدعاء التالي، كتم الجميع، المايك المفتوح، وضع اضغط للتحدث، وضع الاستماع فقط، ومؤشر جودة الاتصال.',
      },
      {
        nameEn: 'Live Turn Quiz Queue',
        nameAr: 'الاختبار المباشر بالأدوار',
        detailEn: 'Host pushes any chamber quiz live with student turn queue, reveal/hide answer toggles, multi-select responses, and per-quiz privacy toggle (shareStudentAnswers).',
        detailAr: 'إرسال أي اختبار مباشرة مع طابور أدوار وإظهار/إخفاء الإجابة ودعم الاختيار المتعدد والتحكم في خصوصية إجابات الطلاب.',
      },
      {
        nameEn: 'Playlist Spotlight & Unknown Words',
        nameAr: 'منطقة التركيز وحفظ الكلمات الجديدة',
        detailEn: 'Step through transcripts, inline slides, media attachments, and speaking prompts. Students can bookmark unfamiliar words directly into their personal Unknown Words list.',
        detailAr: 'التنقل بين النصوص والشرائح والمرفقات وأنشطة التحدث مع حفظ الكلمات غير المعروفة مباشرة في قائمة الطالب.',
      },
      {
        nameEn: 'Quick Polls, Timer, Reactions & Recap',
        nameAr: 'التصويت السريع، المؤقت، التفاعلات والملخص',
        detailEn: 'Launch instant polls, synced countdown timers with +1m / Pause / Resume, floating emoji reactions, Focus Mode, and post-session recap modal with homework items.',
        detailAr: 'استطلاعات فورية ومؤقت متزامن وتفاعلات تعبيرية ووضع التركيز ونافذة ملخص الجلسة مع الواجبات.',
      },
    ],
  },
  {
    id: 'roleplay-templates',
    titleEn: 'Built-In Roleplay Templates & Stage',
    titleAr: 'قوالب تمثيل الأدوار المدمجة',
    summaryEn: '4 ready-made multilingual templates plus curated English scenarios, role assignments, turn queue, and plot twists.',
    summaryAr: '4 قوالب جاهزة متعددة اللغات بالإضافة إلى سيناريوهات إنجليزية منسّقة وتعيين أدوار ومفاجآت للمشهد.',
    items: [
      {
        nameEn: 'Damascus Café (في المقهى الدمشقي)',
        nameAr: 'في المقهى الدمشقي',
        codeTag: 'tpl_ar_damascus_cafe · AR',
        detailEn: '2 roles (Host, Guest), 4 dialogue lines with hints, 2 plot twists for polite ordering.',
        detailAr: 'دوران (صاحب المقهى، الضيف)، 4 أسطر حوار مع تلميحات، ومفاجأتان للمشهد.',
      },
      {
        nameEn: 'Arabic Job Interview (مقابلة عمل بالعربية)',
        nameAr: 'مقابلة عمل بالعربية',
        codeTag: 'tpl_ar_job_interview · AR',
        detailEn: '3 roles (Interviewer, Candidate, Observer), 5 lines, 2 interview plot twists.',
        detailAr: '3 أدوار (مدير التوظيف، المرشّح، ملاحظ الأداء)، 5 أسطر، ومفاجأتان.',
      },
      {
        nameEn: 'Airport Check-In Desk',
        nameAr: 'مكتب تسجيل الوصول في المطار',
        codeTag: 'tpl_en_airport_checkin · EN',
        detailEn: '2 roles (Check-In Agent, Traveler), 4 lines, 2 travel problem plot twists.',
        detailAr: 'دوران (موظف التسجيل، المسافر)، 4 أسطر، ومفاجأتان عمليتان.',
      },
      {
        nameEn: 'Doctor Visit · زيارة الطبيب',
        nameAr: 'زيارة الطبيب · Doctor Visit',
        codeTag: 'tpl_bi_doctor_visit · BILINGUAL',
        detailEn: '2 bilingual roles (Doctor, Patient), 4 parallel EN/AR lines, 1 allergy twist.',
        detailAr: 'دوران ثنائيا اللغة (الطبيب، المريض)، 4 أسطر مزدوجة، ومفاجأة حساسية دوائية.',
      },
    ],
  },
  {
    id: 'chamber-games',
    titleEn: 'Built-In Chamber Games',
    titleAr: 'ألعاب القاعة المدمجة',
    summaryEn: 'Interactive vocabulary games runnable from custom packs or instant lesson vocab, solo or live race.',
    summaryAr: 'ألعاب مفردات تفاعلية تعمل من الحزم المخصّصة أو مباشرة من مفردات الدروس، فردياً أو في سباق مباشر.',
    items: [
      {
        nameEn: 'Pair Match',
        nameAr: 'مطابقة الأزواج',
        codeTag: 'VOCAB_MATCH',
        detailEn: 'Match each term card with its matching clue/Arabic meaning as quickly as possible.',
        detailAr: 'طابق كل كلمة بمعناها أو تلميحها الصحيح بأسرع وقت.',
      },
      {
        nameEn: 'Word Scramble',
        nameAr: 'ترتيب الحروف',
        codeTag: 'WORD_SCRAMBLE',
        detailEn: 'Tap scrambled letters/words in order to build the target term.',
        detailAr: 'رتّب الحروف أو الكلمات لتكوين المصطلح المستهدف.',
      },
      {
        nameEn: 'Speed Blitz',
        nameAr: 'سباق السرعة',
        codeTag: 'SPEED_BLITZ',
        detailEn: 'Rapid-fire 4-choice rounds with streak multipliers and timed bonus.',
        detailAr: 'جولات اختيار من متعدد سريعة مع مضاعفات السلسلة.',
      },
      {
        nameEn: 'Missing Word',
        nameAr: 'الكلمة المفقودة',
        codeTag: 'MISSING_WORD',
        detailEn: 'Pick the word that completes each sentence or contextual clue.',
        detailAr: 'اختر الكلمة المناسبة لإكمال الجملة أو السياق.',
      },
    ],
  },
  {
    id: 'studios',
    titleEn: 'Standalone Learning Studios & Modes',
    titleAr: 'الاستوديوهات والأنشطة المدمجة',
    summaryEn: 'Additional built-in learning rooms accessible outside Tutor Chamber.',
    summaryAr: 'استوديوهات وألعاب مدمجة متاحة داخل التطبيق خارج قاعة المعلم.',
    items: [
      {
        nameEn: 'Quiz Clash & Quiz Studio',
        nameAr: 'ساحة المسابقات واستوديو الاختبارات',
        codeTag: '?view=quiz',
        detailEn: 'Host multiplayer quizzes by 6-char room PIN, import CSV/JSON packs, and track live leaderboards.',
        detailAr: 'استضافة مسابقات جماعية برمز من 6 أحرف، استيراد اختبارات، ولوحة متصدرين لحظية.',
      },
      {
        nameEn: 'Interactive Arcade',
        nameAr: 'صالة الأركيد التفاعلية',
        codeTag: '?view=arcade',
        detailEn: 'Includes multiplayer party mini-games, Chess, Uno, Tarneeb, and host-controlled arcade rooms.',
        detailAr: 'تضم ألعاباً جماعية وشطرنج وأونو وطرنيب وغرفاً بإشراف المضيف.',
      },
      {
        nameEn: 'Weekly 200-Word Quest & SRS',
        nameAr: 'تحدي الـ 200 كلمة والمراجعة المتباعدة',
        codeTag: '?view=curriculum',
        detailEn: 'Spaced-repetition drills, daily SRS due counter, weekly word targets, and audio pronunciation.',
        detailAr: 'تمارين مراجعة متباعدة، عدّاد المراجعة اليومي، وأهداف أسبوعية مع النطق الصوتي.',
      },
      {
        nameEn: 'Flashcards, Puzzles & Dictionary',
        nameAr: 'البطاقات، الألغاز والقاموس الثنائي',
        codeTag: '?view=cards | puzzles | dictionary',
        detailEn: 'Flashcard decks, Word Forge puzzles, bilingual stories (audiobooks), Taboo/Charades guessing, Speaking Clash, Roleplay Stage, and 18.5K bilingual dictionary.',
        detailAr: 'بطاقات تعليمية، ألغاز كلمات، قصص صوتية، تابو وتمثيل، حلبة التحدّث، مسرح المحادثة، وقاموس يضم 18.5 ألف كلمة.',
      },
    ],
  },
  {
    id: 'roles_sync_ios',
    titleEn: 'Account Roles, Quick Dock, Choice Limits & iPhone Sync',
    titleAr: 'أدوار الحسابات، الشريط السريع، حدود الاختيارات وتوافق آيفون',
    summaryEn: 'Key updates for Tutor-only governance, zero-reload join requests, live accessibility, and iOS reliability.',
    summaryAr: 'ملخص التحديثات لحوكمة حسابات المعلمين، قبول الطلاب الفوري، الشريط السريع، وتحسينات آيفون.',
    items: [
      {
        nameEn: 'Tutor, Student & Hobbyist Roles',
        nameAr: 'أدوار المعلم والطالب والهاوي',
        codeTag: 'accountRole: TUTOR | STUDENT | HOBBYIST',
        detailEn: 'Tutors have full access including Create Chamber & Docs. Students can join chambers and play Arcade/quizzes without creating chambers. Hobbyists play all games, quizzes, and public rooms without teaching clutter. Existing chamber creators auto-migrate to TUTOR and enrolled learners to STUDENT.',
        detailAr: 'المعلم يملك جميع الصلاحيات مع التوثيق. الطالب ينضم للقاعات ويلعب الأركيد بدون إنشاء قاعات. الهاوي يستمتع بالألعاب والاختبارات بدون أدوات التدريس. الحسابات السابقة تُصنّف تلقائياً معلم/طالب حسب قاعاتها.',
      },
      {
        nameEn: 'Zero-Reload Join Requests',
        nameAr: 'طلبات الانضمام الفورية بدون إعادة تحميل',
        codeTag: 'pendingJoinRequests',
        detailEn: 'A global real-time watcher listens to all chambers you manage across the Hub, navigation badges, and inside the Live Classroom Stage with 1-tap Approve/Decline and instant toast alerts.',
        detailAr: 'مراقب لحظي يتابع طلبات الانضمام في جميع القاعات ويعرض شارة عدّاد وتنبيه فوري مع أزرار قبول/رفض مباشرة داخل الغرفة أو الصفحة الرئيسية.',
      },
      {
        nameEn: 'Pinned Live Quick-Access Dock',
        nameAr: 'الشريط السريع المثبّت في الجلسة',
        codeTag: '.lc-quick-dock',
        detailEn: 'Stays above the mobile bottom bar and laptop viewport edge so students and tutors always have 1-tap Raise Hand, Playlist drawer, Chat drawer (with unread badge), Reactions tray, and Tutor Requests.',
        detailAr: 'شريط عائم يثبت أسفل الشاشة على الجوال والحاسوب للوصول الفوري إلى رفع اليد، القائمة، الدردشة مع عدّاد غير المقروء، التفاعلات، وطلبات الطلاب.',
      },
      {
        nameEn: 'Multi-Select Quiz & Poll Choice Limits',
        nameAr: 'حدود عدد الاختيارات في الاختبارات والتصويت',
        codeTag: 'maxSelections',
        detailEn: 'Both turn-based live quizzes and Quick Polls support tutor-defined maxSelections enforced server-side on Express/ws and Cloudflare Durable Objects, with live "Selected X of Y" indicators.',
        detailAr: 'يدعم كل من الاختبارات المباشرة والتصويت السريع تحديد الحد الأقصى لاختيارات الطالب مع فرض الحد على الخادم وعرض عدّاد واضح.',
      },
      {
        nameEn: 'iPhone Pronunciation & Cache Recovery',
        nameAr: 'تحسين النطق والتخزين المؤقت على آيفون',
        codeTag: 'ttsSpeaker + persistentSingleTabManager',
        detailEn: 'All pronunciation triggers route through iOS-safe ttsSpeaker with stuck-queue resume recovery, 16px mobile inputs prevent Safari auto-zoom, pageshow listeners resync after switching apps, and iOS Home Screen standalone users see a helpful dictation tip.',
        detailAr: 'يمر النطق عبر ttsSpeaker الآمن لـ iOS مع استئناف قائمة النطق العالقة، ومنع التكبير التلقائي في Safari، ومزامنة فورية عند العودة للتطبيق عبر pageshow.',
      },
    ],
  },
];

export const LIVE_STAGE_SHORTCUTS: ShortcutDocItem[] = [
  { key: 'M', scope: 'ALL', descriptionEn: 'Mute / unmute microphone', descriptionAr: 'كتم / تشغيل المايك' },
  { key: 'F', scope: 'ALL', descriptionEn: 'Toggle focus mode (Esc exits)', descriptionAr: 'تبديل وضع التركيز (Esc للخروج)' },
  { key: '?', scope: 'ALL', descriptionEn: 'Show / hide shortcuts dialog', descriptionAr: 'إظهار / إخفاء قائمة الاختصارات' },
  { key: 'B', scope: 'HOST', descriptionEn: 'Show / hide whiteboard', descriptionAr: 'إظهار / إخفاء السبورة' },
  { key: 'P', scope: 'HOST', descriptionEn: 'Open quick poll modal', descriptionAr: 'فتح نافذة التصويت السريع' },
  { key: 'T', scope: 'HOST', descriptionEn: 'Open class timer modal', descriptionAr: 'فتح نافذة المؤقت' },
  { key: 'Q', scope: 'HOST', descriptionEn: 'Open quiz picker', descriptionAr: 'فتح قائمة الاختبارات' },
  { key: 'R', scope: 'HOST', descriptionEn: 'Open roleplay picker', descriptionAr: 'فتح قائمة تمثيل الأدوار' },
  { key: 'G', scope: 'HOST', descriptionEn: 'Open live game picker', descriptionAr: 'فتح قائمة الألعاب المباشرة' },
  { key: 'Alt+← / →', scope: 'HOST', descriptionEn: 'Step playlist spotlight item', descriptionAr: 'التنقل بين عناصر قائمة الجلسة' },
];

export const APP_URL_ROUTES: UrlDocItem[] = [
  {
    path: '/docs  (or /?view=docs  or #/docs)',
    descriptionEn: 'Tutor-only interactive reference for .lingoclub.json packs, built-in features, account roles, Quick Dock, and live tools (hidden and blocked for Students, Hobbyists, and signed-out visitors).',
    descriptionAr: 'مرجع تفاعلي مخصص لحسابات المعلمين فقط يشرح ملفات .lingoclub.json والمزايا والأدوار والأدوات المباشرة (مغلق أمام الطلاب والهواة والزوار).',
  },
  {
    path: '/schemas/lingoclub-pack.schema.json',
    descriptionEn: 'Draft-07 JSON Schema for VS Code autocomplete, hover docs, and validation of .lingoclub.json files.',
    descriptionAr: 'مخطط JSON Schema (Draft-07) لتفعيل الإكمال التلقائي والتحقق داخل VS Code.',
  },
  {
    path: '/?view=tutor&join=ABCDEF',
    descriptionEn: 'Direct Tutor Chamber invite link (also encoded inside every QR code). Preserves the join code across Google sign-in.',
    descriptionAr: 'رابط الدعوة المباشر لقاعة المعلم (يُضمّن تلقائياً داخل رمز QR) مع حفظ الرمز أثناء تسجيل الدخول.',
  },
  {
    path: '/?view=home | quiz | arcade | curriculum | audiobooks | chat | profile | puzzles | cards | guessing | roleplay | speaking | dictionary | tutor',
    descriptionEn: 'Direct query shortcut to open any built-in studio or view.',
    descriptionAr: 'اختصارات مباشرة لفتح أي استوديو أو شاشة داخل التطبيق.',
  },
  {
    path: '/?autostart=1',
    descriptionEn: 'Skips the login landing screen directly into Home view.',
    descriptionAr: 'يتجاوز شاشة الدخول ويفتح الصفحة الرئيسية مباشرة.',
  },
];
