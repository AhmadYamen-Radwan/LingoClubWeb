import React, { useEffect, useState } from 'react';
import { CefrLevel, QuizPack, QuizQuestion, QuizQuestionType } from '../types';
import { CEFR_LEVELS, STUDIO_MEDIA_PRESETS } from '../utils/constants';
import {
  ALL_QUIZ_QUESTION_TYPES,
  getQuizQuestionTypeMeta,
  normalizeQuizQuestion,
  normalizeQuizQuestionType,
  sanitizeMediaUrl,
  summarizeQuizTypes,
} from '../utils/quizLogic';
import { hasArabicChars, resolveTextDirection } from '../utils/gameLogic';
import { useUiLanguage } from '../hooks/useUiLanguage';

const QTYPE_AR: Record<QuizQuestionType, { label: string; short: string }> = {
  MULTIPLE_CHOICE: { label: 'اختيار من متعدّد', short: '4 خيارات' },
  IMAGE_CHOICE: { label: 'سؤال بالصورة', short: 'صورة' },
  SLIDE: { label: 'شريحة شرح', short: 'شريحة' },
  TRUE_FALSE: { label: 'صح ولا غلط', short: 'صح/غلط' },
  TYPE_ANSWER: { label: 'اكتب الجواب', short: 'كتابة' },
  CLOZE: { label: 'كمّل الفراغ', short: 'فراغ' },
  ORDER_WORDS: { label: 'رتّب الكلمات', short: 'ترتيب' },
};

interface QuizBuilderModalProps {
  open: boolean;
  initialQuiz: QuizPack | null;
  isEditingExisting: boolean;
  onClose: () => void;
  onSave: (quiz: Omit<QuizPack, 'id'>, existingId?: string) => Promise<void>;
  onPlayNow?: (quiz: Omit<QuizPack, 'id'>) => void;
}

