import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CefrLevel, QuizPack, QuizQuestion, QuizQuestionType } from '../types';
import { useApp } from '../context/AppContext';
import { getQuestionType, sanitizeMediaUrl, summarizeQuizComposition } from '../utils/quizLogic';
import { QuizStudioOutlineRail } from './quiz/QuizStudioOutlineRail';
import { QuizStudioPreviewPane } from './quiz/QuizStudioPreviewPane';
import { QuizStudioHeaderAndSettings } from './quiz/QuizStudioHeaderAndSettings';
import { QuizStudioEditorCanvas } from './quiz/QuizStudioEditorCanvas';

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
      topic: String(parsed.topic || ''),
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
      prompt: '',
      type: 'SLIDE',
      options: [],
      correctIndex: 0,
      timeLimitSec: 0,
      slideLayout: 'KEY_TAKEAWAY',
      slideAccent: 'INDIGO',
      slideEmoji: '📖',
      slideSubtitle: '',
      bullets: [],
      slideArabicNote: '',
      tip: '',
    };
  }
  if (type === 'TRUE_FALSE') {
    return {
      prompt: '',
      type: 'TRUE_FALSE',
      options: isArabic ? ['صحيح', 'خطأ'] : ['True', 'False'],
      correctIndex: 0,
      timeLimitSec: 18,
      tip: '',
    };
  }
  if (type === 'TYPE_ANSWER') {
    return {
      prompt: '',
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
      prompt: '',
      type: 'POLL',
      options: ['', '', '', ''],
      correctIndex: 0,
      timeLimitSec: 18,
      tip: '',
    };
  }
  return {
    prompt: '',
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
  onSaved?: (pack: QuizPack) => void | Promise<void>;
}> = ({ initialPack, onClose, onPlaySolo, onHostLive, onSaved }) => {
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
      : ''
  );
  const [topic, setTopic] = useState(initialPack?.topic || '');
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
      : [makeEmptyItem('MULTIPLE_CHOICE', initialLang === 'AR' || isArabic)]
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
    const hasDraftContent =
      Boolean(found.title.trim()) ||
      Boolean(found.topic.trim()) ||
      found.items.some((q) => Boolean(q.prompt?.trim()) || (q.options || []).some((o) => Boolean(o?.trim())));
    if (!hasDraftContent && !initialPack) return null;
    const matchesInitial =
      found.title === (initialPack?.title || '') &&
      found.topic === (initialPack?.topic || '') &&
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
    const hasAnyContent =
      Boolean(title.trim()) ||
      Boolean(topic.trim()) ||
      items.some(
        (q) =>
          Boolean(q.prompt?.trim()) ||
          Boolean(q.imageUrl?.trim()) ||
          Boolean(q.tip?.trim()) ||
          (q.options || []).some((o) => {
            const clean = String(o || '').trim();
            return clean && clean !== 'True' && clean !== 'False' && clean !== 'صحيح' && clean !== 'خطأ';
          })
      );
    if (!initialPack && !hasAnyContent) return;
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
  }, [title, topic, language, cefrLevel, isStoryline, items, draftKey, pendingDraft, initialPack]);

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
          {
            prompt: '**شريحة معرفية جديدة**',
            type: 'SLIDE',
            options: [],
            correctIndex: 0,
            timeLimitSec: 0,
            slideLayout: 'KEY_TAKEAWAY',
            slideAccent: 'INDIGO',
            slideEmoji: '✨',
            slideSubtitle: 'ملخص سريع قبل الأسئلة التفاعلية',
            bullets: ['**الفكرة الأولى**: اشرح القاعدة بوضوح', 'مثال عملي سريع للفريق ==مهم=='],
            slideArabicNote: 'ملاحظة مساعدة للمشاركين قبل بدء التحدي.',
            tip: 'اضغط متابعة للانتقال!',
          },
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
          {
            prompt: 'تصويت الفريق: ما رأيك في...؟',
            type: 'POLL',
            options: ['ممتاز', 'جيد', 'سهل', 'يحتاج مراجعة'],
            correctIndex: 0,
            timeLimitSec: 18,
            tip: 'جولة تصويت مفتوحة بلا خصم نقاط!',
          },
          {
            prompt: 'اكتب سؤال الاختيار من متعدد هنا',
            type: 'MULTIPLE_CHOICE',
            options: ['', '', '', ''],
            correctIndex: 0,
            timeLimitSec: 20,
            tip: '',
          },
        ]
      : [
          {
            prompt: '**Key Lesson Spotlight**',
            type: 'SLIDE',
            options: [],
            correctIndex: 0,
            timeLimitSec: 0,
            slideLayout: 'KEY_TAKEAWAY',
            slideAccent: 'INDIGO',
            slideEmoji: '✨',
            slideSubtitle: 'Quick visual takeaway before the next question',
            bullets: ['Highlight the ==key rule== or concept clearly', 'Give one memorable *real-life* example'],
            slideArabicNote: 'ملاحظة عربية مساعدة لتثبيت المعنى.',
            tip: 'Press **Continue** when everyone is ready!',
          },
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
          {
            prompt: 'Quick Poll: ==What is your pick?==',
            type: 'POLL',
            options: ['Option A', 'Option B', 'Option C', 'Option D'],
            correctIndex: 0,
            timeLimitSec: 18,
            tip: 'Open vote — no wrong answers!',
          },
          {
            prompt: 'Write your **multiple-choice** question here',
            type: 'MULTIPLE_CHOICE',
            options: ['', '', '', ''],
            correctIndex: 0,
            timeLimitSec: 20,
            tip: '',
          },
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
      topic: topic.trim().slice(0, 40),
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
        await onSaved?.(copyPack);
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
      await onSaved?.(pack);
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
      <QuizStudioHeaderAndSettings
        isArabic={isArabic}
        isEditingExistingCustom={isEditingExistingCustom}
        saving={saving}
        canPlaySolo={Boolean(onPlaySolo)}
        canHostLive={Boolean(onHostLive)}
        title={title}
        topic={topic}
        cefrLevel={cefrLevel}
        language={language}
        isStoryline={isStoryline}
        settingsExpanded={settingsExpanded}
        metadataSummaryParts={metadataSummaryParts}
        draftTimeLabel={draftTimeLabel}
        pendingDraft={
          pendingDraft
            ? { title: pendingDraft.title, itemCount: pendingDraft.items.length }
            : null
        }
        onDiscardDraft={discardSavedDraft}
        onRestoreDraft={restoreSavedDraft}
        onClose={onClose}
        onLoadStarterTemplate={loadStarterTemplate}
        onLoadCrimeStorylineTemplate={loadCrimeStorylineTemplate}
        onSave={(mode) => void handleSave(mode)}
        onToggleSettingsExpanded={() => setSettingsExpanded((v) => !v)}
        onTitleChange={setTitle}
        onTopicChange={setTopic}
        onCefrLevelChange={setCefrLevel}
        onLanguageChange={setLanguage}
        onToggleStoryline={() => {
          sfx.playClick();
          setIsStoryline((prev) => !prev);
        }}
      />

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
            <QuizStudioEditorCanvas
              isArabic={isArabic}
              mobilePane={mobilePane}
              language={language}
              safeIdx={safeIdx}
              totalItems={items.length}
              activeItem={activeItem}
              activeType={activeType}
              typeMeta={TYPE_META}
              hasInvalidMediaInput={hasInvalidMediaInput}
              onSwitchItemType={switchItemType}
              onUpdateActive={updateActive}
            />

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
