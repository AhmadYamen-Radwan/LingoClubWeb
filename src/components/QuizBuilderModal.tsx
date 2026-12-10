import React, { useMemo, useState } from 'react';
import { CefrLevel, QuizPack, QuizQuestion, QuizQuestionType, SlideAccent, SlideLayout } from '../types';
import { CEFR_LEVELS } from '../utils/constants';
import { useApp } from '../context/AppContext';
import { getQuestionType, sanitizeMediaUrl, summarizeQuizComposition } from '../utils/quizLogic';
import { hasArabicChars, resolveTextDirection } from '../utils/gameLogic';
import { SyriaLiberationFlag } from './SyriaLiberationFlag';

const TYPE_META: Record<QuizQuestionType, { label: string; icon: string; badgeClass: string }> = {
  SLIDE: { label: 'Teaching Slide', icon: '🖼️', badgeClass: 'quiz-type-badge-slide' },
  MULTIPLE_CHOICE: { label: 'Multiple Choice', icon: '🟦', badgeClass: 'quiz-type-badge-mcq' },
  TRUE_FALSE: { label: 'True / False', icon: '⚖️', badgeClass: 'quiz-type-badge-tf' },
  TYPE_ANSWER: { label: 'Type Answer', icon: '⌨️', badgeClass: 'quiz-type-badge-type' },
  POLL: { label: 'Live Poll', icon: '📊', badgeClass: 'quiz-type-badge-poll' },
};

const PRESET_ARTWORK: Array<{ label: string; url: string }> = [
  { label: 'Quiz Stage', url: '/assets/img_quiz_arena.jpg' },
  { label: 'Blackwood Palace', url: '/assets/blackwood_palace.jpg' },
  { label: 'Roleplay', url: '/assets/img_roleplay_stage.jpg' },
  { label: 'Party Cards', url: '/assets/img_party_cards.jpg' },
  { label: 'Studio', url: '/assets/img_hero_studio.jpg' },
  { label: 'Mascot', url: '/assets/img_3d_lingo_mascot.jpg' },
];

function normalizeEditableCefr(raw?: string): string {
  const upper = String(raw || 'B1').toUpperCase();
  if (upper === 'A1' || upper === 'A2' || upper === 'B1' || upper === 'B2') {
    return upper;
  }
  return CefrLevel.B1;
}

function makeEmptyItem(type: QuizQuestionType, isArabic = false): QuizQuestion {
  if (type === 'SLIDE') {
    return {
      prompt: isArabic ? 'شريحة معرفية جديدة' : 'Key Lesson Spotlight',
      type: 'SLIDE',
      options: [],
      correctIndex: 0,
      timeLimitSec: 0,
      slideLayout: 'KEY_TAKEAWAY',
      slideAccent: 'INDIGO',
      slideEmoji: '✨',
      slideSubtitle: isArabic ? 'ملخص سريع قبل الأسئلة التفاعلية' : 'Quick visual takeaway before the next question',
      bullets: isArabic
        ? ['نقطة رئيسية أولى تشرح الفكرة بوضوح', 'مثال تطبيقي سريع للفريق']
        : ['Highlight the key rule or concept clearly', 'Give one memorable real-life example'],
      slideArabicNote: isArabic ? 'ملاحظة مساعدة للمشاركين قبل بدء التحدي.' : 'ملاحظة عربية مساعدة لتثبيت المعنى.',
      tip: isArabic ? 'اضغط متابعة للانتقال!' : 'Press Continue when everyone is ready!',
    };
  }
  if (type === 'TRUE_FALSE') {
    return {
      prompt: isArabic ? 'صح أم خطأ: اكتب العبارة هنا' : 'True or False: Write your statement here',
      type: 'TRUE_FALSE',
      options: isArabic ? ['صحيح', 'خطأ'] : ['True', 'False'],
      correctIndex: 0,
      timeLimitSec: 18,
      tip: '',
    };
  }
  if (type === 'TYPE_ANSWER') {
    return {
      prompt: isArabic ? 'اكتب الإجابة القصيرة الصحيحة:' : 'Type the missing keyword:',
      type: 'TYPE_ANSWER',
      options: [isArabic ? 'الإجابة' : 'answer'],
      acceptedAnswers: [isArabic ? 'الإجابة' : 'answer'],
      correctIndex: 0,
      timeLimitSec: 25,
      tip: '',
    };
  }
  if (type === 'POLL') {
    return {
      prompt: isArabic ? 'تصويت الفريق: ما رأيك في...؟' : 'Quick Poll: What is your pick?',
      type: 'POLL',
      options: isArabic
        ? ['الخيار الأول', 'الخيار الثاني', 'الخيار الثالث', 'الخيار الرابع']
        : ['Option A', 'Option B', 'Option C', 'Option D'],
      correctIndex: 0,
      timeLimitSec: 18,
      tip: isArabic ? 'جولة تصويت مفتوحة بلا خصم نقاط!' : 'Open vote — no wrong answers!',
    };
  }
  return {
    prompt: isArabic ? 'اكتب سؤال الاختيار من متعدد هنا' : 'Write your multiple-choice question',
    type: 'MULTIPLE_CHOICE',
    options: isArabic ? ['الخيار ١', 'الخيار ٢', 'الخيار ٣', 'الخيار ٤'] : ['Option 1', 'Option 2', 'Option 3', 'Option 4'],
    correctIndex: 0,
    timeLimitSec: 20,
    tip: '',
  };
}