async function compressImageFileToDataUrl(file: File): Promise<string> {
  const readerUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read image file'));
    reader.readAsDataURL(file);
  });
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Invalid image file'));
    el.src = readerUrl;
  });
  const maxDim = 480;
  const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
  const w = Math.max(48, Math.round((img.width || maxDim) * scale));
  const h = Math.max(48, Math.round((img.height || maxDim) * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return sanitizeMediaUrl(readerUrl);
  ctx.drawImage(img, 0, 0, w, h);
  const jpegUrl = canvas.toDataURL('image/jpeg', 0.72);
  return jpegUrl.length <= 75_000 ? jpegUrl : canvas.toDataURL('image/jpeg', 0.5);
}

function createStarterQuestion(type: QuizQuestionType, language: 'EN' | 'AR'): QuizQuestion {
  const isAr = language === 'AR';
  switch (type) {
    case 'IMAGE_CHOICE':
      return normalizeQuizQuestion({
        questionType: 'IMAGE_CHOICE',
        prompt: isAr
          ? 'تأمّل الصورة التالية: أي عبارة تصف هذا الموقف بأفضل شكل؟'
          : 'Look closely at the studio image: which idiom fits this moment best?',
        imageUrl: STUDIO_MEDIA_PRESETS[0].url,
        imageCaption: isAr ? STUDIO_MEDIA_PRESETS[0].arHint : STUDIO_MEDIA_PRESETS[0].sceneHint,
        options: isAr
          ? ['التفكير السريع تحت الأضواء', 'تجاهل القواعد والانسحاب', 'النوم أثناء المسابقة', 'إغلاق المصابيح مبكراً']
          : ['Think on your feet in a live challenge', 'Leave the room before round one', 'Turn off every microphone', 'Cancel plans silently'],
        correctIndex: 0,
        timeLimitSec: 20,
        tip: isAr ? 'اربط المشهد البصري بالتعبير المناسب.' : 'Visual clues make new idioms stick faster.',
      });
    case 'SLIDE':
      return normalizeQuizQuestion({
        questionType: 'SLIDE',
        prompt: isAr ? '🎞️ شريحة شرح: استراتيجية التحدي السريع' : '🎞️ Briefing Slide: Key Expression Preview',
        slideTitle: isAr ? '🎞️ شريحة شرح: استراتيجية التحدي السريع' : '🎞️ Briefing Slide: Key Expression Preview',
        slideBody: isAr
          ? 'استعرض هذه النقاط مع فريقك قبل السؤال التالي — الشرائح التوضيحية لا تخصم أي نقاط!'
          : 'Share these quick club tips before the next question — info slides never penalize accuracy!',
        slideBullets: isAr
          ? ['اقرأ الصورة والكلمة المفتاحية أولاً', 'تعاون مع فريقك في اختيار التعبير الطبيعي']
          : ['Spot visual details in the scene before tapping', 'Watch for streaks: +50 bonus pts per chain'],
        imageUrl: STUDIO_MEDIA_PRESETS[3].url,
        imageCaption: isAr ? STUDIO_MEDIA_PRESETS[3].arHint : STUDIO_MEDIA_PRESETS[3].sceneHint,
        options: ['Continue'],
        correctIndex: 0,
        timeLimitSec: 20,
        tip: isAr ? 'اضغط متابعة للانتقال للسؤال التالي.' : 'Tap Continue when everyone is ready.',
      });
    case 'TRUE_FALSE':
      return normalizeQuizQuestion({
        questionType: 'TRUE_FALSE',
        prompt: isAr
          ? 'الكلمة "سريع" هي مرادف لكلمة "بطيء".'
          : 'True or False: "Resilient" means able to recover quickly from difficulties.',
        options: isAr ? ['صح', 'خطأ'] : ['True', 'False'],
        correctIndex: isAr ? 1 : 0,
        timeLimitSec: 15,
        tip: isAr ? 'سريع عكس بطيء.' : 'Resilient comes from bouncing back.',
      });
    case 'TYPE_ANSWER':
      return normalizeQuizQuestion({
        questionType: 'TYPE_ANSWER',
        prompt: isAr
          ? 'اكتب المرادف الإنجليزي لكلمة "التحدي" (كلمة واحدة):'
          : 'Type the English word meaning "feeling grateful and thankful" (1 word):',
        options: [isAr ? 'challenge' : 'thankful', '—'],
        correctIndex: 0,
        acceptedAnswers: isAr ? ['challenge', 'تحدي'] : ['thankful', 'grateful'],
        timeLimitSec: 25,
        tip: isAr ? 'فكر في الكلمة الأساسية.' : 'Synonyms like grateful are also accepted.',
      });
    case 'CLOZE':
      return normalizeQuizQuestion({
        questionType: 'CLOZE',
        prompt: isAr ? 'أكمل الجملة بالكلمة المناسبة:' : 'Complete the sentence with the best word:',
        beforeBlank: isAr ? 'قررتُ أن' : 'After practicing every morning, her English fluency',
        afterBlank: isAr ? 'مهاراتي في المحادثة هذا الأسبوع.' : 'rapidly.',
        options: isAr
          ? ['أطوّر', 'أُضيع', 'أتجاهل', 'أُغلق']
          : ['improved', 'forgot', 'canceled', 'delayed'],
        correctIndex: 0,
        timeLimitSec: 20,
        tip: isAr ? 'اختر الفعل الإيجابي المناسب للسياق.' : 'Look for the verb showing progress.',
      });
    case 'ORDER_WORDS':
      return normalizeQuizQuestion({
        questionType: 'ORDER_WORDS',
        prompt: isAr ? 'رتّب الكلمات لتكوين جملة صحيحة:' : 'Tap the words in natural English order:',
        tokens: isAr
          ? ['نتعلّم', 'معاً', 'كل', 'يوم']
          : ['Practice', 'makes', 'every', 'conversation', 'easier'],
        options: [
          isAr ? 'نتعلّم معاً كل يوم' : 'Practice makes every conversation easier',
          isAr ? 'يوم كل معاً نتعلّم' : 'easier conversation every makes Practice',
        ],
        correctIndex: 0,
        timeLimitSec: 25,
        tip: isAr ? 'ابدأ بالفعل ثم الظرف.' : 'Start with the subject noun + verb.',
      });
    case 'MULTIPLE_CHOICE':
    default:
      return normalizeQuizQuestion({
        questionType: 'MULTIPLE_CHOICE',
        prompt: isAr ? 'ما معنى كلمة "Collaborative"؟' : 'Which phrase best means "collaborative"?',
        options: isAr
          ? ['تعاوني بروح الفريق', 'منعزل تماماً', 'متسرع وغاضب', 'بطيء ومؤجل']
          : ['Working well together as a team', 'Refusing to share ideas', 'Speaking quietly alone', 'Canceling plans early'],
        correctIndex: 0,
        timeLimitSec: 20,
        tip: isAr ? 'Co- تعني معاً.' : 'The prefix co- signals working together.',
      });
  }
}

function convertQuestionToType(q: QuizQuestion, targetType: QuizQuestionType, language: 'EN' | 'AR'): QuizQuestion {
  const currentType = normalizeQuizQuestionType(q);
  if (currentType === targetType) return normalizeQuizQuestion(q);
  const currentCorrect = q.options[Number(q.correctIndex) || 0] || q.acceptedAnswers?.[0] || '';
  const isAr = language === 'AR' || hasArabicChars(q.prompt);

  if (targetType === 'SLIDE') {
    const starter = createStarterQuestion('SLIDE', isAr ? 'AR' : 'EN');
    return normalizeQuizQuestion({
      ...q,
      questionType: 'SLIDE',
      slideTitle: q.slideTitle || q.prompt || starter.slideTitle,
      slideBody: q.slideBody || q.tip || starter.slideBody,
      slideBullets: q.slideBullets?.length ? q.slideBullets : starter.slideBullets,
      imageUrl: q.imageUrl || starter.imageUrl,
      imageCaption: q.imageCaption || starter.imageCaption,
      options: ['Continue'],
      correctIndex: 0,
      beforeBlank: undefined,
      afterBlank: undefined,
      acceptedAnswers: undefined,
      tokens: undefined,
    });
  }

  if (targetType === 'IMAGE_CHOICE') {
    const starter = createStarterQuestion('IMAGE_CHOICE', isAr ? 'AR' : 'EN');
    return normalizeQuizQuestion({
      ...q,
      questionType: 'IMAGE_CHOICE',
      imageUrl: q.imageUrl || starter.imageUrl,
      imageCaption: q.imageCaption || starter.imageCaption,
      options:
        q.options.length >= 4
          ? q.options.slice(0, 4)
          : [currentCorrect || starter.options[0], ...starter.options.slice(1)],
      correctIndex: q.options.length >= 4 ? Number(q.correctIndex) || 0 : 0,
      beforeBlank: undefined,
      afterBlank: undefined,
      acceptedAnswers: undefined,
      tokens: undefined,
      slideTitle: undefined,
      slideBody: undefined,
      slideBullets: undefined,
    });
  }

  if (targetType === 'TRUE_FALSE') {
    return normalizeQuizQuestion({
      ...q,
      questionType: 'TRUE_FALSE',
      prompt: `True or False: "${currentCorrect || q.prompt}" matches — ${q.prompt}`,
      options: isAr ? ['صح', 'خطأ'] : ['True', 'False'],
      correctIndex: 0,
      beforeBlank: undefined,
      afterBlank: undefined,
      acceptedAnswers: undefined,
      tokens: undefined,
      slideTitle: undefined,
      slideBody: undefined,
      slideBullets: undefined,
    });
  }

  if (targetType === 'TYPE_ANSWER') {
    return normalizeQuizQuestion({
      ...q,
      questionType: 'TYPE_ANSWER',
      acceptedAnswers: currentCorrect ? [currentCorrect] : ['answer'],
      options: [currentCorrect || 'answer', '—'],
      correctIndex: 0,
      beforeBlank: undefined,
      afterBlank: undefined,
      tokens: undefined,
      slideTitle: undefined,
      slideBody: undefined,
      slideBullets: undefined,
    });
  }

  if (targetType === 'CLOZE') {
    const cleanPrompt = q.prompt.replace(/\?+$/, '');
    return normalizeQuizQuestion({
      ...q,
      questionType: 'CLOZE',
      prompt: isAr ? 'أكمل الفراغ بالكلمة الصحيحة:' : 'Fill in the missing blank:',
      beforeBlank: `${cleanPrompt}:`,
      afterBlank: '.',
      options: q.options.length >= 4 ? q.options.slice(0, 4) : [currentCorrect || 'Option 1', 'Option 2', 'Option 3', 'Option 4'],
      correctIndex: q.options.length >= 4 ? Number(q.correctIndex) || 0 : 0,
      acceptedAnswers: undefined,
      tokens: undefined,
      slideTitle: undefined,
      slideBody: undefined,
      slideBullets: undefined,
    });
  }

  if (targetType === 'ORDER_WORDS') {
    const candidatePhrase =
      currentCorrect.split(/\s+/).filter(Boolean).length >= 3
        ? currentCorrect
        : q.prompt.split(/\s+/).filter(Boolean).length >= 3
        ? q.prompt
        : isAr
        ? 'نحن نتعلم كلمات جديدة'
        : 'We learn better together';
    const tokens = candidatePhrase.split(/\s+/).filter(Boolean).slice(0, 8);
    return normalizeQuizQuestion({
      ...q,
      questionType: 'ORDER_WORDS',
      prompt: isAr ? 'رتّب الكلمات لتكوين الجملة الصحيحة:' : 'Arrange the words in the right order:',
      tokens,
      options: [tokens.join(' '), [...tokens].reverse().join(' ')],
      correctIndex: 0,
      beforeBlank: undefined,
      afterBlank: undefined,
      acceptedAnswers: undefined,
      slideTitle: undefined,
      slideBody: undefined,
      slideBullets: undefined,
    });
  }

  const starter = createStarterQuestion('MULTIPLE_CHOICE', isAr ? 'AR' : 'EN');
  return normalizeQuizQuestion({
    ...q,
    questionType: 'MULTIPLE_CHOICE',
    options: q.options.length >= 4 ? q.options.slice(0, 4) : [currentCorrect || starter.options[0], ...starter.options.slice(1)],
    correctIndex: q.options.length >= 4 ? Number(q.correctIndex) || 0 : 0,
    beforeBlank: undefined,
    afterBlank: undefined,
    acceptedAnswers: undefined,
    tokens: undefined,
    slideTitle: undefined,
    slideBody: undefined,
    slideBullets: undefined,
  });
}

export const QuizBuilderModal: React.FC<QuizBuilderModalProps> = ({
  open,
  initialQuiz,
  isEditingExisting,
  onClose,
  onSave,
  onPlayNow,
}) => {
  const { isArabic } = useUiLanguage();
  const tr = (en: string, arSy: string) => (isArabic ? arSy : en);

  const [title, setTitle] = useState('');
  const [topic, setTopic] = useState('Mixed Party Challenge');
  const [cefrLevel, setCefrLevel] = useState<CefrLevel | string>(CefrLevel.B1);
  const [language, setLanguage] = useState<'EN' | 'AR'>('EN');
  const [questions, setQuestions] = useState<QuizQuestion[]>([]);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setSaveError(null);
    if (initialQuiz) {
      setTitle(
        isEditingExisting
          ? initialQuiz.title
          : `${initialQuiz.title} (${isArabic ? 'نسختي' : 'Custom'})`
      );
      setTopic(initialQuiz.topic || (isArabic ? 'إنجليزي يومي' : 'English'));
      setCefrLevel(initialQuiz.cefrLevel || CefrLevel.B1);
      const detectedLang =
        initialQuiz.language ||
        (hasArabicChars(initialQuiz.title) || hasArabicChars(initialQuiz.questions?.[0]?.prompt) ? 'AR' : 'EN');
      setLanguage(detectedLang);
      setQuestions(
        (initialQuiz.questions || []).map((q) => normalizeQuizQuestion(q))
      );
    } else {
      const defaultLang: 'EN' | 'AR' = isArabic ? 'AR' : 'EN';
      setTitle(isArabic ? 'مسابقتي المنوّعة' : 'My Custom Mixed Quiz');
      setTopic(isArabic ? 'إنجليزي يومي' : 'Everyday English');
      setCefrLevel(CefrLevel.B1);
      setLanguage(defaultLang);
      setQuestions([
        createStarterQuestion('SLIDE', defaultLang),
        createStarterQuestion('IMAGE_CHOICE', defaultLang),
        createStarterQuestion('MULTIPLE_CHOICE', defaultLang),
        createStarterQuestion('TRUE_FALSE', defaultLang),
        createStarterQuestion('CLOZE', defaultLang),
        createStarterQuestion('TYPE_ANSWER', defaultLang),
        createStarterQuestion('ORDER_WORDS', defaultLang),
      ]);
    }
  }, [initialQuiz, isArabic, isEditingExisting, open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, open]);

  if (!open) return null;

  const typeSummary = summarizeQuizTypes(questions);

  const updateQuestionAt = (idx: number, patch: Partial<QuizQuestion>) => {
    setQuestions((prev) => prev.map((q, i) => (i === idx ? { ...q, ...patch } : q)));
  };

  const changeQuestionTypeAt = (idx: number, nextType: QuizQuestionType) => {
    setQuestions((prev) =>
      prev.map((q, i) => (i === idx ? convertQuestionToType(q, nextType, language) : q))
    );
  };

  const handleAddQuestion = (type: QuizQuestionType) => {
    setQuestions((prev) => [...prev, createStarterQuestion(type, language)]);
  };

  const handleDuplicateQuestion = (idx: number) => {
    setQuestions((prev) => {
      const source = prev[idx];
      if (!source || prev.length >= 60) return prev;
      const copy: QuizQuestion = normalizeQuizQuestion({ ...source });
      const next = [...prev];
      next.splice(idx + 1, 0, copy);
      return next;
    });
  };

  const handleMoveQuestion = (idx: number, delta: -1 | 1) => {
    setQuestions((prev) => {
      const target = idx + delta;
      if (target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      const [item] = next.splice(idx, 1);
      next.splice(target, 0, item);
      return next;
    });
  };

  const handleAutoMixTypes = () => {
    setQuestions((prev) =>
      prev.map((q, idx) => {
        const targetType = ALL_QUIZ_QUESTION_TYPES[idx % ALL_QUIZ_QUESTION_TYPES.length];
        return convertQuestionToType(q, targetType, language);
      })
    );
  };

  const handleRemoveQuestion = (idx: number) => {
    if (questions.length <= 1) return;
    setQuestions((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleImageFileSelect = async (qIdx: number, e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const dataUrl = await compressImageFileToDataUrl(file);
      if (dataUrl) {
        updateQuestionAt(qIdx, { imageUrl: dataUrl });
      }
    } catch {
      // Ignore unreadable image uploads cleanly
    }
  };

  const buildPayload = (): Omit<QuizPack, 'id'> => ({
    title: title.trim() || tr('Mixed Party Quiz', 'مسابقة منوّعة'),
    topic: topic.trim() || tr('Mixed', 'منوّع'),
    cefrLevel,
    language,
    questions: questions.map((q) => normalizeQuizQuestion(q)),
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving || questions.length === 0) return;
    setSaveError(null);
    setSaving(true);
    try {
      await onSave(buildPayload(), isEditingExisting && initialQuiz ? initialQuiz.id : undefined);
      onClose();
    } catch (err) {
      setSaveError(
        err instanceof Error
          ? err.message
          : tr('Could not save quiz. Please check your inputs and try again.', 'ما قدرنا نحفظ المسابقة. شيّك عالحقول وجرّب مرة تانية.')
      );
    } finally {
      setSaving(false);
    }
  };

  const modalTitle = isEditingExisting
    ? tr('✏️ Edit Custom Quiz', '✏️ تعديل المسابقة')
    : initialQuiz
    ? tr('✏️ Edit & Save Custom Copy', '✏️ عدّل واحفظ نسخة إلك')
    : tr('✨ Add New Custom Quiz', '✨ إنشاء مسابقة جديدة');

  return (
    <div
      className="modal-root"
      role="dialog"
      aria-modal="true"
      aria-label={tr('Custom Multi-Type Quiz Builder', 'منشئ المسابقات المنوّعة')}
      onClick={onClose}
      data-testid="quiz-builder-modal"
    >
      <div
        className="modal-card stack-md"
        style={{ maxWidth: 840, width: '96vw', maxHeight: '90vh', overflowY: 'auto' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="row-between">
          <div>
            <h3 className="card-title" style={{ margin: 0 }}>
              {modalTitle}
            </h3>
            <p className="xs muted" style={{ margin: '2px 0 0' }}>
              {tr(
                'Edit existing questions or add custom Info Slides, Image Questions, Multiple Choice, True/False, Type Answer, Cloze, and Word Order.',
                'عدّل الأسئلة أو ضيف شرائح شرح، أسئلة بالصور، اختيار من متعدّد، صح/غلط، كتابة جواب، إكمال فراغ، وترتيب كلمات.'
              )}
            </p>
          </div>
          <button type="button" className="btn-icon" aria-label={tr('Close quiz builder', 'سكّر منشئ المسابقات')} onClick={onClose}>
            ✕
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="stack-md">
          <div className="card-soft-primary stack-sm">
            <div className="grid-2">
              <label className="stack-sm">
                <span className="xs bold muted">{tr('Quiz Title', 'عنوان المسابقة')}</span>
                <input
                  type="text"
                  dir="auto"
                  className="field"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  maxLength={80}
                  required
                />
              </label>
              <label className="stack-sm">
                <span className="xs bold muted">{tr('Topic', 'الموضوع')}</span>
                <input
                  type="text"
                  dir="auto"
                  className="field"
                  value={topic}
                  onChange={(e) => setTopic(e.target.value)}
                  maxLength={40}
                  required
                />
              </label>
            </div>
            <div className="row-between row-wrap">
              <div className="row row-wrap">
                {CEFR_LEVELS.map((lvl) => (
                  <button
                    key={lvl}
                    type="button"
                    className={`chip ${cefrLevel === lvl ? 'selected' : ''}`}
                    onClick={() => setCefrLevel(lvl)}
                  >
                    {lvl}
                  </button>
                ))}
                <button
                  type="button"
                  className={`chip ${language === 'EN' ? 'selected' : ''}`}
                  onClick={() => setLanguage('EN')}
                >
                  🇬🇧 {tr('EN', 'إنجليزي')}
                </button>
                <button
                  type="button"
                  className={`chip ${language === 'AR' ? 'selected' : ''}`}
                  onClick={() => setLanguage('AR')}
                >
                  🌙 {tr('AR', 'عربي')}
                </button>
              </div>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                data-testid="builder-automix-btn"
                onClick={handleAutoMixTypes}
              >
                {tr('🔀 Auto-Mix All 7 Types', '🔀 خلط تلقائي للأنواع الـ 7')}
              </button>
            </div>

            <div className="row row-wrap" style={{ gap: 6 }}>
              <span className="xs bold muted">
                {tr(`Mix (${questions.length} items):`, `التوزيعة (${questions.length} عنصر):`)}
              </span>
              {typeSummary.map((s) => (
                <span key={s.type} className="badge-pill badge-indigo">
                  {s.icon} {isArabic ? QTYPE_AR[s.type].short : s.short} ×{s.count}
                </span>
              ))}
            </div>
          </div>

          <div className="stack-sm">
            {questions.map((q, qIdx) => {
              const qType = normalizeQuizQuestionType(q);
              const meta = getQuizQuestionTypeMeta(qType);
              const cleanImg = sanitizeMediaUrl(q.imageUrl);
              return (
                <div
                  key={`builder-q-${qIdx}`}
                  className="card stack-sm"
                  style={{ borderInlineStart: `4px solid ${qType === 'SLIDE' ? 'var(--tertiary)' : 'var(--primary)'}` }}
                  data-testid={`builder-question-${qIdx}`}
                >
                  <div className="row-between row-wrap">
                    <div className="row row-wrap">
                      <span className="badge-pill badge-indigo">
                        {qType === 'SLIDE'
                          ? tr(`Slide #${qIdx + 1}`, `شريحة #${qIdx + 1}`)
                          : tr(`Q${qIdx + 1}`, `س${qIdx + 1}`)}{' '}
                        · {meta.icon} {isArabic ? QTYPE_AR[qType].label : meta.label}
                      </span>
                      <select
                        className="field"
                        style={{ width: 'auto', minHeight: 34, padding: '4px 10px' }}
                        value={qType}
                        onChange={(e) => changeQuestionTypeAt(qIdx, e.target.value as QuizQuestionType)}
                        aria-label={tr(`Question ${qIdx + 1} type`, `نوع السؤال ${qIdx + 1}`)}
                      >
                        {ALL_QUIZ_QUESTION_TYPES.map((t) => {
                          const tm = getQuizQuestionTypeMeta(t);
                          return (
                            <option key={t} value={t}>
                              {tm.icon} {isArabic ? QTYPE_AR[t].label : tm.label}
                            </option>
                          );
                        })}
                      </select>
                      <select
                        className="field"
                        style={{ width: 'auto', minHeight: 34, padding: '4px 10px' }}
                        value={q.timeLimitSec}
                        onChange={(e) => updateQuestionAt(qIdx, { timeLimitSec: Number(e.target.value) || 20 })}
                        aria-label={tr(`Question ${qIdx + 1} time limit`, `وقت السؤال ${qIdx + 1}`)}
                      >
                        {[10, 15, 20, 25, 30, 45].map((sec) => (
                          <option key={sec} value={sec}>
                            ⏱ {sec}{tr('s', 'ث')}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="row" style={{ gap: 6 }}>
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        disabled={qIdx === 0}
                        aria-label={tr(`Move question ${qIdx + 1} up`, `طلّع السؤال ${qIdx + 1} لفوق`)}
                        title={tr('Move up', 'لفوق')}
                        onClick={() => handleMoveQuestion(qIdx, -1)}
                      >
                        ↑
                      </button>
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        disabled={qIdx === questions.length - 1}
                        aria-label={tr(`Move question ${qIdx + 1} down`, `نزّل السؤال ${qIdx + 1} لتحت`)}
                        title={tr('Move down', 'لتحت')}
                        onClick={() => handleMoveQuestion(qIdx, 1)}
                      >
                        ↓
                      </button>
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        aria-label={tr(`Duplicate question ${qIdx + 1}`, `انسخ السؤال ${qIdx + 1}`)}
                        title={tr('Duplicate question', 'نسخ السؤال')}
                        onClick={() => handleDuplicateQuestion(qIdx)}
                      >
                        {tr('📋 Copy', '📋 نسخ')}
                      </button>
                      {questions.length > 1 ? (
                        <button
                          type="button"
                          className="btn btn-outline btn-sm"
                          aria-label={tr(`Remove question ${qIdx + 1}`, `احذف السؤال ${qIdx + 1}`)}
                          onClick={() => handleRemoveQuestion(qIdx)}
                        >
                          {tr('🗑 Remove', '🗑 حذف')}
                        </button>
                      ) : null}
                    </div>
                  </div>

                  <label className="stack-sm">
                    <span className="xs bold muted">
                      {qType === 'SLIDE' ? tr('Slide Heading', 'عنوان الشريحة') : tr('Prompt', 'نص السؤال')}
                    </span>
                    <input
                      type="text"
                      dir={resolveTextDirection(qType === 'SLIDE' ? q.slideTitle || q.prompt : q.prompt)}
                      className={`field ${hasArabicChars(q.prompt) ? 'arabic-text' : ''}`}
                      value={qType === 'SLIDE' ? q.slideTitle || q.prompt : q.prompt}
                      onChange={(e) =>
                        qType === 'SLIDE'
                          ? updateQuestionAt(qIdx, { prompt: e.target.value, slideTitle: e.target.value })
                          : updateQuestionAt(qIdx, { prompt: e.target.value })
                      }
                    />
                  </label>

                  {qType === 'SLIDE' ? (
                    <div className="stack-sm">
                      <label className="stack-sm">
                        <span className="xs bold muted">{tr('Slide Body Text', 'شرح الشريحة')}</span>
                        <textarea
                          rows={2}
                          dir={resolveTextDirection(q.slideBody || '')}
                          className={`field ${hasArabicChars(q.slideBody) ? 'arabic-text' : ''}`}
                          value={q.slideBody || ''}
                          onChange={(e) => updateQuestionAt(qIdx, { slideBody: e.target.value })}
                          placeholder={tr('Teaching explanation or party round intro...', 'شرح سريع أو مقدّمة للجولة...')}
                        />
                      </label>
                      <label className="stack-sm">
                        <span className="xs bold muted">{tr('Key Bullet Points (one per line)', 'نقاط مهمّة (كل نقطة بسطر)')}</span>
                        <textarea
                          rows={2}
                          dir={resolveTextDirection((q.slideBullets || []).join(' '))}
                          className={`field ${hasArabicChars((q.slideBullets || []).join(' ')) ? 'arabic-text' : ''}`}
                          value={(q.slideBullets || []).join('\n')}
                          onChange={(e) =>
                            updateQuestionAt(qIdx, {
                              slideBullets: e.target.value.split('\n'),
                            })
                          }
                          placeholder={tr('First key point\nSecond key point', 'النقطة الأولى\nالنقطة التانية')}
                        />
                      </label>
                    </div>
                  ) : null}

                  {/* Optional / Primary Image Studio Controls */}
                  <div className="card-soft-primary stack-xs" style={{ padding: 10 }}>
                    <div className="row-between row-wrap">
                      <span className="xs bold muted">
                        🖼️{' '}
                        {qType === 'IMAGE_CHOICE'
                          ? tr('Visual Scene Image (Required / Defaulted)', 'صورة المشهد (أساسية)')
                          : tr('Visual Image (Optional)', 'صورة توضيحية (اختياري)')}
                      </span>
                      <div className="row-wrap" style={{ gap: 6 }}>
                        <label
                          className="btn btn-outline btn-sm"
                          style={{ cursor: 'pointer', margin: 0 }}
                        >
                          {tr('📤 Upload Image', '📤 رفع صورة')}
                          <input
                            type="file"
                            accept="image/*"
                            style={{ display: 'none' }}
                            onChange={(e) => void handleImageFileSelect(qIdx, e)}
                          />
                        </label>
                        {cleanImg ? (
                          <button
                            type="button"
                            className="btn btn-outline btn-sm"
                            onClick={() => updateQuestionAt(qIdx, { imageUrl: '', imageCaption: '' })}
                          >
                            {tr('✕ Clear Img', '✕ شيل الصورة')}
                          </button>
                        ) : null}
                      </div>
                    </div>
                    <div className="row-wrap" style={{ gap: 6 }}>
                      {STUDIO_MEDIA_PRESETS.map((preset) => (
                        <button
                          key={preset.id}
                          type="button"
                          className={`chip ${cleanImg === preset.url ? 'selected' : ''}`}
                          style={{ fontSize: '0.75rem', padding: '4px 10px', minHeight: 30 }}
                          onClick={() =>
                            updateQuestionAt(qIdx, {
                              imageUrl: preset.url,
                              imageCaption: language === 'AR' ? preset.arHint : preset.sceneHint,
                            })
                          }
                        >
                          🖼️ {preset.label}
                        </button>
                      ))}
                    </div>
                    <div className="grid-2">
                      <input
                        type="text"
                        dir="ltr"
                        className="field"
                        value={q.imageUrl || ''}
                        onChange={(e) => updateQuestionAt(qIdx, { imageUrl: e.target.value })}
                        placeholder={tr('Image URL (/assets/... or https://...)', 'رابط الصورة (/assets/... أو https://...)')}
                        aria-label={tr(`Question ${qIdx + 1} image URL`, `رابط صورة السؤال ${qIdx + 1}`)}
                      />
                      <input
                        type="text"
                        dir="auto"
                        className="field"
                        value={q.imageCaption || ''}
                        onChange={(e) => updateQuestionAt(qIdx, { imageCaption: e.target.value })}
                        placeholder={tr('Optional image caption...', 'وصف مختصر للصورة (اختياري)...')}
                        aria-label={tr(`Question ${qIdx + 1} image caption`, `وصف صورة السؤال ${qIdx + 1}`)}
                      />
                    </div>
                    {cleanImg ? (
                      <div className="arcade-media-banner">
                        <img
                          src={cleanImg}
                          alt={q.imageCaption || tr('Question visual preview', 'معاينة صورة السؤال')}
                          className="arcade-media-thumb"
                        />
                        <span className="xs muted">
                          {q.imageCaption || tr('Attached slide/question visual preview', 'معاينة الصورة المرفقة')}
                        </span>
                      </div>
                    ) : null}
                  </div>

                  {qType === 'TRUE_FALSE' ? (
                    <div className="row row-wrap">
                      <span className="xs bold muted">{tr('Correct Answer:', 'الجواب الصح:')}</span>
                      {[0, 1].map((optIdx) => (
                        <button
                          key={optIdx}
                          type="button"
                          className={`chip ${q.correctIndex === optIdx ? 'selected' : ''}`}
                          onClick={() => updateQuestionAt(qIdx, { correctIndex: optIdx })}
                        >
                          {optIdx === 0 ? '✓ ' : '✕ '}
                          {q.options[optIdx] || (optIdx === 0 ? tr('True', 'صح') : tr('False', 'غلط'))}
                        </button>
                      ))}
                    </div>
                  ) : null}

                  {qType === 'TYPE_ANSWER' ? (
                    <label className="stack-sm">
                      <span className="xs bold muted">
                        {tr('Accepted Answers (comma-separated, first is primary)', 'الإجابات المقبولة (مفصولة بفاصلة، الأولى أساسية)')}
                      </span>
                      <input
                        type="text"
                        dir="auto"
                        className="field"
                        value={(q.acceptedAnswers || [q.options[0] || '']).join(',')}
                        onChange={(e) => {
                          const list = e.target.value.split(',');
                          const primary = list[0]?.trim() || 'answer';
                          updateQuestionAt(qIdx, {
                            acceptedAnswers: list,
                            options: [primary, '—'],
                            correctIndex: 0,
                          });
                        }}
                      />
                    </label>
                  ) : null}

                  {qType === 'ORDER_WORDS' ? (
                    <div className="stack-sm">
                      <label className="stack-sm">
                        <span className="xs bold muted">
                          {tr('Correct Sentence / Word Sequence (space-separated)', 'الجملة الصحيحة (كلمات مفصولة بمسافة)')}
                        </span>
                        <input
                          type="text"
                          dir={resolveTextDirection((q.tokens || []).join(' '))}
                          className="field"
                          value={(q.tokens || []).join(' ')}
                          onChange={(e) => {
                            const rawTokens = e.target.value.split(' ');
                            const cleanTokens = rawTokens.filter(Boolean);
                            updateQuestionAt(qIdx, {
                              tokens: rawTokens,
                              options: [
                                cleanTokens.join(' ') || 'word1 word2',
                                [...cleanTokens].reverse().join(' ') || 'word2 word1',
                              ],
                              correctIndex: 0,
                            });
                          }}
                        />
                      </label>
                      <div className="row row-wrap" style={{ gap: 6 }}>
                        {(q.tokens || []).filter(Boolean).map((t, ti) => (
                          <span key={ti} className="badge-pill badge-mint">
                            {ti + 1}. {t}
                          </span>
                        ))}
                      </div>
                    </div>
                  ) : null}

                  {qType === 'CLOZE' ? (
                    <div className="grid-2">
                      <label className="stack-sm">
                        <span className="xs bold muted">{tr('Text Before Blank', 'النص قبل الفراغ')}</span>
                        <input
                          type="text"
                          dir={resolveTextDirection(q.beforeBlank)}
                          className="field"
                          value={q.beforeBlank || ''}
                          onChange={(e) => updateQuestionAt(qIdx, { beforeBlank: e.target.value })}
                        />
                      </label>
                      <label className="stack-sm">
                        <span className="xs bold muted">{tr('Text After Blank', 'النص بعد الفراغ')}</span>
                        <input
                          type="text"
                          dir={resolveTextDirection(q.afterBlank)}
                          className="field"
                          value={q.afterBlank || ''}
                          onChange={(e) => updateQuestionAt(qIdx, { afterBlank: e.target.value })}
                        />
                      </label>
                    </div>
                  ) : null}

                  {qType === 'MULTIPLE_CHOICE' || qType === 'CLOZE' || qType === 'IMAGE_CHOICE' ? (
                    <div className="grid-2">
                      {q.options.slice(0, 4).map((opt, oi) => (
                        <div key={oi} className="stack-xs" style={{ gap: 4 }}>
                          <div className="row" style={{ gap: 6 }}>
                            <button
                              type="button"
                              className={`btn btn-sm ${q.correctIndex === oi ? 'btn-mint' : 'btn-outline'}`}
                              title={tr('Mark as correct answer', 'عيّنه كجواب صح')}
                              onClick={() => updateQuestionAt(qIdx, { correctIndex: oi })}
                            >
                              {q.correctIndex === oi ? '✓' : oi + 1}
                            </button>
                            <input
                              type="text"
                              dir={resolveTextDirection(opt)}
                              className={`field flex-1 ${hasArabicChars(opt) ? 'arabic-text' : ''}`}
                              value={opt}
                              onChange={(e) => {
                                const nextOpts = [...q.options];
                                nextOpts[oi] = e.target.value;
                                updateQuestionAt(qIdx, { options: nextOpts });
                              }}
                            />
                          </div>
                          {qType === 'IMAGE_CHOICE' ? (
                            <input
                              type="text"
                              dir="ltr"
                              className="field"
                              style={{ fontSize: '0.76rem', minHeight: 30, padding: '4px 8px' }}
                              value={q.optionImages?.[oi] || ''}
                              onChange={(e) => {
                                const nextImgs = [...(q.optionImages || ['', '', '', ''])];
                                while (nextImgs.length < 4) nextImgs.push('');
                                nextImgs[oi] = e.target.value;
                                updateQuestionAt(qIdx, { optionImages: nextImgs });
                              }}
                              placeholder={tr(`Optional option ${oi + 1} thumbnail URL`, `رابط صورة الخيار ${oi + 1} (اختياري)`)}
                            />
                          ) : null}
                        </div>
                      ))}
                    </div>
                  ) : null}

                  <label className="stack-sm">
                    <span className="xs muted">{tr('Explanation / Tip (shown on reveal)', 'تلميح / شرح (بيطلع عند كشف الجواب)')}</span>
                    <input
                      type="text"
                      dir="auto"
                      className="field"
                      value={q.tip || ''}
                      onChange={(e) => updateQuestionAt(qIdx, { tip: e.target.value })}
                      placeholder={tr('Optional explanation...', 'شرح إضافي (اختياري)...')}
                    />
                  </label>
                </div>
              );
            })}
          </div>

          <div className="card-soft-mint stack-sm">
            <span className="xs bold muted">{tr('➕ Add another question or slide of type:', '➕ ضيف سؤال جديد أو شريحة من نوع:')}</span>
            <div className="row row-wrap">
              {ALL_QUIZ_QUESTION_TYPES.map((t) => {
                const tm = getQuizQuestionTypeMeta(t);
                return (
                  <button
                    key={t}
                    type="button"
                    className="btn btn-outline btn-sm"
                    data-testid={`builder-add-${t}`}
                    onClick={() => handleAddQuestion(t)}
                  >
                    {tm.icon} + {isArabic ? QTYPE_AR[t].short : tm.short}
                  </button>
                );
              })}
            </div>
          </div>

          {saveError ? (
            <div className="card card-soft-secondary" role="alert" style={{ padding: 12 }}>
              <span className="small" style={{ fontWeight: 700 }}>
                {saveError}
              </span>
            </div>
          ) : null}

          <div className="row-between row-wrap">
            <button type="button" className="btn btn-outline" onClick={onClose}>
              {tr('Cancel', 'إلغاء')}
            </button>
            <div className="row row-wrap">
              {onPlayNow ? (
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => {
                    onPlayNow(buildPayload());
                    onClose();
                  }}
                >
                  {tr('▶ Play Solo Now', '▶ العب لحالك هلق')}
                </button>
              ) : null}
              <button
                type="submit"
                className="btn btn-primary"
                disabled={saving}
                data-testid="builder-save-btn"
              >
                {saving
                  ? tr('Saving...', 'عم ينحفظ...')
                  : isEditingExisting
                  ? tr('💾 Save Changes', '💾 حفظ التعديلات')
                  : tr('💾 Save Custom Quiz', '💾 حفظ المسابقة')}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};

