import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CefrLevel, QuizPack, QuizQuestion, QuizQuestionType, SlideAccent, SlideLayout } from '../types';
import { CEFR_LEVELS } from '../utils/constants';
import { useApp } from '../context/AppContext';
import { getQuestionType, sanitizeMediaUrl, summarizeQuizComposition } from '../utils/quizLogic';
import { hasArabicChars } from '../utils/gameLogic';
import { stripRichTextFormatting } from '../utils/richText';
import { RichTextField } from './RichTextField';
import { SyriaLiberationFlag } from './SyriaLiberationFlag';
import { QuizStudioOutlineRail } from './quiz/QuizStudioOutlineRail';
import { QuizStudioPreviewPane } from './quiz/QuizStudioPreviewPane';

const KAHOOT_SHAPES = ['▲', '◆', '●', '■'];

const TYPE_META: Record<QuizQuestionType, { label: string; labelAr: string; shortLabel: string; shortLabelAr: string; icon: string; badgeClass: string }> = {
  SLIDE: { label: 'Teaching Slide', labelAr: 'شريحة تعليمية', shortLabel: 'Slide', shortLabelAr: 'شريحة', icon: '🖼️', badgeClass: 'quiz-type-badge-slide' },
  MULTIPLE_CHOICE: { label: 'Multiple Choice', labelAr: 'اختيار من متعدد', shortLabel: 'Choice', shortLabelAr: 'اختيار', icon: '🟦', badgeClass: 'quiz-type-badge-mcq' },
  TRUE_FALSE: { label: 'True / False', labelAr: 'صح / خطأ', shortLabel: 'T / F', shortLabelAr: 'صح/خطأ', icon: '⚖️', badgeClass: 'quiz-type-badge-tf' },
  TYPE_ANSWER: { label: 'Type Answer', labelAr: 'كتابة الإجابة', shortLabel: 'Type', shortLabelAr: 'كتابة', icon: '⌨️', badgeClass: 'quiz-type-badge-type' },
  POLL: { label: 'Live Poll', labelAr: 'تصويت مباشر', shortLabel: 'Poll', shortLabelAr: 'تصويت', icon: '📊', badgeClass: 'quiz-type-badge-poll' },
};

const DRAFT_STORAGE_PREFIX = 'lingoclub_quiz_draft_v1:';

interface QuizDraftPayload {
  title: string;
  topic: string;
  language: 'EN' | 'AR';
  cefrLevel: string;
  isStoryline: boolean;
  items: QuizQuestion[];
  savedAtMs: number;
}

function readSavedDraft(key: string): QuizDraftPayload | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<QuizDraftPayload>;
    if (!parsed || !Array.isArray(parsed.items) || parsed.items.length === 0) return null;
    return {
      title: String(parsed.title || ''),
      topic: String(parsed.topic || 'Custom Studio'),
      language: parsed.language === 'AR' ? 'AR' : 'EN',
      cefrLevel: normalizeEditableCefr(parsed.cefrLevel),
      isStoryline: Boolean(parsed.isStoryline),
      items: parsed.items,
      savedAtMs: Number(parsed.savedAtMs || Date.now()),
    };
  } catch {
    return null;
  }
}

function clearSavedDraft(key: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(key);
  } catch {
    // ignore storage quota errors
  }
}

const PRESET_ARTWORK: Array<{ label: string; url: string }> = [
  { label: 'Quiz Stage', url: '/assets/img_quiz_arena.jpg' },
  { label: 'Blackwood Palace', url: '/assets/blackwood_palace.jpg' },
  { label: 'Roleplay', url: '/assets/img_roleplay_stage.jpg' },
  { label: 'Party Cards', url: '/assets/img_party_cards.jpg' },
  { label: 'Studio', url: '/assets/img_hero_studio.jpg' },
  { label: 'Mascot', url: '/assets/img_3d_lingo_mascot.jpg' },
];

const QUICK_TIMERS = [10, 15, 20, 30, 45, 60];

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
      prompt: isArabic ? '**شريحة معرفية جديدة**' : '**Key Lesson Spotlight**',
      type: 'SLIDE',
      options: [],
      correctIndex: 0,
      timeLimitSec: 0,
      slideLayout: 'KEY_TAKEAWAY',
      slideAccent: 'INDIGO',
      slideEmoji: '✨',
      slideSubtitle: isArabic ? 'ملخص سريع قبل الأسئلة التفاعلية' : 'Quick visual takeaway before the next question',
      bullets: isArabic
        ? ['**الفكرة الأولى**: اشرح القاعدة بوضوح', 'مثال عملي سريع للفريق ==مهم==']
        : ['Highlight the ==key rule== or concept clearly', 'Give one memorable *real-life* example'],
      slideArabicNote: isArabic ? 'ملاحظة مساعدة للمشاركين قبل بدء التحدي.' : 'ملاحظة عربية مساعدة لتثبيت المعنى.',
      tip: isArabic ? 'اضغط متابعة للانتقال!' : 'Press **Continue** when everyone is ready!',
    };
  }
  if (type === 'TRUE_FALSE') {
    return {
      prompt: isArabic ? '**صح أم خطأ:** اكتب العبارة هنا' : '**True or False:** Write your statement here',
      type: 'TRUE_FALSE',
      options: isArabic ? ['صحيح', 'خطأ'] : ['True', 'False'],
      correctIndex: 0,
      timeLimitSec: 18,
      tip: '',
    };
  }
  if (type === 'TYPE_ANSWER') {
    return {
      prompt: isArabic ? 'اكتب الإجابة القصيرة الصحيحة: ____' : 'Type the missing keyword: ____',
      type: 'TYPE_ANSWER',
      options: [''],
      acceptedAnswers: [],
      correctIndex: 0,
      timeLimitSec: 25,
      tip: '',
    };
  }
  if (type === 'POLL') {
    return {
      prompt: isArabic ? 'تصويت الفريق: ما رأيك في...؟' : 'Quick Poll: ==What is your pick?==',
      type: 'POLL',
      options: ['', '', '', ''],
      correctIndex: 0,
      timeLimitSec: 18,
      tip: isArabic ? 'جولة تصويت مفتوحة بلا خصم نقاط!' : 'Open vote — no wrong answers!',
    };
  }
  return {
    prompt: isArabic ? 'اكتب سؤال الاختيار من متعدد هنا' : 'Write your **multiple-choice** question here',
    type: 'MULTIPLE_CHOICE',
    options: ['', '', '', ''],
    correctIndex: 0,
    timeLimitSec: 20,
    tip: '',
  };
}