export const QuizBuilderModal: React.FC<{
  open: boolean;
  initialPack?: QuizPack | null;
  onClose: () => void;
  onPlaySolo?: (pack: QuizPack) => void;
  onHostLive?: (pack: QuizPack) => void;
}> = ({ open, initialPack, onClose, onPlaySolo, onHostLive }) => {
  const { profile, customQuizzes, saveCustomQuiz, updateCustomQuiz, toast, sfx } = useApp();

  const isEditingExistingCustom = Boolean(
    initialPack?.id &&
      (customQuizzes.some((q) => q.id === initialPack.id) || initialPack.source === 'CUSTOM')
  );

  const initialLang: 'EN' | 'AR' = initialPack?.language === 'AR' ? 'AR' : 'EN';
  const [title, setTitle] = useState(
    initialPack?.title
      ? `${initialPack.title}${!isEditingExistingCustom && initialPack.source !== 'AI' && initialPack.source !== 'OFFLINE' && initialPack.source !== 'NOTES' ? ' (Remix)' : ''}`
      : 'My Interactive Slide & Quiz Deck'
  );
  const [topic, setTopic] = useState(initialPack?.topic || 'Custom Studio');
  const [language, setLanguage] = useState<'EN' | 'AR'>(initialLang);
  const [isStoryline, setIsStoryline] = useState<boolean>(Boolean(initialPack?.isStoryline));
  const [cefrLevel, setCefrLevel] = useState<string>(
    normalizeEditableCefr(initialPack?.cefrLevel || profile.learningLevel || CefrLevel.B1)
  );
  const [items, setItems] = useState<QuizQuestion[]>(() =>
    initialPack?.questions?.length
      ? initialPack.questions.map((q) => ({
          ...q,
          type: getQuestionType(q),
          options: [...(q.options || [])],
          bullets: q.bullets ? [...q.bullets] : undefined,
          acceptedAnswers: q.acceptedAnswers ? [...q.acceptedAnswers] : undefined,
        }))
      : [makeEmptyItem('SLIDE', false), makeEmptyItem('MULTIPLE_CHOICE', false)]
  );
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [saving, setSaving] = useState(false);

  const safeIdx = Math.min(Math.max(0, selectedIdx), Math.max(0, items.length - 1));
  const activeItem = items[safeIdx] || items[0];
  const activeType = getQuestionType(activeItem);
  const summary = useMemo(() => summarizeQuizComposition(items), [items]);
  const activeMediaUrl = sanitizeMediaUrl(activeItem?.imageUrl);
  const hasInvalidMediaInput = Boolean(activeItem?.imageUrl?.trim()) && !activeMediaUrl;

  if (!open) return null;

  const updateActive = (patch: Partial<QuizQuestion>) => {
    setItems((prev) =>
      prev.map((q, idx) => (idx === safeIdx ? { ...q, ...patch } : q))
    );
  };

  const addItem = (type: QuizQuestionType) => {
    sfx.playClick();
    const nextItem = makeEmptyItem(type, language === 'AR');
    setItems((prev) => {
      const next = [...prev, nextItem];
      setSelectedIdx(next.length - 1);
      return next;
    });
  };

  const loadStarterTemplate = () => {
    sfx.playSuccess();
    const isAr = language === 'AR';
    const deck: QuizQuestion[] = isAr
      ? [
          makeEmptyItem('SLIDE', true),
          {
            prompt: 'صح أم خطأ: البدء بشريحة تمهيدية يرفع تركيز الفريق في الجولات السريعة.',
            type: 'TRUE_FALSE',
            options: ['صحيح', 'خطأ'],
            correctIndex: 0,
            timeLimitSec: 18,
            tip: 'صحيح! التمهيد البصري يثبّت المفاهيم قبل التحدي.',
          },
          {
            prompt: 'اكتب كلمة "إنجاز" أو "نجاح" لإكمال التحدي:',
            type: 'TYPE_ANSWER',
            options: ['إنجاز'],
            acceptedAnswers: ['إنجاز', 'نجاح', 'انجاز'],
            correctIndex: 0,
            timeLimitSec: 25,
            tip: 'أحسنت! يقبل النظام التطابق المرن للهجات والهمزات.',
          },
          makeEmptyItem('POLL', true),
          makeEmptyItem('MULTIPLE_CHOICE', true),
        ]
      : [
          makeEmptyItem('SLIDE', false),
          {
            prompt: 'True or False: Adding a Teaching Slide gives players helpful context before timed rounds.',
            type: 'TRUE_FALSE',
            options: ['True', 'False'],
            correctIndex: 0,
            timeLimitSec: 18,
            tip: 'True! Teaching slides have no countdown penalty.',
          },
          {
            prompt: 'Type the missing verb: "Let’s ____ out this puzzle together!"',
            type: 'TYPE_ANSWER',
            options: ['figure'],
            acceptedAnswers: ['figure', 'work', 'sort'],
            correctIndex: 0,
            timeLimitSec: 24,
            tip: 'Accepts figure, work, or sort.',
          },
          makeEmptyItem('POLL', false),
          makeEmptyItem('MULTIPLE_CHOICE', false),
        ];
    setItems(deck);
    setSelectedIdx(0);
    toast('Loaded interactive Slide + Mixed Quiz template!', 'info');
  };

  const loadCrimeStorylineTemplate = () => {
    sfx.playSuccess();
    const isAr = language === 'AR';
    const deck: QuizQuestion[] = isAr
      ? [
          {
            prompt: 'الفصل الأول: اختفاء المفتاح الذهبي في قصر بلاكوود',
            type: 'SLIDE',
            options: [],
            correctIndex: 0,
            timeLimitSec: 0,
            imageUrl: '/assets/blackwood_palace.jpg',
            imageCaption: 'مشهد البداية — القصر المسائي',
            slideLayout: 'SPOTLIGHT',
            slideAccent: 'AMBER',
            slideEmoji: '🕵️',
            slideSubtitle: 'اقرأ ملخص الجريمة قبل الإجابة عن الدليل الأول.',
            bullets: [
              'سُمِع صوت إنذار القصر عند الساعة ١١:٤٠ مساءً',
              'زجاج البوابة مكسور نحو الخارج وليس للداخل',
              'البصمات الوحيدة تخص شخصاً يحمل قفازاً مخملياً',
            ],
            slideArabicNote: 'تأكّد من قراءة كافة القرائن ثم اضغط أنهيت القراءة.',
            tip: 'اضغط أنهيت القراءة ليفتح المضيف السؤال الأول!',
          },
          {
            prompt: 'ماذا يكشف تناثر الزجاج نحو خارج البوابة؟',
            type: 'MULTIPLE_CHOICE',
            options: [
              'كُسر الزجاج من داخل القصر لتمويه الجريمة',
              'هبت عاصفة من الخارج',
              'أُلقي الزجاج من السطح',
              'لا توجد علاقة بالسرقة',
            ],
            correctIndex: 0,
            timeLimitSec: 20,
            tip: 'تطاير الشظايا للخارج يثبت ضربة من الداخل.',
          },
          {
            prompt: 'الفصل الثاني: رسالة سرية في مكتب المحقق',
            type: 'SLIDE',
            options: [],
            correctIndex: 0,
            timeLimitSec: 0,
            slideLayout: 'KEY_TAKEAWAY',
            slideAccent: 'CORAL',
            slideEmoji: '🔍',
            slideSubtitle: 'التحول المفاجئ قبل توجيه الاتهام الأخير.',
            bullets: [
              'المشتبه به قدم تذكرة سفر مثبتة بالوقت نفسه',
              'أصبح فنجان الشاي ما يزال ساخناً عند وصول الشرطة',
            ],
            slideArabicNote: 'استعد للسؤال الختامي بعد إنهاء القراءة.',
            tip: 'أنهِ القراءة ثم اضغط متابعة!',
          },
          {
            prompt: 'صح أم خطأ: حجة الغياب المؤكدة بتذكرة موثقة تبرئ المشتبه به.',
            type: 'TRUE_FALSE',
            options: ['صحيح', 'خطأ'],
            correctIndex: 0,
            timeLimitSec: 18,
            tip: 'حجة الغياب القوية تثبت وجود الشخص في مكان آخر.',
          },
        ]
      : [
          {
            prompt: 'Scene 1 · Blackwood Palace Midnight Briefing',
            type: 'SLIDE',
            options: [],
            correctIndex: 0,
            timeLimitSec: 0,
            imageUrl: '/assets/blackwood_palace.jpg',
            imageCaption: 'Blackwood Palace Hall — Crime Storyline Scene 1',
            slideLayout: 'SPOTLIGHT',
            slideAccent: 'AMBER',
            slideEmoji: '🕵️',
            slideSubtitle: 'Read the opening crime briefing with your squad before clues unlock.',
            bullets: [
              'Alarms rang at 11:40 PM while the main gate cameras went offline',
              'Broken glass from the library door scattered OUTSIDE onto the patio',
              'An unread envelope with a wax seal sat beside a warm teacup',
            ],
            slideArabicNote: 'اقرأ مشهد الافتتاح بدقة ثم اضغط أنهيت القراءة.',
            tip: 'Press Finished Reading once everyone is caught up!',
          },
          {
            prompt: 'What does broken glass scattered OUTSIDE the library door indicate?',
            type: 'MULTIPLE_CHOICE',
            options: [
              'The door was broken from inside to stage a fake break-in.',
              'Storm wind pulled the door open.',
              'Someone climbed down the chimney.',
              'No one entered the room that evening.',
            ],
            correctIndex: 0,
            timeLimitSec: 22,
            tip: 'Glass always falls away from the side where the force came from.',
          },
          {
            prompt: 'Scene 2 · Suspect Alibi Twist',
            type: 'SLIDE',
            options: [],
            correctIndex: 0,
            timeLimitSec: 0,
            slideLayout: 'KEY_TAKEAWAY',
            slideAccent: 'CORAL',
            slideEmoji: '🔍',
            slideSubtitle: 'New evidence surfaces before the final accusation!',
            bullets: [
              'One suspect holds a verified train stub from another town',
              'Another suspect dropped wax residue matching the library envelope',
            ],
            slideArabicNote: 'مفاجأة جديدة: أحد المشتبهين يمتلك حجة غياب موثقة.',
            tip: 'Confirm Finished Reading for the final accusation question!',
          },
          {
            prompt: 'Type the word for proof a suspect was elsewhere during the crime:',
            type: 'TYPE_ANSWER',
            options: ['alibi'],
            acceptedAnswers: ['alibi', 'an alibi'],
            correctIndex: 0,
            timeLimitSec: 25,
            tip: 'An "alibi" proves someone was somewhere else.',
          },
        ];
    setTitle(isAr ? 'لغز جريمة قصر بلاكوود (قصة تفاعلية)' : 'Blackwood Mystery Case (Storyline)');
    setTopic(isAr ? 'قصة جريمة وتحقيق' : 'Mystery Storyline');
    setIsStoryline(true);
    setItems(deck);
    setSelectedIdx(0);
    toast(isAr ? 'تم تحميل قالب قصة الجريمة!' : 'Loaded Crime Storyline template!', 'info');
  };

  const moveItem = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= items.length) return;
    sfx.playClick();
    setItems((prev) => {
      const next = [...prev];
      [next[idx], next[target]] = [next[target], next[idx]];
      return next;
    });
    setSelectedIdx(target);
  };

  const deleteItem = (idx: number) => {
    if (items.length <= 1) {
      toast('A deck needs at least 1 slide or question.', 'error');
      return;
    }
    sfx.playClick();
    setItems((prev) => prev.filter((_, i) => i !== idx));
    setSelectedIdx((cur) => Math.max(0, Math.min(cur, items.length - 2)));
  };

  const switchItemType = (nextType: QuizQuestionType) => {
    if (!activeItem || nextType === activeType) return;
    sfx.playClick();
    const fresh = makeEmptyItem(nextType, language === 'AR');
    updateActive({
      ...fresh,
      prompt: activeItem.prompt || fresh.prompt,
      tip: activeItem.tip || '',
      imageUrl: activeItem.imageUrl,
      imageCaption: activeItem.imageCaption,
    });
  };

  const buildValidatedPack = (): QuizPack | null => {
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      toast('Enter a quiz title first.', 'error');
      return null;
    }
    if (!items.length) {
      toast('Add at least 1 slide or question.', 'error');
      return null;
    }
    for (let i = 0; i < items.length; i++) {
      const q = items[i];
      const t = getQuestionType(q);
      if (!String(q.prompt || '').trim()) {
        toast(`Item #${i + 1} needs a title or question prompt.`, 'error');
        setSelectedIdx(i);
        return null;
      }
      if (q.imageUrl?.trim() && !sanitizeMediaUrl(q.imageUrl)) {
        toast(`Item #${i + 1} image URL must use https://, http://, /assets/..., or data:image/...`, 'error');
        setSelectedIdx(i);
        return null;
      }
      if (t === 'TYPE_ANSWER') {
        const primary = String(q.options?.[0] || q.acceptedAnswers?.[0] || '').trim();
        if (!primary) {
          toast(`Type-Answer #${i + 1} needs at least one accepted answer.`, 'error');
          setSelectedIdx(i);
          return null;
        }
      } else if (t !== 'SLIDE') {
        const filled = (q.options || []).map((o) => o.trim()).filter(Boolean);
        if (filled.length < 2) {
          toast(`Question #${i + 1} needs at least 2 answer choices.`, 'error');
          setSelectedIdx(i);
          return null;
        }
      }
    }

    const cleanItems: QuizQuestion[] = items.map((q) => {
      const t = getQuestionType(q);
      const safeImage = sanitizeMediaUrl(q.imageUrl);
      const safeCaption = safeImage && q.imageCaption?.trim() ? q.imageCaption.trim().slice(0, 140) : undefined;
      const mediaFields: Partial<QuizQuestion> = safeImage
        ? { imageUrl: safeImage, ...(safeCaption ? { imageCaption: safeCaption } : {}) }
        : {};

      if (t === 'SLIDE') {
        return {
          prompt: q.prompt.trim(),
          type: 'SLIDE',
          options: [],
          correctIndex: 0,
          timeLimitSec: 0,
          slideLayout: q.slideLayout || 'KEY_TAKEAWAY',
          slideAccent: q.slideAccent || 'INDIGO',
          slideEmoji: (q.slideEmoji || '📖').trim().slice(0, 8),
          slideSubtitle: (q.slideSubtitle || '').trim(),
          bullets: (q.bullets || []).map((b) => b.trim()).filter(Boolean),
          slideArabicNote: (q.slideArabicNote || '').trim(),
          tip: (q.tip || '').trim(),
          ...mediaFields,
        };
      }
      if (t === 'TYPE_ANSWER') {
        const primary = String(q.options?.[0] || q.acceptedAnswers?.[0] || '').trim();
        const accepted = Array.from(
          new Set([primary, ...(q.acceptedAnswers || []).map((a) => a.trim()).filter(Boolean)])
        );
        return {
          prompt: q.prompt.trim(),
          type: 'TYPE_ANSWER',
          options: [primary],
          acceptedAnswers: accepted,
          correctIndex: 0,
          timeLimitSec: Math.max(5, Math.min(120, Number(q.timeLimitSec) || 25)),
          tip: (q.tip || '').trim(),
          ...mediaFields,
        };
      }
      const cleanedOpts = (q.options || []).map((o) => o.trim()).filter(Boolean);
      const boundedCorrect = Math.min(Math.max(0, Number(q.correctIndex) || 0), cleanedOpts.length - 1);
      return {
        prompt: q.prompt.trim(),
        type: t,
        options: cleanedOpts,
        correctIndex: t === 'POLL' ? 0 : boundedCorrect,
        timeLimitSec: Math.max(5, Math.min(120, Number(q.timeLimitSec) || 20)),
        tip: (q.tip || '').trim(),
        ...mediaFields,
      };
    });

    return {
      id: isEditingExistingCustom && initialPack?.id ? initialPack.id : `custom_${Date.now()}`,
      title: cleanTitle.slice(0, 80),
      topic: topic.trim().slice(0, 40) || 'Custom Studio',
      cefrLevel: normalizeEditableCefr(cefrLevel),
      language,
      isStoryline,
      questions: cleanItems,
      source: 'CUSTOM',
      createdAtMs: initialPack?.createdAtMs || Date.now(),
    };
  };

  const handleSave = async (action: 'SAVE' | 'SAVE_COPY' | 'SOLO' | 'HOST') => {
    const pack = buildValidatedPack();
    if (!pack) return;
    setSaving(true);
    try {
      if (action === 'SAVE_COPY') {
        const copyPack: QuizPack = {
          ...pack,
          id: `custom_${Date.now()}`,
          title: pack.title.endsWith('(Copy)') ? pack.title : `${pack.title.slice(0, 72)} (Copy)`,
          createdAtMs: Date.now(),
        };
        await saveCustomQuiz(copyPack);
        sfx.playSuccess();
        onClose();
        return;
      }

      if (isEditingExistingCustom && initialPack?.id) {
        await updateCustomQuiz(initialPack.id, pack);
      } else {
        await saveCustomQuiz(pack);
      }
      sfx.playSuccess();
      onClose();
      if (action === 'SOLO') onPlaySolo?.(pack);
      else if (action === 'HOST') onHostLive?.(pack);
    } finally {
      setSaving(false);
    }
  };

  const accentClass =
    activeItem?.slideAccent === 'MINT'
      ? 'quiz-slide-accent-mint'
      : activeItem?.slideAccent === 'AMBER'
      ? 'quiz-slide-accent-amber'
      : activeItem?.slideAccent === 'CORAL'
      ? 'quiz-slide-accent-coral'
      : 'quiz-slide-accent-indigo';

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Quiz & Slide Builder Studio">
      <div className="modal-panel stack-md" style={{ maxWidth: 920 }}>
        <div className="row-between row-wrap">
          <div className="stack-xs">
            <h2 className="section-title" style={{ margin: 0 }}>
              ✏️ {isEditingExistingCustom ? 'Edit Quiz & Slide Deck' : 'Quiz & Slide Builder Studio'}
            </h2>
            <div className="row-wrap" style={{ gap: 6 }}>
              <span className="badge badge-primary">{summary.total} items</span>
              {summary.slides > 0 ? <span className="quiz-type-badge quiz-type-badge-slide">🖼️ {summary.slides} Slides</span> : null}
              {summary.mcq > 0 ? <span className="quiz-type-badge quiz-type-badge-mcq">🟦 {summary.mcq} MCQ</span> : null}
              {summary.trueFalse > 0 ? <span className="quiz-type-badge quiz-type-badge-tf">⚖️ {summary.trueFalse} T/F</span> : null}
              {summary.typeAnswer > 0 ? <span className="quiz-type-badge quiz-type-badge-type">⌨️ {summary.typeAnswer} Type</span> : null}
              {summary.poll > 0 ? <span className="quiz-type-badge quiz-type-badge-poll">📊 {summary.poll} Poll</span> : null}
            </div>
          </div>
          <div className="row-wrap">
            <button type="button" className="btn btn-outline btn-sm" onClick={loadStarterTemplate}>
              ✨ Load Mixed Template
            </button>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              data-testid="builder-crime-storyline-template-btn"
              onClick={loadCrimeStorylineTemplate}
            >
              🕵️ Crime Storyline
            </button>
            <button type="button" className="btn btn-outline btn-sm" onClick={onClose} aria-label="Close Quiz Builder">
              ✕ Close
            </button>
          </div>
        </div>

        {/* Metadata bar */}
        <div className="grid-3">
          <div className="stack-xs">
            <label htmlFor="builder-title" className="field-label">Deck Title</label>
            <input
              id="builder-title"
              type="text"
              dir="auto"
              className="field"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Space Exploration & Trivia Deck"
            />
          </div>
          <div className="stack-xs">
            <label htmlFor="builder-topic" className="field-label">Topic</label>
            <input
              id="builder-topic"
              type="text"
              dir="auto"
              className="field"
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
            />
          </div>
          <div className="grid-2">
            <div className="stack-xs">
              <label htmlFor="builder-cefr" className="field-label">Level</label>
              <select id="builder-cefr" className="field" value={cefrLevel} onChange={(e) => setCefrLevel(e.target.value)}>
                {CEFR_LEVELS.map((l) => (
                  <option key={l} value={l}>{l}</option>
                ))}
              </select>
            </div>
            <div className="stack-xs">
              <span className="field-label">Language</span>
              <div className="row-wrap" style={{ gap: 6 }}>
                <button
                  type="button"
                  className={`chip ${language === 'EN' ? 'chip-active' : ''}`}
                  onClick={() => setLanguage('EN')}
                >
                  EN
                </button>
                <button
                  type="button"
                  className={`chip ${language === 'AR' ? 'chip-active' : ''}`}
                  onClick={() => setLanguage('AR')}
                >
                  <SyriaLiberationFlag size="xs" /> AR
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Storyline sequence mode toggle */}
        <div
          className={`card row-between row-wrap ${isStoryline ? 'card-soft-primary' : 'card-soft'}`}
          style={{ padding: '10px 14px', gap: 10 }}
        >
          <div className="stack-xs" style={{ flex: '1 1 260px' }}>
            <div className="row-wrap" style={{ gap: 6, alignItems: 'center' }}>
              <span className="small" style={{ fontWeight: 800 }}>
                📖 Storyline Quiz Mode (Crime / Mystery Chapters)
              </span>
              <span className="xs muted arabic-text" dir="rtl">
                (وضع القصة والتسلسل)
              </span>
            </div>
            <span className="xs muted">
              Keeps slides &amp; questions in exact chapter order and lets players tap{' '}
              <strong>&ldquo;Finished Reading — Ready&rdquo;</strong> on story slides so the host knows when to advance.
            </span>
          </div>
          <button
            type="button"
            data-testid="builder-storyline-toggle"
            className={`chip ${isStoryline ? 'chip-active' : ''}`}
            style={{ minHeight: 44, paddingInline: 14, fontWeight: 800 }}
            onClick={() => {
              sfx.playClick();
              setIsStoryline((prev) => !prev);
            }}
          >
            {isStoryline ? '✓ Storyline Enabled' : '📖 Mark as Storyline'}
          </button>
        </div>

        {/* Add item bar */}
        <div className="row-wrap" style={{ gap: 6 }}>
          <span className="small muted" style={{ alignSelf: 'center', fontWeight: 700 }}>Add to deck:</span>
          {(['SLIDE', 'MULTIPLE_CHOICE', 'TRUE_FALSE', 'TYPE_ANSWER', 'POLL'] as QuizQuestionType[]).map((t) => (
            <button key={t} type="button" className="btn btn-outline btn-sm" onClick={() => addItem(t)}>
              + {TYPE_META[t].icon} {TYPE_META[t].label}
            </button>
          ))}
        </div>

        <div className="quiz-builder-grid">
          {/* Deck outline */}
          <div className="stack-xs quiz-builder-outline">
            {items.map((item, idx) => {
              const t = getQuestionType(item);
              const meta = TYPE_META[t];
              const hasImg = Boolean(sanitizeMediaUrl(item.imageUrl));
              return (
                <div
                  key={idx}
                  className={`card quiz-builder-outline-item ${idx === safeIdx ? 'card-soft-primary' : ''}`}
                  style={{ padding: '10px 12px', borderWidth: idx === safeIdx ? 2 : 1 }}
                >
                  <div className="row-between" style={{ gap: 6 }}>
                    <button
                      type="button"
                      className="quiz-builder-select-btn"
                      onClick={() => {
                        sfx.playClick();
                        setSelectedIdx(idx);
                      }}
                    >
                      <span className={`quiz-type-badge ${meta.badgeClass}`}>
                        {meta.icon} #{idx + 1} {hasImg ? '📷' : ''}
                      </span>
                      <span
                        className={`small ${hasArabicChars(item.prompt) ? 'arabic-text' : ''}`}
                        dir={resolveTextDirection(item.prompt)}
                        style={{ display: 'block', marginTop: 4, fontWeight: 700, textAlign: 'start' }}
                      >
                        {item.prompt || '(Untitled item)'}
                      </span>
                    </button>
                    <div className="row-wrap" style={{ gap: 4 }}>
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        style={{ padding: '4px 7px' }}
                        onClick={() => moveItem(idx, -1)}
                        disabled={idx === 0}
                        aria-label={`Move item ${idx + 1} up`}
                      >
                        ↑
                      </button>
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        style={{ padding: '4px 7px' }}
                        onClick={() => moveItem(idx, 1)}
                        disabled={idx === items.length - 1}
                        aria-label={`Move item ${idx + 1} down`}
                      >
                        ↓
                      </button>
                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        style={{ padding: '4px 7px' }}
                        onClick={() => deleteItem(idx)}
                        aria-label={`Delete item ${idx + 1}`}
                      >
                        ✕
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Selected item editor */}
          {activeItem ? (
            <div className="card stack-md" style={{ padding: 16 }}>
              <div className="row-between row-wrap">
                <strong className="small">Editing Item #{safeIdx + 1}</strong>
                <div className="row-wrap" style={{ gap: 6 }}>
                  {(['SLIDE', 'MULTIPLE_CHOICE', 'TRUE_FALSE', 'TYPE_ANSWER', 'POLL'] as QuizQuestionType[]).map((t) => (
                    <button
                      key={t}
                      type="button"
                      className={`chip ${activeType === t ? 'chip-active' : ''}`}
                      onClick={() => switchItemType(t)}
                    >
                      {TYPE_META[t].icon} {TYPE_META[t].label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="stack-xs">
                <label htmlFor="builder-item-prompt" className="field-label">
                  {activeType === 'SLIDE' ? 'Slide Title / Headline' : 'Question Prompt'}
                </label>
                <input
                  id="builder-item-prompt"
                  type="text"
                  dir="auto"
                  className={`field ${hasArabicChars(activeItem.prompt) ? 'arabic-text' : ''}`}
                  value={activeItem.prompt}
                  onChange={(e) => updateActive({ prompt: e.target.value })}
                />
              </div>

              {/* Visual Media / Image URL + Preset Artwork */}
              <div className="card card-soft-primary stack-xs" style={{ padding: 12 }}>
                <div className="row-between row-wrap">
                  <span className="field-label" style={{ margin: 0 }}>
                    📷 Optional Image / Visual Artwork
                  </span>
                  {activeItem.imageUrl ? (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => updateActive({ imageUrl: '', imageCaption: '' })}
                    >
                      Remove Image
                    </button>
                  ) : null}
                </div>
                <div className="grid-2">
                  <div className="stack-xs">
                    <label htmlFor="builder-item-image" className="xs muted">
                      Image URL (https:// or preset asset)
                    </label>
                    <input
                      id="builder-item-image"
                      type="text"
                      className="field"
                      value={activeItem.imageUrl || ''}
                      onChange={(e) => updateActive({ imageUrl: e.target.value })}
                      placeholder="https://... or /assets/img_quiz_arena.jpg"
                    />
                  </div>
                  <div className="stack-xs">
                    <label htmlFor="builder-item-image-caption" className="xs muted">
                      Image Caption (optional)
                    </label>
                    <input
                      id="builder-item-image-caption"
                      type="text"
                      dir="auto"
                      className="field"
                      value={activeItem.imageCaption || ''}
                      onChange={(e) => updateActive({ imageCaption: e.target.value })}
                      placeholder="Context or credit line..."
                    />
                  </div>
                </div>
                <div className="row-wrap" style={{ gap: 6 }}>
                  <span className="xs muted" style={{ alignSelf: 'center' }}>Quick artwork:</span>
                  {PRESET_ARTWORK.map((art) => (
                    <button
                      key={art.url}
                      type="button"
                      className={`chip ${activeItem.imageUrl === art.url ? 'chip-active' : ''}`}
                      onClick={() => updateActive({ imageUrl: art.url, imageCaption: activeItem.imageCaption || art.label })}
                    >
                      🖼️ {art.label}
                    </button>
                  ))}
                </div>
                {hasInvalidMediaInput ? (
                  <span className="xs" style={{ color: 'var(--error)', fontWeight: 700 }}>
                    Enter a valid https://, http://, /assets/..., or data:image/... URL.
                  </span>
                ) : null}
                {activeMediaUrl && activeType !== 'SLIDE' ? (
                  <div className="quiz-media-frame">
                    <img src={activeMediaUrl} alt={activeItem.imageCaption || activeItem.prompt || 'Question visual'} />
                    {activeItem.imageCaption ? (
                      <div className="quiz-media-caption" dir={resolveTextDirection(activeItem.imageCaption)}>
                        {activeItem.imageCaption}
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </div>

              {activeType === 'SLIDE' ? (
                <div className="stack-sm">
                  <div className="quiz-slide-meta-grid">
                    <div className="stack-xs">
                      <label htmlFor="builder-slide-emoji" className="field-label">Slide Icon</label>
                      <input
                        id="builder-slide-emoji"
                        type="text"
                        className="field"
                        value={activeItem.slideEmoji || '📖'}
                        onChange={(e) => updateActive({ slideEmoji: e.target.value })}
                      />
                    </div>
                    <div className="stack-xs">
                      <label htmlFor="builder-slide-layout" className="field-label">Layout Style</label>
                      <select
                        id="builder-slide-layout"
                        className="field"
                        value={activeItem.slideLayout || 'KEY_TAKEAWAY'}
                        onChange={(e) => updateActive({ slideLayout: e.target.value as SlideLayout })}
                      >
                        <option value="KEY_TAKEAWAY">Key Takeaway</option>
                        <option value="VOCAB_CARD">Vocab Spotlight</option>
                        <option value="SPOTLIGHT">Story / Case Brief</option>
                        <option value="QUOTE">Quote Card</option>
                      </select>
                    </div>
                    <div className="stack-xs">
                      <label htmlFor="builder-slide-accent" className="field-label">Accent Theme</label>
                      <select
                        id="builder-slide-accent"
                        className="field"
                        value={activeItem.slideAccent || 'INDIGO'}
                        onChange={(e) => updateActive({ slideAccent: e.target.value as SlideAccent })}
                      >
                        <option value="INDIGO">Indigo Studio</option>
                        <option value="MINT">Emerald Mint</option>
                        <option value="AMBER">Warm Amber</option>
                        <option value="CORAL">Vibrant Coral</option>
                      </select>
                    </div>
                  </div>

                  <div className="stack-xs">
                    <label htmlFor="builder-slide-subtitle" className="field-label">Subtitle / Framing Line</label>
                    <input
                      id="builder-slide-subtitle"
                      type="text"
                      dir="auto"
                      className="field"
                      value={activeItem.slideSubtitle || ''}
                      onChange={(e) => updateActive({ slideSubtitle: e.target.value })}
                    />
                  </div>

                  <div className="stack-xs">
                    <label htmlFor="builder-slide-bullets" className="field-label">Key Bullet Points (one per line)</label>
                    <textarea
                      id="builder-slide-bullets"
                      dir="auto"
                      className="field"
                      rows={3}
                      value={(activeItem.bullets || []).join('\n')}
                      onChange={(e) => updateActive({ bullets: e.target.value.split('\n') })}
                      placeholder="First bullet point&#10;Second bullet point"
                    />
                  </div>

                  <div className="stack-xs">
                    <label htmlFor="builder-slide-ar" className="field-label">Bilingual Arabic Companion Note (optional)</label>
                    <input
                      id="builder-slide-ar"
                      type="text"
                      dir="rtl"
                      className="field arabic-text"
                      value={activeItem.slideArabicNote || ''}
                      onChange={(e) => updateActive({ slideArabicNote: e.target.value })}
                    />
                  </div>

                  {/* Live Slide Preview */}
                  <div className={`quiz-slide-stage ${accentClass}`} style={{ padding: 16 }}>
                    <div className="row-between">
                      <span className="quiz-type-badge quiz-type-badge-slide">
                        {activeItem.slideEmoji || '📖'} Slide Preview
                      </span>
                      <span className="xs muted">Untimed · No penalty</span>
                    </div>
                    <h4
                      className={hasArabicChars(activeItem.prompt) ? 'arabic-text' : ''}
                      dir={resolveTextDirection(activeItem.prompt)}
                      style={{ margin: '8px 0 4px' }}
                    >
                      {activeItem.prompt || 'Slide Title'}
                    </h4>
                    {activeItem.slideSubtitle ? (
                      <p
                        className={`small muted bidi-auto ${hasArabicChars(activeItem.slideSubtitle) ? 'arabic-text' : ''}`}
                        dir={resolveTextDirection(activeItem.slideSubtitle)}
                        style={{ margin: 0 }}
                      >
                        {activeItem.slideSubtitle}
                      </p>
                    ) : null}
                    {activeMediaUrl ? (
                      <div className="quiz-media-frame">
                        <img src={activeMediaUrl} alt={activeItem.imageCaption || activeItem.prompt || 'Slide artwork'} />
                        {activeItem.imageCaption ? (
                          <div className="quiz-media-caption" dir={resolveTextDirection(activeItem.imageCaption)}>
                            {activeItem.imageCaption}
                          </div>
                        ) : null}
                      </div>
                    ) : null}
                    {(activeItem.bullets || []).filter((b) => b.trim()).length > 0 ? (
                      <ul className="quiz-slide-bullets" style={{ marginTop: 10 }}>
                        {(activeItem.bullets || [])
                          .filter((b) => b.trim())
                          .map((b, bi) => (
                            <li key={bi} dir={resolveTextDirection(b)} className={hasArabicChars(b) ? 'arabic-text' : ''}>
                              {b}
                            </li>
                          ))}
                      </ul>
                    ) : null}
                  </div>
                </div>
              ) : activeType === 'TYPE_ANSWER' ? (
                <div className="stack-sm">
                  <div className="stack-xs">
                    <label htmlFor="builder-type-primary" className="field-label">Primary Correct Answer</label>
                    <input
                      id="builder-type-primary"
                      type="text"
                      dir="auto"
                      className="field"
                      value={activeItem.options?.[0] || ''}
                      onChange={(e) => {
                        const val = e.target.value;
                        const others = (activeItem.acceptedAnswers || []).slice(1);
                        updateActive({ options: [val], acceptedAnswers: [val, ...others] });
                      }}
                    />
                  </div>
                  <div className="stack-xs">
                    <label htmlFor="builder-type-accepted" className="field-label">
                      Accepted Variations (comma-separated, case &amp; Arabic-hamza tolerant)
                    </label>
                    <input
                      id="builder-type-accepted"
                      type="text"
                      dir="auto"
                      className="field"
                      value={(activeItem.acceptedAnswers || activeItem.options || []).join(', ')}
                      onChange={(e) => {
                        const list = e.target.value.split(',').map((s) => s.trim()).filter(Boolean);
                        updateActive({
                          acceptedAnswers: list,
                          options: [list[0] || activeItem.options?.[0] || ''],
                        });
                      }}
                    />
                  </div>
                </div>
              ) : (
                <div className="stack-sm">
                  <span className="field-label">
                    {activeType === 'POLL'
                      ? 'Poll Choices (every choice awards participation points)'
                      : 'Answer Choices (select the correct one)'}
                  </span>
                  <div className="grid-2">
                    {(activeType === 'TRUE_FALSE' ? [0, 1] : [0, 1, 2, 3]).map((optIdx) => {
                      const val = activeItem.options?.[optIdx] ?? '';
                      const isCorrect = Number(activeItem.correctIndex) === optIdx;
                      return (
                        <div key={optIdx} className="row" style={{ gap: 6 }}>
                          {activeType !== 'POLL' ? (
                            <button
                              type="button"
                              className={`btn btn-sm ${isCorrect ? 'btn-mint' : 'btn-outline'}`}
                              onClick={() => updateActive({ correctIndex: optIdx })}
                              aria-label={`Mark option ${optIdx + 1} as correct`}
                            >
                              {isCorrect ? '✓' : optIdx + 1}
                            </button>
                          ) : (
                            <span className="badge badge-primary">{optIdx + 1}</span>
                          )}
                          <input
                            type="text"
                            dir="auto"
                            className={`field ${hasArabicChars(val) ? 'arabic-text' : ''}`}
                            value={val}
                            onChange={(e) => {
                              const nextOpts = [...(activeItem.options || [])];
                              while (nextOpts.length <= optIdx) nextOpts.push('');
                              nextOpts[optIdx] = e.target.value;
                              updateActive({ options: nextOpts });
                            }}
                            placeholder={`Choice ${optIdx + 1}`}
                          />
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="grid-2">
                {activeType !== 'SLIDE' ? (
                  <div className="stack-xs">
                    <label htmlFor="builder-item-time" className="field-label">Timer (seconds)</label>
                    <input
                      id="builder-item-time"
                      type="number"
                      min={5}
                      max={120}
                      className="field"
                      value={activeItem.timeLimitSec || 20}
                      onChange={(e) => updateActive({ timeLimitSec: Number(e.target.value) || 20 })}
                    />
                  </div>
                ) : null}
                <div className="stack-xs" style={{ gridColumn: activeType === 'SLIDE' ? '1 / -1' : undefined }}>
                  <label htmlFor="builder-item-tip" className="field-label">Teaching Tip / Reveal Note</label>
                  <input
                    id="builder-item-tip"
                    type="text"
                    dir="auto"
                    className="field"
                    value={activeItem.tip || ''}
                    onChange={(e) => updateActive({ tip: e.target.value })}
                    placeholder="Helpful explanation shown after reveal..."
                  />
                </div>
              </div>
            </div>
          ) : null}
        </div>

        <div className="row-between row-wrap">
          <button type="button" className="btn btn-outline" onClick={onClose}>
            Cancel
          </button>
          <div className="row-wrap">
            {isEditingExistingCustom ? (
              <button
                type="button"
                className="btn btn-outline"
                disabled={saving}
                data-testid="builder-save-copy-btn"
                onClick={() => void handleSave('SAVE_COPY')}
              >
                📋 Save as Copy
              </button>
            ) : null}
            <button
              type="button"
              className="btn btn-outline"
              disabled={saving}
              data-testid="builder-save-btn"
              onClick={() => void handleSave('SAVE')}
            >
              {isEditingExistingCustom ? '💾 Save Changes' : '💾 Save Deck'}
            </button>
            {onPlaySolo ? (
              <button type="button" className="btn btn-mint" disabled={saving} onClick={() => void handleSave('SOLO')}>
                ▶ Save &amp; Play Solo
              </button>
            ) : null}
            {onHostLive ? (
              <button type="button" className="btn btn-primary" disabled={saving} onClick={() => void handleSave('HOST')}>
                📡 Save &amp; Host Live
              </button>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
};

