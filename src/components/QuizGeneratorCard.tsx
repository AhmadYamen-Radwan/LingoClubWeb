import React, { useEffect, useState } from 'react';
import { CefrLevel, QuizPack } from '../types';
import { CEFR_LEVELS } from '../utils/constants';
import {
  AiGenerationError,
  aiService,
  buildOfflineQuizDraft,
  checkAiHealth,
  QUIZ_SUBJECT_DOMAINS,
  QuizDifficultySetting,
  QuizFormatMode,
  QuizOutputLanguage,
  QuizSubjectDomain,
} from '../services/aiService';
import { useApp } from '../context/AppContext';
import { hasArabicChars, resolveTextDirection } from '../utils/gameLogic';
import { summarizeQuizComposition } from '../utils/quizLogic';

const DOMAIN_LABELS_AR: Record<QuizSubjectDomain, string> = {
  GENERAL_KNOWLEDGE: 'معلومات عامة',
  SCIENCE_TECH: 'العلوم والتقنية',
  HISTORY_GEO: 'التاريخ والجغرافيا',
  CODING_MATH: 'البرمجة والرياضيات',
  LOGIC_RIDDLES: 'الألغاز والمنطق',
  POP_CULTURE: 'الثقافة العامة',
  LANGUAGE_EN: 'الإنجليزية CEFR',
  LANGUAGE_AR: 'استوديو العربية',
  CUSTOM_NOTES: 'ملاحظات دراسية',
};

const PRESET_TOPICS: Array<{ label: string; labelAr: string; domain: QuizSubjectDomain; lang?: QuizOutputLanguage }> = [
  { label: 'Deep Space & Black Holes', labelAr: 'الفضاء السحيق والثقوب السوداء', domain: 'SCIENCE_TECH' },
  { label: 'World Capitals & Ancient Wonders', labelAr: 'عواصم العالم وعجائب التاريخ', domain: 'HISTORY_GEO' },
  { label: 'TypeScript & Web Algorithms', labelAr: 'تايب سكريبت وخوارزميات الويب', domain: 'CODING_MATH' },
  { label: 'Coffee shop phrasal verbs & idioms', labelAr: 'تعابير ومصطلحات المقهى بالإنجليزية', domain: 'LANGUAGE_EN' },
  { label: 'ألغاز ذكاء وعلوم الفضاء الممتعة', labelAr: 'ألغاز ذكاء وعلوم الفضاء الممتعة', domain: 'LANGUAGE_AR', lang: 'AR' },
];