export const QuizEditorStudio: React.FC<{
  initialPack?: QuizPack | null;
  onClose: () => void;
  onPlaySolo?: (pack: QuizPack) => void;
  onHostLive?: (pack: QuizPack) => void;
}> = ({ initialPack, onClose, onPlaySolo, onHostLive }) => {
  const { profile, customQuizzes, saveCustomQuiz, updateCustomQuiz, toast, sfx, isArabic } = useApp();

  const isEditingExistingCustom = Boolean(
    initialPack?.id &&
      (customQuizzes.some((q) => q.id === initialPack.id) || initialPack.source === 'CUSTOM')
  );
  const draftKey = `${DRAFT_STORAGE_PREFIX}${isEditingExistingCustom && initialPack?.id ? initialPack.id : 'new'}`;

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
  const [settingsExpanded, setSettingsExpanded] = useState(true);
  const [mobilePane, setMobilePane] = useState<'EDIT' | 'PREVIEW'>('EDIT');
  const [previewReveal, setPreviewReveal] = useState(false);
  const [pendingDraft, setPendingDraft] = useState<QuizDraftPayload | null>(() => {
    const found = readSavedDraft(draftKey);
    if (!found) return null;
    const baseItemsJson = JSON.stringify(initialPack?.questions || []);
    const draftItemsJson = JSON.stringify(found.items || []);
    const matchesInitial =
      found.title === (initialPack?.title || 'My Interactive Slide & Quiz Deck') &&
      found.topic === (initialPack?.topic || 'Custom Studio') &&
      found.language === initialLang &&
      found.isStoryline === Boolean(initialPack?.isStoryline) &&
      baseItemsJson === draftItemsJson;
    return matchesInitial ? null : found;
  });
  const [draftSavedAtMs, setDraftSavedAtMs] = useState<number | null>(null);
  const [lastDeleted, setLastDeleted] = useState<{ item: QuizQuestion; index: number } | null>(null);
  const skipNextAutosaveRef = useRef(true);

  useEffect(() => {
    if (skipNextAutosaveRef.current) {
      skipNextAutosaveRef.current = false;
      return;
    }
    if (pendingDraft) return;
    const timer = window.setTimeout(() => {
      try {
        const now = Date.now();
        const payload: QuizDraftPayload = {
          title,
          topic,
          language,
          cefrLevel,
          isStoryline,
          items,
          savedAtMs: now,
        };
        window.localStorage.setItem(draftKey, JSON.stringify(payload));
        setDraftSavedAtMs(now);
      } catch {
        // ignore storage quota errors
      }
    }, 600);
    return () => window.clearTimeout(timer);
  }, [title, topic, language, cefrLevel, isStoryline, items, draftKey, pendingDraft]);

  const restoreSavedDraft = () => {
    if (!pendingDraft) return;
    sfx.playSuccess();
    setTitle(pendingDraft.title);
    setTopic(pendingDraft.topic);
    setLanguage(pendingDraft.language);
    setCefrLevel(pendingDraft.cefrLevel);
    setIsStoryline(pendingDraft.isStoryline);
    setItems(pendingDraft.items);
    setSelectedIdx(0);
    setDraftSavedAtMs(pendingDraft.savedAtMs);
    setPendingDraft(null);
    toast(isArabic ? 'تمت استعادة المسودة المحفوظة.' : 'Restored saved draft.', 'info');
  };

  const discardSavedDraft = () => {
    sfx.playClick();
    clearSavedDraft(draftKey);
    setPendingDraft(null);
    setDraftSavedAtMs(null);
  };

  const safeIdx = Math.min(Math.max(0, selectedIdx), Math.max(0, items.length - 1));
  const activeItem = items[safeIdx] || items[0];
  const activeType = getQuestionType(activeItem);
  const summary = useMemo(() => summarizeQuizComposition(items), [items]);
  const activeMediaUrl = sanitizeMediaUrl(activeItem?.imageUrl);
  const hasInvalidMediaInput = Boolean(activeItem?.imageUrl?.trim()) && !activeMediaUrl;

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
    setMobilePane('EDIT');
  };

  const duplicateItem = (idx: number) => {
    const source = items[idx];
    if (!source) return;
    sfx.playClick();
    const clone: QuizQuestion = {
      ...source,
      options: [...(source.options || [])],
      bullets: source.bullets ? [...source.bullets] : undefined,
      acceptedAnswers: source.acceptedAnswers ? [...source.acceptedAnswers] : undefined,
    };
    setItems((prev) => {
      const next = [...prev];
      next.splice(idx + 1, 0, clone);
      return next;
    });
    setSelectedIdx(idx + 1);
  };

  const loadStarterTemplate = () => {
    sfx.playSuccess();
    const isAr = language === 'AR';
    const deck: QuizQuestion[] = isAr
      ? [
          makeEmptyItem('SLIDE', true),
          {
            prompt: '**صح أم خطأ:** البدء بشريحة تمهيدية يرفع تركيز الفريق في الجولات السريعة.',
            type: 'TRUE_FALSE',
            options: ['صحيح', 'خطأ'],
            correctIndex: 0,
            timeLimitSec: 18,
            tip: '==صحيح!== التمهيد البصري يثبّت المفاهيم قبل التحدي.',
          },
          {
            prompt: 'اكتب كلمة **"إنجاز"** أو **"نجاح"** لإكمال التحدي: ____',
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
            prompt: '**True or False:** Adding a ==Teaching Slide== gives players helpful context before timed rounds.',
            type: 'TRUE_FALSE',
            options: ['True', 'False'],
            correctIndex: 0,
            timeLimitSec: 18,
            tip: '**True!** Teaching slides have *zero* countdown penalty.',
          },
          {
            prompt: 'Type the missing verb: "Let’s ____ out this puzzle together!"',
            type: 'TYPE_ANSWER',
            options: ['figure'],
            acceptedAnswers: ['figure', 'work', 'sort'],
            correctIndex: 0,
            timeLimitSec: 24,
            tip: 'Accepts `figure`, `work`, or `sort`.',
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
            prompt: '**الفصل الأول:** اختفاء المفتاح الذهبي في [amber]قصر بلاكوود[/amber]',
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
              'سُمِع صوت إنذار القصر عند الساعة **١١:٤٠ مساءً**',
              'زجاج البوابة مكسور ==نحو الخارج== وليس للداخل',
              'البصمات الوحيدة تخص شخصاً يحمل قفازاً مخملياً',
            ],
            slideArabicNote: 'تأكّد من قراءة كافة القرائن ثم اضغط أنهيت القراءة.',
            tip: 'اضغط **أنهيت القراءة** ليفتح المضيف السؤال الأول!',
          },
          {
            prompt: 'ماذا يكشف تناثر الزجاج ==نحو خارج البوابة==؟',
            type: 'MULTIPLE_CHOICE',
            options: [
              '**كُسر الزجاج من داخل القصر** لتمويه الجريمة',
              'هبت عاصفة من الخارج',
              'أُلقي الزجاج من السطح',
              'لا توجد علاقة بالسرقة',
            ],
            correctIndex: 0,
            timeLimitSec: 20,
            tip: 'تطاير الشظايا للخارج يثبت ضربة من الداخل.',
          },
          {
            prompt: '**الفصل الثاني:** رسالة سرية في مكتب المحقق',
            type: 'SLIDE',
            options: [],
            correctIndex: 0,
            timeLimitSec: 0,
            slideLayout: 'KEY_TAKEAWAY',
            slideAccent: 'CORAL',
            slideEmoji: '🔍',
            slideSubtitle: 'التحول المفاجئ قبل توجيه الاتهام الأخير.',
            bullets: [
              'المشتبه به قدم ==تذكرة سفر مثبتة== بالوقت نفسه',
              'أصبح فنجان الشاي ما يزال ساخناً عند وصول الشرطة',
            ],
            slideArabicNote: 'استعد للسؤال الختامي بعد إنهاء القراءة.',
            tip: 'أنهِ القراءة ثم اضغط متابعة!',
          },
          {
            prompt: '**صح أم خطأ:** حجة الغياب المؤكدة بتذكرة موثقة تبرئ المشتبه به.',
            type: 'TRUE_FALSE',
            options: ['صحيح', 'خطأ'],
            correctIndex: 0,
            timeLimitSec: 18,
            tip: 'حجة الغياب القوية تثبت وجود الشخص في مكان آخر.',
          },
        ]
      : [
          {
            prompt: '**Scene 1:** [amber]Blackwood Palace[/amber] Midnight Briefing',
            type: 'SLIDE',
            options: [],
            correctIndex: 0,
            timeLimitSec: 0,
            imageUrl: '/assets/blackwood_palace.jpg',
            imageCaption: 'Blackwood Palace Hall — Crime Storyline Scene 1',
            slideLayout: 'SPOTLIGHT',
            slideAccent: 'AMBER',
            slideEmoji: '🕵️',
            slideSubtitle: 'Read the opening crime briefing with your squad before *clues unlock*.',
            bullets: [
              'Alarms rang at **11:40 PM** while the main gate cameras went offline',
              'Broken glass from the library door scattered ==OUTSIDE== onto the patio',
              'An unread envelope with a wax seal sat beside a *warm teacup*',
            ],
            slideArabicNote: 'اقرأ مشهد الافتتاح بدقة ثم اضغط أنهيت القراءة.',
            tip: 'Press **Finished Reading** once everyone is caught up!',
          },
          {
            prompt: 'What does broken glass scattered ==OUTSIDE== the library door indicate?',
            type: 'MULTIPLE_CHOICE',
            options: [
              'The door was broken **from inside** to stage a fake break-in.',
              'Storm wind pulled the door open.',
              'Someone climbed down the chimney.',
              'No one entered the room that evening.',
            ],
            correctIndex: 0,
            timeLimitSec: 22,
            tip: 'Glass always falls **away** from the side where the force came from.',
          },
          {
            prompt: '**Scene 2:** Suspect [coral]Alibi Twist[/coral]',
            type: 'SLIDE',
            options: [],
            correctIndex: 0,
            timeLimitSec: 0,
            slideLayout: 'KEY_TAKEAWAY',
            slideAccent: 'CORAL',
            slideEmoji: '🔍',
            slideSubtitle: 'New evidence surfaces before the final accusation!',
            bullets: [
              'One suspect holds a ==verified train stub== from another town',
              'Another suspect dropped wax residue matching the library envelope',
            ],
            slideArabicNote: 'مفاجأة جديدة: أحد المشتبهين يمتلك حجة غياب موثقة.',
            tip: 'Confirm **Finished Reading** for the final accusation question!',
          },
          {
            prompt: 'Type the word for proof a suspect was elsewhere during the crime: ____',
            type: 'TYPE_ANSWER',
            options: ['alibi'],
            acceptedAnswers: ['alibi', 'an alibi'],
            correctIndex: 0,
            timeLimitSec: 25,
            tip: 'An **`alibi`** proves someone was somewhere else.',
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

  const moveItemToEdge = (idx: number, edge: 'TOP' | 'BOTTOM') => {
    if (items.length < 2) return;
    const target = edge === 'TOP' ? 0 : items.length - 1;
    if (idx === target) return;
    sfx.playClick();
    setItems((prev) => {
      const next = [...prev];
      const [moved] = next.splice(idx, 1);
      if (!moved) return prev;
      next.splice(target, 0, moved);
      return next;
    });
    setSelectedIdx(target);
  };

  const deleteItem = (idx: number) => {
    if (items.length <= 1) {
      toast(isArabic ? 'يحتاج الاختبار إلى شريحة أو سؤال واحد على الأقل.' : 'A deck needs at least 1 slide or question.', 'error');
      return;
    }
    const targetItem = items[idx];
    sfx.playClick();
    if (targetItem) {
      setLastDeleted({ item: targetItem, index: idx });
    }
    setItems((prev) => prev.filter((_, i) => i !== idx));
    setSelectedIdx((cur) => Math.max(0, Math.min(cur, items.length - 2)));
  };

  const undoDelete = () => {
    if (!lastDeleted) return;
    sfx.playSuccess();
    setItems((prev) => {
      const next = [...prev];
      const insertAt = Math.min(Math.max(0, lastDeleted.index), next.length);
      next.splice(insertAt, 0, lastDeleted.item);
      setSelectedIdx(insertAt);
      return next;
    });
    setLastDeleted(null);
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
        setMobilePane('EDIT');
        return null;
      }
      if (q.imageUrl?.trim() && !sanitizeMediaUrl(q.imageUrl)) {
        toast(`Item #${i + 1} image URL must use https://, http://, /assets/..., or data:image/...`, 'error');
        setSelectedIdx(i);
        setMobilePane('EDIT');
        return null;
      }
      if (t === 'TYPE_ANSWER') {
        const primary = String(q.options?.[0] || q.acceptedAnswers?.[0] || '').trim();
        if (!primary) {
          toast(`Type-Answer #${i + 1} needs at least one accepted answer.`, 'error');
          setSelectedIdx(i);
          setMobilePane('EDIT');
          return null;
        }
      } else if (t !== 'SLIDE') {
        const filled = (q.options || []).map((o) => o.trim()).filter(Boolean);
        if (filled.length < 2) {
          toast(`Question #${i + 1} needs at least 2 answer choices.`, 'error');
          setSelectedIdx(i);
          setMobilePane('EDIT');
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
        clearSavedDraft(draftKey);
        sfx.playSuccess();
        onClose();
        return;
      }

      if (isEditingExistingCustom && initialPack?.id) {
        await updateCustomQuiz(initialPack.id, pack);
      } else {
        await saveCustomQuiz(pack);
      }
      clearSavedDraft(draftKey);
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

  const metadataSummaryParts = [
    `${summary.total} ${summary.total === 1 ? 'item' : 'items'}`,
    summary.slides > 0 ? `${summary.slides} ${summary.slides === 1 ? 'Slide' : 'Slides'}` : null,
    summary.mcq > 0 ? `${summary.mcq} MCQ` : null,
    summary.trueFalse > 0 ? `${summary.trueFalse} T/F` : null,
    summary.typeAnswer > 0 ? `${summary.typeAnswer} Type` : null,
    summary.poll > 0 ? `${summary.poll} Poll` : null,
  ].filter(Boolean);

  const draftTimeLabel = draftSavedAtMs
    ? new Date(draftSavedAtMs).toLocaleTimeString(isArabic ? 'ar' : undefined, {
        hour: '2-digit',
        minute: '2-digit',
      })
    : null;

  return (
    <section
      className={`quiz-studio-page stack-md ${isArabic ? 'arabic-text' : ''}`}
      dir={isArabic ? 'rtl' : 'ltr'}
      data-testid="fullpage-quiz-studio"
      aria-label={isArabic ? 'استوديو إنشاء وتحرير الاختبارات' : isEditingExistingCustom ? 'Edit Quiz and Slide Studio' : 'Create Quiz and Slide Studio'}
    >
      {pendingDraft ? (
        <div
          className="card studio-draft-banner row-between row-wrap"
          data-testid="studio-draft-banner"
          style={{ gap: 10 }}
        >
          <div className="stack-xs" style={{ gap: 2 }}>
            <strong className="small">
              {isArabic ? 'تم العثور على مسودة غير محفوظة' : 'Unsaved draft found'}
            </strong>
            <span className="xs muted">
              {isArabic
                ? `${pendingDraft.title || 'بدون عنوان'} · ${pendingDraft.items.length} عناصر`
                : `${pendingDraft.title || 'Untitled'} · ${pendingDraft.items.length} items`}
            </span>
          </div>
          <div className="row" style={{ gap: 8 }}>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              data-testid="studio-discard-draft-btn"
              onClick={discardSavedDraft}
            >
              {isArabic ? 'تجاهل' : 'Discard'}
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              data-testid="studio-restore-draft-btn"
              onClick={restoreSavedDraft}
            >
              {isArabic ? 'استعادة المسودة' : 'Restore Draft'}
            </button>
          </div>
        </div>
      ) : null}

      {/* Full-Page Sticky Studio Command Bar */}
      <header className="card quiz-studio-topbar">
        <div className="row-between row-wrap" style={{ gap: 12 }}>
          <div className="row" style={{ gap: 12, minWidth: 0, flex: '1 1 300px' }}>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={onClose}
              data-testid="studio-back-btn"
              aria-label={isArabic ? 'العودة لمكتبة الاختبارات' : 'Back to Quiz Library'}
            >
              {isArabic ? '→ العودة للمكتبة' : '← Back to Library'}
            </button>
            <div className="stack-xs" style={{ gap: 2, minWidth: 0 }}>
              <h1 className="section-title" style={{ margin: 0 }}>
                {isEditingExistingCustom
                  ? isArabic
                    ? 'تعديل الاختبار والشرائح'
                    : 'Edit Quiz & Slide Deck'
                  : isArabic
                  ? 'استوديو تأليف الاختبارات والشرائح'
                  : 'Quiz & Slide Authoring Studio'}
              </h1>
              <div className="quiz-studio-meta-line xs muted tabular-nums">
                {metadataSummaryParts.map((part, i) => (
                  <React.Fragment key={part}>
                    {i > 0 ? <span aria-hidden="true">·</span> : null}
                    <span>{part}</span>
                  </React.Fragment>
                ))}
                {draftTimeLabel ? (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="studio-draft-status" data-testid="studio-draft-status">
                      {isArabic ? `تم حفظ المسودة ${draftTimeLabel}` : `Draft saved ${draftTimeLabel}`}
                    </span>
                  </>
                ) : null}
              </div>
            </div>
          </div>

          <div className="row-wrap" style={{ gap: 8 }}>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={loadStarterTemplate}
            >
              {isArabic ? 'قالب متنوّع' : 'Mixed Template'}
            </button>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              data-testid="builder-crime-storyline-template-btn"
              onClick={loadCrimeStorylineTemplate}
            >
              {isArabic ? 'قصة تحقيق' : 'Crime Storyline'}
            </button>
            {isEditingExistingCustom ? (
              <button
                type="button"
                className="btn btn-outline btn-sm"
                disabled={saving}
                data-testid="builder-save-copy-btn"
                onClick={() => void handleSave('SAVE_COPY')}
              >
                {isArabic ? 'حفظ كنسخة' : 'Save as Copy'}
              </button>
            ) : null}
            <button
              type="button"
              className="btn btn-outline btn-sm"
              disabled={saving}
              data-testid="builder-save-btn"
              onClick={() => void handleSave('SAVE')}
            >
              {saving
                ? isArabic
                  ? 'جارٍ الحفظ...'
                  : 'Saving...'
                : isEditingExistingCustom
                ? isArabic
                  ? 'حفظ التعديلات'
                  : 'Save Changes'
                : isArabic
                ? 'حفظ المجموعة'
                : 'Save Deck'}
            </button>
            {onPlaySolo ? (
              <button
                type="button"
                className="btn btn-mint btn-sm"
                data-testid="studio-save-play-solo-btn"
                disabled={saving}
                onClick={() => void handleSave('SOLO')}
              >
                {isArabic ? 'حفظ ولعب فردي' : 'Save & Play Solo'}
              </button>
            ) : null}
            {onHostLive ? (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={saving}
                onClick={() => void handleSave('HOST')}
              >
                {isArabic ? 'حفظ واستضافة مباشرة' : 'Save & Host Live'}
              </button>
            ) : null}
          </div>
        </div>
      </header>

      {/* Deck Settings & Storyline Bar */}
      <section className="card stack-sm quiz-studio-settings" aria-label={isArabic ? 'إعدادات المجموعة' : 'Deck details'}>
        <div className="row-between row-wrap" style={{ gap: 8 }}>
          <div className="row-wrap" style={{ gap: 10 }}>
            <strong className="small">{isArabic ? 'إعدادات المجموعة' : 'Deck Settings'}</strong>
            <span className="xs muted">
              {stripRichTextFormatting(title) || (isArabic ? 'مجموعة بدون عنوان' : 'Untitled Deck')} · {cefrLevel} · {language}
              {isStoryline ? (isArabic ? ' · تسلسل القصة' : ' · Storyline Chapters') : ''}
            </span>
          </div>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            aria-expanded={settingsExpanded}
            onClick={() => setSettingsExpanded((v) => !v)}
          >
            {settingsExpanded
              ? isArabic
                ? 'إخفاء الإعدادات ▲'
                : 'Hide Settings ▲'
              : isArabic
              ? 'تعديل الإعدادات ▼'
              : 'Edit Settings ▼'}
          </button>
        </div>

        {settingsExpanded ? (
          <div className="stack-sm">
            <div className="quiz-studio-meta-grid">
              <div className="stack-xs">
                <label htmlFor="builder-title" className="field-label">
                  {isArabic ? 'عنوان المجموعة' : 'Deck Title'}
                </label>
                <input
                  id="builder-title"
                  type="text"
                  dir="auto"
                  className="field"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={isArabic ? 'مثال: استكشاف الفضاء ومعلومات عامة' : 'e.g., Space Exploration & Trivia Deck'}
                />
              </div>
              <div className="stack-xs">
                <label htmlFor="builder-topic" className="field-label">
                  {isArabic ? 'الموضوع' : 'Topic'}
                </label>
                <input
                  id="builder-topic"
                  type="text"
                  dir="auto"
                  className="field"
                  value={topic}
                  onChange={(e) => setTopic(e.target.value)}
                />
              </div>
              <div className="stack-xs">
                <label htmlFor="builder-cefr" className="field-label">
                  {isArabic ? 'المستوى' : 'Level'}
                </label>
                <select
                  id="builder-cefr"
                  className="field"
                  value={cefrLevel}
                  onChange={(e) => setCefrLevel(e.target.value)}
                >
                  {CEFR_LEVELS.map((l) => (
                    <option key={l} value={l}>{l}</option>
                  ))}
                </select>
              </div>
              <div className="stack-xs">
                <span className="field-label">{isArabic ? 'اللغة' : 'Language'}</span>
                <div className="quiz-studio-segmented" role="group" aria-label={isArabic ? 'لغة المجموعة' : 'Deck language'}>
                  <button
                    type="button"
                    className={`quiz-studio-seg-btn ${language === 'EN' ? 'is-active' : ''}`}
                    onClick={() => setLanguage('EN')}
                  >
                    {isArabic ? 'الإنجليزية' : 'English'}
                  </button>
                  <button
                    type="button"
                    className={`quiz-studio-seg-btn ${language === 'AR' ? 'is-active' : ''}`}
                    onClick={() => setLanguage('AR')}
                  >
                    <SyriaLiberationFlag size="xs" /> {isArabic ? 'العربية' : 'Arabic'}
                  </button>
                </div>
              </div>
            </div>

            <div className="quiz-studio-storyline-row">
              <div className="stack-xs" style={{ flex: '1 1 260px', gap: 2 }}>
                <span className="small" style={{ fontWeight: 700 }}>
                  {isArabic ? (
                    'وضع القصة والتسلسل المترابط'
                  ) : (
                    <>
                      Storyline Chapter Order{' '}
                      <span className="xs muted arabic-text" dir="rtl">(وضع القصة والتسلسل)</span>
                    </>
                  )}
                </span>
                <span className="xs muted">
                  {isArabic
                    ? 'يحافظ على ترتيب الشرائح والأسئلة بدقة ويُفعّل زر «أنهيت القراءة — مستعد» في شرائح القصة.'
                    : 'Keeps slides and questions in exact chapter order and enables “Finished Reading — Ready” checks on story slides.'}
                </span>
              </div>
              <button
                type="button"
                data-testid="builder-storyline-toggle"
                className={`btn btn-sm ${isStoryline ? 'btn-primary' : 'btn-outline'}`}
                onClick={() => {
                  sfx.playClick();
                  setIsStoryline((prev) => !prev);
                }}
              >
                {isStoryline
                  ? isArabic
                    ? '✓ وضع القصة مفعّل'
                    : '✓ Storyline Enabled'
                  : isArabic
                  ? 'تفعيل وضع القصة'
                  : 'Enable Storyline Mode'}
              </button>
            </div>
          </div>
        ) : null}
      </section>

      {/* Main 3-Zone Full-Page Authoring Workspace */}
      <div className="quiz-studio-workspace">
        {/* Left Zone: Slide & Question Navigator Rail */}
        <QuizStudioOutlineRail
          isArabic={isArabic}
          items={items}
          safeIdx={safeIdx}
          typeMeta={TYPE_META}
          lastDeleted={lastDeleted}
          onAddItem={addItem}
          onUndoDelete={undoDelete}
          onSelectItem={(idx) => {
            sfx.playClick();
            setSelectedIdx(idx);
          }}
          onDuplicateItem={duplicateItem}
          onMoveItem={moveItem}
          onMoveItemToEdge={moveItemToEdge}
          onDeleteItem={deleteItem}
        />

        {/* Center + Right Split: Editor Canvas & Live Stage Preview */}
        {activeItem ? (
          <div className="quiz-studio-main-split">
            {/* Tablet/Mobile Mode Tabs */}
            <div className="quiz-studio-pane-tabs" role="tablist" aria-label={isArabic ? 'المحرر والمعاينة الحية' : 'Editor and live preview'}>
              <button
                type="button"
                role="tab"
                data-testid="studio-mobile-tab-edit"
                aria-selected={mobilePane === 'EDIT'}
                className={`quiz-studio-seg-btn ${mobilePane === 'EDIT' ? 'is-active' : ''}`}
                onClick={() => setMobilePane('EDIT')}
              >
                {isArabic ? `تحرير العنصر #${safeIdx + 1}` : `Edit Item #${safeIdx + 1}`}
              </button>
              <button
                type="button"
                role="tab"
                data-testid="studio-mobile-tab-preview"
                aria-selected={mobilePane === 'PREVIEW'}
                className={`quiz-studio-seg-btn ${mobilePane === 'PREVIEW' ? 'is-active' : ''}`}
                onClick={() => setMobilePane('PREVIEW')}
              >
                {isArabic ? 'معاينة العرض المباشر' : 'Live Stage Preview'}
              </button>
            </div>

            {/* Center Zone: Authoring Canvas */}
            <div
              className={`card stack-md quiz-studio-editor-pane ${mobilePane === 'PREVIEW' ? 'is-hidden-mobile' : ''}`}
              data-testid="studio-editor-pane"
            >
              <div className="stack-sm">
                <div className="row-between row-wrap" style={{ gap: 8 }}>
                  <div className="stack-xs" style={{ gap: 2 }}>
                    <span className="xs muted tabular-nums" style={{ fontWeight: 700 }}>
                      {isArabic ? `العنصر ${safeIdx + 1} من ${items.length}` : `Item ${safeIdx + 1} of ${items.length}`}
                    </span>
                    <h2 className="card-title" style={{ margin: 0 }}>
                      {TYPE_META[activeType].icon} {isArabic ? TYPE_META[activeType].labelAr : TYPE_META[activeType].label}
                    </h2>
                  </div>
                  <div className="quiz-studio-segmented" role="group" aria-label={isArabic ? 'نوع البطاقة' : 'Item format type'}>
                    {(['SLIDE', 'MULTIPLE_CHOICE', 'TRUE_FALSE', 'TYPE_ANSWER', 'POLL'] as QuizQuestionType[]).map((t) => (
                      <button
                        key={t}
                        type="button"
                        className={`quiz-studio-seg-btn ${activeType === t ? 'is-active' : ''}`}
                        onClick={() => switchItemType(t)}
                      >
                        {isArabic ? TYPE_META[t].shortLabelAr : TYPE_META[t].shortLabel}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <hr className="quiz-studio-divider" />

              {/* Primary Prompt / Slide Headline with Full Rich Text Toolbar */}
              <RichTextField
                id="builder-item-prompt"
                testId="builder-item-prompt"
                label={activeType === 'SLIDE' ? 'Slide Headline' : 'Question Prompt'}
                value={activeItem.prompt}
                onChange={(nextVal) => updateActive({ prompt: nextVal })}
                multiline
                rows={2}
                toolbarMode="always"
                className={hasArabicChars(activeItem.prompt) ? 'arabic-text' : ''}
                placeholder={
                  activeType === 'SLIDE'
                    ? 'Write your formatted slide headline...'
                    : 'Write your question — highlight words, bold keywords, or insert ____ blanks...'
                }
              />

              {/* Slide-Specific Authoring Fields */}
              {activeType === 'SLIDE' ? (
                <div className="stack-md">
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

                  <RichTextField
                    id="builder-slide-subtitle"
                    testId="builder-slide-subtitle"
                    label="Subtitle / Framing Line"
                    value={activeItem.slideSubtitle || ''}
                    onChange={(nextVal) => updateActive({ slideSubtitle: nextVal })}
                    toolbarMode="focus"
                    className={hasArabicChars(activeItem.slideSubtitle) ? 'arabic-text' : ''}
                    placeholder="Concise framing line shown beneath the headline..."
                  />

                  <RichTextField
                    id="builder-slide-bullets"
                    testId="builder-slide-bullets"
                    label="Key Bullet Points (one bullet per line — supports bold, highlight & colors)"
                    value={(activeItem.bullets || []).join('\n')}
                    onChange={(nextVal) => updateActive({ bullets: nextVal.split('\n') })}
                    multiline
                    rows={4}
                    toolbarMode="always"
                    className={hasArabicChars((activeItem.bullets || []).join(' ')) ? 'arabic-text' : ''}
                    placeholder="First bullet point&#10;Second bullet point"
                  />

                  <RichTextField
                    id="builder-slide-ar"
                    testId="builder-slide-ar"
                    label="Bilingual Arabic Companion Note (optional)"
                    value={activeItem.slideArabicNote || ''}
                    onChange={(nextVal) => updateActive({ slideArabicNote: nextVal })}
                    dir="rtl"
                    toolbarMode="focus"
                    className="arabic-text"
                    placeholder="ملاحظة عربية مساعدة..."
                  />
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
                      placeholder={language === 'AR' ? 'اكتب الإجابة الصحيحة...' : 'Enter the correct answer...'}
                      value={activeItem.options?.[0] || ''}
                      onChange={(e) => {
                        const val = e.target.value;
                        const others = (activeItem.acceptedAnswers || []).slice(1);
                        updateActive({ options: [val], acceptedAnswers: [val, ...others].filter((s) => s.length > 0) });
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
                      placeholder={language === 'AR' ? 'مثال: جواب1، جواب2' : 'e.g. alibi, an alibi'}
                      value={(activeItem.acceptedAnswers || activeItem.options || []).filter(Boolean).join(', ')}
                      onChange={(e) => {
                        const list = e.target.value.split(',').map((s) => s.trim()).filter(Boolean);
                        updateActive({
                          acceptedAnswers: list,
                          options: [list[0] || ''],
                        });
                      }}
                    />
                  </div>
                </div>
              ) : (
                <div className="stack-sm">
                  <div className="row-between" style={{ gap: 8 }}>
                    <span className="field-label" style={{ margin: 0 }}>
                      {activeType === 'POLL'
                        ? 'Poll Choices (every choice awards participation points)'
                        : 'Answer Choices (mark the correct answer)'}
                    </span>
                  </div>
                  <div className="quiz-studio-choices-grid">
                    {(activeType === 'TRUE_FALSE' ? [0, 1] : [0, 1, 2, 3]).map((optIdx) => {
                      const val = activeItem.options?.[optIdx] ?? '';
                      const isCorrect = Number(activeItem.correctIndex) === optIdx;
                      return (
                        <div
                          key={optIdx}
                          className={`quiz-studio-choice-box ${activeType !== 'POLL' && isCorrect ? 'is-correct' : ''}`}
                        >
                          <div className="row-between" style={{ gap: 8 }}>
                            <div className="row" style={{ gap: 8 }}>
                              <span className="xs muted tabular-nums" style={{ fontWeight: 800 }}>
                                {KAHOOT_SHAPES[optIdx % 4]} Choice {optIdx + 1}
                              </span>
                            </div>
                            {activeType !== 'POLL' ? (
                              <button
                                type="button"
                                className={`btn btn-sm ${isCorrect ? 'btn-mint' : 'btn-outline'}`}
                                style={{ minHeight: 34, padding: '4px 10px' }}
                                onClick={() => updateActive({ correctIndex: optIdx })}
                                aria-label={`Mark option ${optIdx + 1} as correct`}
                              >
                                {isCorrect ? '✓ Correct' : 'Set Correct'}
                              </button>
                            ) : (
                              <span className="xs muted">Open Vote</span>
                            )}
                          </div>
                          <input
                            id={`builder-choice-${optIdx}`}
                            data-testid={`builder-choice-${optIdx}`}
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

              {/* Timer & Teaching Tip */}
              <div className="stack-md">
                {activeType !== 'SLIDE' ? (
                  <div className="stack-xs">
                    <label htmlFor="builder-item-time" className="field-label">Round Timer (seconds)</label>
                    <div className="row-wrap" style={{ gap: 8, alignItems: 'center' }}>
                      <div className="quiz-studio-segmented" role="group" aria-label="Quick timer presets">
                        {QUICK_TIMERS.map((sec) => (
                          <button
                            key={sec}
                            type="button"
                            className={`quiz-studio-seg-btn tabular-nums ${Number(activeItem.timeLimitSec || 20) === sec ? 'is-active' : ''}`}
                            onClick={() => updateActive({ timeLimitSec: sec })}
                          >
                            {sec}s
                          </button>
                        ))}
                      </div>
                      <input
                        id="builder-item-time"
                        type="number"
                        min={5}
                        max={120}
                        className="field"
                        style={{ width: 92 }}
                        value={activeItem.timeLimitSec || 20}
                        onChange={(e) => updateActive({ timeLimitSec: Number(e.target.value) || 20 })}
                      />
                    </div>
                  </div>
                ) : null}

                <RichTextField
                  id="builder-item-tip"
                  testId="builder-item-tip"
                  label="Teaching Tip / Reveal Note"
                  value={activeItem.tip || ''}
                  onChange={(nextVal) => updateActive({ tip: nextVal })}
                  multiline
                  rows={2}
                  toolbarMode="focus"
                  className={hasArabicChars(activeItem.tip) ? 'arabic-text' : ''}
                  placeholder="Helpful formatted explanation shown after answer reveal..."
                />
              </div>

              <hr className="quiz-studio-divider" />

              {/* Visual Media / Artwork Picker */}
              <div className="stack-sm">
                <div className="row-between row-wrap" style={{ gap: 8 }}>
                  <span className="field-label" style={{ margin: 0 }}>
                    Visual Artwork &amp; Scene Image (optional)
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

                <div className="quiz-studio-artwork-grid">
                  {PRESET_ARTWORK.map((art) => {
                    const selected = activeItem.imageUrl === art.url;
                    return (
                      <button
                        key={art.url}
                        type="button"
                        className={`quiz-studio-art-card ${selected ? 'is-selected' : ''}`}
                        onClick={() =>
                          updateActive({
                            imageUrl: art.url,
                            imageCaption: activeItem.imageCaption || art.label,
                          })
                        }
                      >
                        <img src={art.url} alt={art.label} referrerPolicy="no-referrer" />
                        <span>{art.label}</span>
                      </button>
                    );
                  })}
                </div>

                <div className="grid-2" style={{ alignItems: 'end' }}>
                  <div className="stack-xs">
                    <label htmlFor="builder-item-image" className="xs muted">
                      Custom Image URL (https:// or /assets/...)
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

                {hasInvalidMediaInput ? (
                  <span className="xs" style={{ color: 'var(--error)', fontWeight: 700 }}>
                    Enter a valid https://, http://, /assets/..., or data:image/... URL.
                  </span>
                ) : null}
              </div>
            </div>

            {/* Right Zone: Real-Time Formatted Stage Preview */}
            <QuizStudioPreviewPane
              isArabic={isArabic}
              mobilePane={mobilePane}
              safeIdx={safeIdx}
              activeItem={activeItem}
              activeType={activeType}
              typeMeta={TYPE_META}
              accentClass={accentClass}
              activeMediaUrl={activeMediaUrl}
              isStoryline={isStoryline}
              previewReveal={previewReveal}
              onToggleReveal={() => setPreviewReveal((r) => !r)}
            />
          </div>
        ) : null}
      </div>
    </section>
  );
};