export const QuizGeneratorCard: React.FC<{
  onGenerated?: (quiz: QuizPack) => void;
  onStartNow?: (quiz: QuizPack) => void;
  onEditDraft?: (quiz: QuizPack) => void;
  onCreateFlashcards?: (quiz: QuizPack) => void;
}> = ({ onGenerated, onStartNow, onEditDraft, onCreateFlashcards }) => {
  const { profile, isArabic, saveCustomQuiz, toast, sfx } = useApp();
  const tr = (en: string, ar: string) => (isArabic ? ar : en);
  const [prompt, setPrompt] = useState('');
  const [subjectDomain, setSubjectDomain] = useState<QuizSubjectDomain>('GENERAL_KNOWLEDGE');
  const [difficultyLevel, setDifficultyLevel] = useState<QuizDifficultySetting>('MEDIUM');
  const [cefr, setCefr] = useState<string>(profile.learningLevel || CefrLevel.B1);
  const [language, setLanguage] = useState<QuizOutputLanguage>('AUTO');
  const [count, setCount] = useState<number>(10);
  const [questionMode, setQuestionMode] = useState<QuizFormatMode>('SLIDES_AND_QUIZ');
  const [isStoryline, setIsStoryline] = useState(false);
  const [showNotes, setShowNotes] = useState(false);
  const [sourceText, setSourceText] = useState('');
  const [loading, setLoading] = useState(false);
  const [aiError, setAiError] = useState<{ message: string; code: string } | null>(null);
  const [aiConfigured, setAiConfigured] = useState<boolean | null>(null);
  const [aiModel, setAiModel] = useState<string | null>(null);
  const [staticHost, setStaticHost] = useState(false);
  const [draft, setDraft] = useState<QuizPack | null>(null);

  const refreshHealth = async () => {
    const status = await checkAiHealth();
    setAiConfigured(status.aiConfigured);
    setAiModel(status.model || null);
    setStaticHost(Boolean(status.staticHost));
  };

  useEffect(() => {
    let active = true;
    void checkAiHealth().then((status) => {
      if (active) {
        setAiConfigured(status.aiConfigured);
        setAiModel(status.model || null);
        setStaticHost(Boolean(status.staticHost));
      }
    });
    const onFocus = () => {
      void checkAiHealth().then((status) => {
        if (active) {
          setAiConfigured(status.aiConfigured);
          setAiModel(status.model || null);
          setStaticHost(Boolean(status.staticHost));
        }
      });
    };
    window.addEventListener('focus', onFocus);
    return () => {
      active = false;
      window.removeEventListener('focus', onFocus);
    };
  }, []);

  const mappedCefrForDomain =
    subjectDomain === 'LANGUAGE_EN'
      ? cefr
      : difficultyLevel === 'EASY'
      ? CefrLevel.A2
      : difficultyLevel === 'HARD' || difficultyLevel === 'EXPERT'
      ? CefrLevel.B2
      : CefrLevel.B1;

  const handleBuildOfflineOrNotes = () => {
    if (!prompt.trim() && !sourceText.trim()) {
      toast(tr('Enter a topic or paste study notes first!', 'أدخل موضوعاً أو الصق ملاحظات دراسية أولاً!'), 'error');
      return;
    }
    sfx.playClick();
    setAiError(null);
    const localPack = buildOfflineQuizDraft({
      prompt,
      subjectDomain,
      difficultyLevel,
      cefrLevel: mappedCefrForDomain,
      language,
      questionCount: count,
      questionMode,
      sourceText,
      isStoryline,
    });
    setDraft(localPack);
    onGenerated?.(localPack);
    sfx.playSuccess();
    toast(
      sourceText.trim()
        ? tr(
            `Built ${localPack.questions.length} items from your notes!`,
            `تم إنشاء ${localPack.questions.length} عنصراً من ملاحظاتك!`
          )
        : tr(
            `Built ${localPack.questions.length}-item offline deck!`,
            `تم إنشاء مجموعة محلية من ${localPack.questions.length} عنصراً!`
          ),
      'info'
    );
  };

  const handleGenerate = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!prompt.trim() && !sourceText.trim()) {
      toast(tr('Describe a topic or paste study notes first!', 'صف موضوعاً أو الصق ملاحظات دراسية أولاً!'), 'error');
      return;
    }
    setLoading(true);
    setAiError(null);
    sfx.playClick();
    try {
      const quiz = await aiService.generateQuiz({
        prompt,
        subjectDomain,
        difficultyLevel,
        cefrLevel: mappedCefrForDomain,
        language,
        questionCount: count,
        questionMode,
        sourceText,
        isStoryline,
      });
      setAiConfigured(true);
      setDraft(quiz);
      onGenerated?.(quiz);
      sfx.playSuccess();
      toast(
        tr(
          `Generated "${quiz.title}" (${quiz.questions.length} items)!`,
          `تم إنشاء "${quiz.title}" (${quiz.questions.length} عنصراً)!`
        ),
        'info'
      );
    } catch (err) {
      void refreshHealth();
      const message =
        err instanceof Error ? err.message : tr('Could not generate AI quiz.', 'تعذّر إنشاء الاختبار بالذكاء الاصطناعي.');
      const code = err instanceof AiGenerationError ? err.code : 'AI_REQUEST_FAILED';
      setAiError({ message, code });
      toast(message, 'error');
    } finally {
      setLoading(false);
    }
  };

  const summary = draft ? summarizeQuizComposition(draft.questions) : null;

  return (
    <section
      dir={isArabic ? 'rtl' : 'ltr'}
      className={`card stack-md ${isArabic ? 'arabic-text' : ''}`}
      aria-label={tr('Universal AI & Study-Notes Quiz Studio', 'استوديو الاختبارات بالذكاء الاصطناعي والملاحظات')}
      data-testid="quiz-generator-studio"
    >
      <div className="row-between row-wrap">
        <div className="stack-xs">
          <h2 className="card-title" style={{ margin: 0 }}>
            {tr('Universal AI & Notes Quiz Studio', 'استوديو الاختبارات بالذكاء الاصطناعي والملاحظات')}
          </h2>
          <span className="small muted">
            {tr(
              'Generate trivia, STEM, coding, languages, riddles, or turn pasted study notes into 5–50 slides & live questions.',
              'أنشئ أسئلة ثقافية وعلمية وبرمجية ولغوية وألغازاً، أو حوّل ملاحظاتك إلى ٥–٥٠ شريحة وسؤالاً مباشراً.'
            )}
          </span>
        </div>
        {aiConfigured !== null ? (
          <span className={`badge-pill ${aiConfigured ? 'card-soft-mint' : 'card-soft-amber'}`} data-testid="gemini-health-badge">
            {aiConfigured
              ? tr(
                  `✨ Gemini Connected (${aiModel || 'gemini-4-hydrogen'})`,
                  `✨ Gemini متصل (${aiModel || 'gemini-4-hydrogen'})`
                )
              : staticHost
              ? tr(
                  '⚡ Offline / Notes Ready · Static Host (No /api)',
                  '⚡ جاهز محلياً / بالملاحظات · استضافة ثابتة (بلا خادم /api)'
                )
              : tr(
                  '⚡ Offline / Notes Ready · Gemini Key Needed',
                  '⚡ جاهز محلياً / بالملاحظات · يلزم مفتاح Gemini'
                )}
          </span>
        ) : null}
      </div>

      {/* Subject Domain Chips */}
      <div className="stack-xs">
        <span className="field-label">{tr('Subject Domain', 'مجال الموضوع')}</span>
        <div className="row-wrap" role="group" aria-label={tr('Quiz Subject Domain', 'مجال موضوع الاختبار')}>
          {QUIZ_SUBJECT_DOMAINS.map((dom) => (
            <button
              key={dom.id}
              type="button"
              className={`chip ${subjectDomain === dom.id ? 'chip-active' : ''}`}
              onClick={() => {
                sfx.playClick();
                setSubjectDomain(dom.id);
                if (dom.id === 'CUSTOM_NOTES') setShowNotes(true);
                if (dom.id === 'LANGUAGE_AR' && language === 'AUTO') setLanguage('AR');
              }}
            >
              {dom.icon} {isArabic ? DOMAIN_LABELS_AR[dom.id] : dom.label}
            </button>
          ))}
        </div>
      </div>

      {/* Topic Quick-Pick Ideas */}
      <div className="row-wrap">
        {PRESET_TOPICS.map((item) => {
          const displayLabel = isArabic ? item.labelAr : item.label;
          return (
            <button
              key={item.label}
              type="button"
              dir={resolveTextDirection(displayLabel)}
              className={`chip ${hasArabicChars(displayLabel) ? 'arabic-text' : ''}`}
              onClick={() => {
                sfx.playClick();
                setPrompt(displayLabel);
                setSubjectDomain(item.domain);
                if (item.lang) setLanguage(item.lang);
              }}
            >
              {displayLabel}
            </button>
          );
        })}
      </div>

      <form onSubmit={handleGenerate} className="stack-sm">
        <div className="stack-xs">
          <div className="row-between row-wrap">
            <label htmlFor="quiz-gen-prompt" className="field-label">
              {tr('Any Topic, Concept, or Quiz Title', 'أي موضوع أو مفهوم أو عنوان اختبار')}
            </label>
            <button
              type="button"
              className={`chip ${showNotes ? 'chip-active' : ''}`}
              onClick={() => {
                sfx.playClick();
                setShowNotes((v) => !v);
              }}
            >
              {showNotes
                ? tr('Hide Study Notes', 'إخفاء الملاحظات الدراسية')
                : tr('📝 Paste Study Notes / Article', '📝 لصق ملاحظات دراسية / مقال')}
            </button>
          </div>
          <input
            id="quiz-gen-prompt"
            type="text"
            dir="auto"
            className="field"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder={tr(
              'e.g., Solar System moons, SQL Joins, World Cup history, Idioms, ألغاز علمية...',
              'مثال: أقمار المجموعة الشمسية، قواعد البيانات، تاريخ كأس العالم، ألغاز علمية...'
            )}
          />
        </div>

        {showNotes ? (
          <div className="stack-xs">
            <label htmlFor="quiz-gen-notes" className="field-label">
              {tr(
                'Study Notes / Key Terms / Reading Passage (optional — converted into slides & questions)',
                'ملاحظات دراسية / مصطلحات / نص قراءة (اختياري — يُحوَّل إلى شرائح وأسئلة)'
              )}
            </label>
            <textarea
              id="quiz-gen-notes"
              dir="auto"
              className="field"
              rows={4}
              value={sourceText}
              onChange={(e) => setSourceText(e.target.value)}
              placeholder={tr(
                'Paste bullet points, definitions (Term: Meaning), or short paragraphs here...',
                'الصق نقاطاً أو تعريفات (المصطلح: المعنى) أو فقرات قصيرة هنا...'
              )}
            />
          </div>
        ) : null}

        <div className="stack-xs">
          <span className="field-label">{tr('Question Format', 'صيغة الأسئلة')}</span>
          <div className="row-wrap" role="group" aria-label={tr('Quiz Format Mode', 'وضع صيغة الاختبار')}>
            <button
              type="button"
              className={`chip ${questionMode === 'SLIDES_AND_QUIZ' ? 'chip-active' : ''}`}
              onClick={() => setQuestionMode('SLIDES_AND_QUIZ')}
            >
              {tr('🖼️ Slides + Mixed', '🖼️ شرائح + متنوع')}
            </button>
            <button
              type="button"
              className={`chip ${questionMode === 'MIXED' ? 'chip-active' : ''}`}
              onClick={() => setQuestionMode('MIXED')}
            >
              {tr('🎭 Mixed Types', '🎭 أنواع متنوعة')}
            </button>
            <button
              type="button"
              className={`chip ${questionMode === 'MCQ' ? 'chip-active' : ''}`}
              onClick={() => setQuestionMode('MCQ')}
            >
              {tr('🟦 4-Option MCQ', '🟦 اختيار من ٤')}
            </button>
            <button
              type="button"
              className={`chip ${questionMode === 'TRUE_FALSE' ? 'chip-active' : ''}`}
              onClick={() => setQuestionMode('TRUE_FALSE')}
            >
              {tr('⚖️ True / False', '⚖️ صحيح / خطأ')}
            </button>
            <button
              type="button"
              className={`chip ${questionMode === 'TYPE_ANSWER' ? 'chip-active' : ''}`}
              onClick={() => setQuestionMode('TYPE_ANSWER')}
            >
              {tr('⌨️ Type Answer', '⌨️ كتابة الإجابة')}
            </button>
            <button
              type="button"
              data-testid="generator-storyline-toggle"
              className={`chip ${isStoryline ? 'chip-active' : ''}`}
              onClick={() => {
                sfx.playClick();
                setIsStoryline((prev) => {
                  const next = !prev;
                  if (next) setQuestionMode('SLIDES_AND_QUIZ');
                  return next;
                });
              }}
            >
              {isStoryline
                ? tr('✓ 📖 Storyline Sequence', '✓ 📖 تسلسل قصصي')
                : tr('📖 Storyline Mode', '📖 وضع القصة')}
            </button>
          </div>
        </div>

        <div className="grid-3">
          <div className="stack-xs">
            <label htmlFor="quiz-gen-lang" className="field-label">
              {tr('Output Language', 'لغة الأسئلة')}
            </label>
            <select
              id="quiz-gen-lang"
              className="field"
              value={language}
              onChange={(e) => setLanguage(e.target.value as QuizOutputLanguage)}
            >
              <option value="AUTO">{tr('Auto-Detect', 'تحديد تلقائي')}</option>
              <option value="EN">{tr('English', 'الإنجليزية')}</option>
              <option value="AR">{tr('Arabic (العربية)', 'العربية')}</option>
              <option value="BILINGUAL">{tr('Bilingual (EN + AR notes)', 'ثنائي اللغة (إنجليزي + عربي)')}</option>
            </select>
          </div>

          {subjectDomain === 'LANGUAGE_EN' ? (
            <div className="stack-xs">
              <label htmlFor="quiz-gen-cefr" className="field-label">
                {tr('CEFR Level', 'مستوى CEFR')}
              </label>
              <select
                id="quiz-gen-cefr"
                className="field"
                value={cefr}
                onChange={(e) => setCefr(e.target.value)}
              >
                {CEFR_LEVELS.map((lvl) => (
                  <option key={lvl} value={lvl}>
                    {lvl}
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <div className="stack-xs">
              <label htmlFor="quiz-gen-diff" className="field-label">
                {tr('Challenge Depth', 'مستوى التحدي')}
              </label>
              <select
                id="quiz-gen-diff"
                className="field"
                value={difficultyLevel}
                onChange={(e) => setDifficultyLevel(e.target.value as QuizDifficultySetting)}
              >
                <option value="EASY">{tr('Starter / Easy', 'مبتدئ / سهل')}</option>
                <option value="MEDIUM">{tr('Standard / Medium', 'قياسي / متوسط')}</option>
                <option value="HARD">{tr('Challenge / Hard', 'تحدٍّ / صعب')}</option>
                <option value="EXPERT">{tr('Expert / Deep Trivia', 'خبير / متعمق')}</option>
              </select>
            </div>
          )}

          <div className="stack-xs">
            <label htmlFor="quiz-gen-count" className="field-label">
              {tr('Items', 'عدد العناصر')}
            </label>
            <select
              id="quiz-gen-count"
              className="field"
              value={count}
              onChange={(e) => setCount(Number(e.target.value))}
            >
              {[5, 8, 10, 12, 15, 20, 25, 30, 40, 50].map((n) => (
                <option key={n} value={n}>
                  {tr(`${n} items`, `${n} عنصر`)}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="row-wrap">
          <button type="submit" className="btn btn-primary" disabled={loading}>
            {loading
              ? tr('Generating with Gemini AI...', 'جارٍ التوليد عبر Gemini...')
              : tr('✨ Generate with AI', '✨ إنشاء بالذكاء الاصطناعي')}
          </button>
          <button
            type="button"
            className="btn btn-outline"
            disabled={loading}
            data-testid="build-offline-notes-btn"
            onClick={handleBuildOfflineOrNotes}
          >
            {sourceText.trim()
              ? tr('📝 Build Instantly from Notes', '📝 إنشاء فوري من الملاحظات')
              : tr('⚡ Quick Offline Builder', '⚡ منشئ محلي سريع')}
          </button>
        </div>
      </form>

      {aiError ? (
        <div className="card card-soft-secondary stack-xs" role="alert" data-testid="ai-quiz-error-card" style={{ padding: 14 }}>
          <div className="row-between row-wrap">
            <strong>
              {aiError.code === 'AI_NOT_CONFIGURED' || aiError.code === 'AI_KEY_INVALID'
                ? tr('Gemini Connection Setup Needed', 'يلزم إعداد اتصال Gemini')
                : aiError.code === 'AI_BACKEND_UNREACHABLE'
                ? tr('Backend API Unavailable on This Host', 'واجهة الخادم غير متوفرة على هذه الاستضافة')
                : tr('AI Generation Notice', 'تنبيه من مولّد الذكاء الاصطناعي')}
            </strong>
            <div className="row-wrap">
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => void handleGenerate()}
              >
                {tr('↻ Retry AI', '↻ إعادة المحاولة')}
              </button>
              <button
                type="button"
                className="btn btn-mint btn-sm"
                data-testid="ai-error-offline-fallback-btn"
                onClick={handleBuildOfflineOrNotes}
              >
                {tr('⚡ Build Offline from Topic / Notes', '⚡ إنشاء محلي من الموضوع / الملاحظات')}
              </button>
            </div>
          </div>
          <span className="small bidi-auto" dir="auto">{aiError.message}</span>
        </div>
      ) : null}

      {draft && summary ? (
        <div className="card card-soft-primary stack-sm" data-testid="quiz-generator-draft-card" style={{ padding: 14 }}>
          <div className="row-between row-wrap">
            <div className="stack-xs">
              <strong
                dir={resolveTextDirection(draft.title)}
                className={hasArabicChars(draft.title) ? 'arabic-text' : ''}
              >
                {draft.title}
              </strong>
              <div className="xs muted row-wrap" style={{ gap: 6, alignItems: 'center' }}>
                {draft.isStoryline ? (
                  <span className="badge badge-primary" style={{ fontSize: 10 }}>
                    {tr('📖 Storyline', '📖 قصة متسلسلة')}
                  </span>
                ) : null}
                <span>
                  {summary.slides > 0
                    ? tr(`${summary.slides} slides · `, `${summary.slides} شريحة · `)
                    : ''}
                  {tr(
                    `${summary.playableQuestions} questions · ${draft.cefrLevel} · ${draft.source || 'OFFLINE'}`,
                    `${summary.playableQuestions} سؤال · ${draft.cefrLevel} · ${draft.source === 'OFFLINE' || !draft.source ? 'محلي' : draft.source}`
                  )}
                </span>
              </div>
            </div>
            <div className="row-wrap">
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => void saveCustomQuiz(draft)}
              >
                {tr('💾 Save to Library', '💾 حفظ في المكتبة')}
              </button>
              {onEditDraft ? (
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  onClick={() => onEditDraft(draft)}
                >
                  {tr('✏️ Edit in Studio', '✏️ تعديل في الاستوديو')}
                </button>
              ) : null}
              {onCreateFlashcards ? (
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  onClick={() => onCreateFlashcards(draft)}
                >
                  {tr('🃏 Flashcards', '🃏 بطاقات مراجعة')}
                </button>
              ) : null}
              {onStartNow ? (
                <button
                  type="button"
                  className="btn btn-mint btn-sm"
                  onClick={() => onStartNow(draft)}
                >
                  {tr('▶ Play Now', '▶ ابدأ اللعب الآن')}
                </button>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
};
