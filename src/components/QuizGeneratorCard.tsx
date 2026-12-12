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

const PRESET_TOPICS: Array<{ label: string; domain: QuizSubjectDomain; lang?: QuizOutputLanguage }> = [
  { label: 'Deep Space & Black Holes', domain: 'SCIENCE_TECH' },
  { label: 'World Capitals & Ancient Wonders', domain: 'HISTORY_GEO' },
  { label: 'TypeScript & Web Algorithms', domain: 'CODING_MATH' },
  { label: 'Coffee shop phrasal verbs & idioms', domain: 'LANGUAGE_EN' },
  { label: 'ألغاز ذكاء وعلوم الفضاء الممتعة', domain: 'LANGUAGE_AR', lang: 'AR' },
];

export const QuizGeneratorCard: React.FC<{
  onGenerated?: (quiz: QuizPack) => void;
  onStartNow?: (quiz: QuizPack) => void;
  onEditDraft?: (quiz: QuizPack) => void;
  onCreateFlashcards?: (quiz: QuizPack) => void;
}> = ({ onGenerated, onStartNow, onEditDraft, onCreateFlashcards }) => {
  const { profile, saveCustomQuiz, toast, sfx } = useApp();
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
      toast('Enter a topic or paste study notes first!', 'error');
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
        ? `Built ${localPack.questions.length} items from your notes!`
        : `Built ${localPack.questions.length}-item offline deck!`,
      'info'
    );
  };

  const handleGenerate = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!prompt.trim() && !sourceText.trim()) {
      toast('Describe a topic or paste study notes first!', 'error');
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
      toast(`Generated "${quiz.title}" (${quiz.questions.length} items)!`, 'info');
    } catch (err) {
      void refreshHealth();
      const message = err instanceof Error ? err.message : 'Could not generate AI quiz.';
      const code = err instanceof AiGenerationError ? err.code : 'AI_REQUEST_FAILED';
      setAiError({ message, code });
      toast(message, 'error');
    } finally {
      setLoading(false);
    }
  };

  const summary = draft ? summarizeQuizComposition(draft.questions) : null;

  return (
    <section className="card stack-md" aria-label="Universal AI & Study-Notes Quiz Studio" data-testid="quiz-generator-studio">
      <div className="row-between row-wrap">
        <div className="stack-xs">
          <h2 className="card-title" style={{ margin: 0 }}>
            Universal AI &amp; Notes Quiz Studio
          </h2>
          <span className="small muted">
            Generate trivia, STEM, coding, languages, riddles, or turn pasted study notes into 5–50 slides &amp; live questions.
          </span>
        </div>
        {aiConfigured !== null ? (
          <span className={`badge-pill ${aiConfigured ? 'card-soft-mint' : 'card-soft-amber'}`} data-testid="gemini-health-badge">
            {aiConfigured
              ? `✨ Gemini Connected (${aiModel || 'gemini-4-hydrogen'})`
              : staticHost
              ? '⚡ Offline / Notes Ready · Static Host (No /api)'
              : '⚡ Offline / Notes Ready · Gemini Key Needed'}
          </span>
        ) : null}
      </div>

      {/* Subject Domain Chips */}
      <div className="stack-xs">
        <span className="field-label">Subject Domain</span>
        <div className="row-wrap" role="group" aria-label="Quiz Subject Domain">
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
              {dom.icon} {dom.label}
            </button>
          ))}
        </div>
      </div>

      {/* Topic Quick-Pick Ideas */}
      <div className="row-wrap">
        {PRESET_TOPICS.map((item) => (
          <button
            key={item.label}
            type="button"
            dir={resolveTextDirection(item.label)}
            className={`chip ${hasArabicChars(item.label) ? 'arabic-text' : ''}`}
            onClick={() => {
              sfx.playClick();
              setPrompt(item.label);
              setSubjectDomain(item.domain);
              if (item.lang) setLanguage(item.lang);
            }}
          >
            {item.label}
          </button>
        ))}
      </div>

      <form onSubmit={handleGenerate} className="stack-sm">
        <div className="stack-xs">
          <div className="row-between row-wrap">
            <label htmlFor="quiz-gen-prompt" className="field-label">
              Any Topic, Concept, or Quiz Title
            </label>
            <button
              type="button"
              className={`chip ${showNotes ? 'chip-active' : ''}`}
              onClick={() => {
                sfx.playClick();
                setShowNotes((v) => !v);
              }}
            >
              {showNotes ? 'Hide Study Notes' : '📝 Paste Study Notes / Article'}
            </button>
          </div>
          <input
            id="quiz-gen-prompt"
            type="text"
            dir="auto"
            className="field"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="e.g., Solar System moons, SQL Joins, World Cup history, Idioms, ألغاز علمية..."
          />
        </div>

        {showNotes ? (
          <div className="stack-xs">
            <label htmlFor="quiz-gen-notes" className="field-label">
              Study Notes / Key Terms / Reading Passage (optional — converted into slides &amp; questions)
            </label>
            <textarea
              id="quiz-gen-notes"
              dir="auto"
              className="field"
              rows={4}
              value={sourceText}
              onChange={(e) => setSourceText(e.target.value)}
              placeholder="Paste bullet points, definitions (Term: Meaning), or short paragraphs here..."
            />
          </div>
        ) : null}

        <div className="stack-xs">
          <span className="field-label">Question Format</span>
          <div className="row-wrap" role="group" aria-label="Quiz Format Mode">
            <button
              type="button"
              className={`chip ${questionMode === 'SLIDES_AND_QUIZ' ? 'chip-active' : ''}`}
              onClick={() => setQuestionMode('SLIDES_AND_QUIZ')}
            >
              🖼️ Slides + Mixed
            </button>
            <button
              type="button"
              className={`chip ${questionMode === 'MIXED' ? 'chip-active' : ''}`}
              onClick={() => setQuestionMode('MIXED')}
            >
              🎭 Mixed Types
            </button>
            <button
              type="button"
              className={`chip ${questionMode === 'MCQ' ? 'chip-active' : ''}`}
              onClick={() => setQuestionMode('MCQ')}
            >
              🟦 4-Option MCQ
            </button>
            <button
              type="button"
              className={`chip ${questionMode === 'TRUE_FALSE' ? 'chip-active' : ''}`}
              onClick={() => setQuestionMode('TRUE_FALSE')}
            >
              ⚖️ True / False
            </button>
            <button
              type="button"
              className={`chip ${questionMode === 'TYPE_ANSWER' ? 'chip-active' : ''}`}
              onClick={() => setQuestionMode('TYPE_ANSWER')}
            >
              ⌨️ Type Answer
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
              {isStoryline ? '✓ 📖 Storyline Sequence' : '📖 Storyline Mode'}
            </button>
          </div>
        </div>

        <div className="grid-3">
          <div className="stack-xs">
            <label htmlFor="quiz-gen-lang" className="field-label">
              Output Language
            </label>
            <select
              id="quiz-gen-lang"
              className="field"
              value={language}
              onChange={(e) => setLanguage(e.target.value as QuizOutputLanguage)}
            >
              <option value="AUTO">Auto-Detect</option>
              <option value="EN">English</option>
              <option value="AR">Arabic (العربية)</option>
              <option value="BILINGUAL">Bilingual (EN + AR notes)</option>
            </select>
          </div>

          {subjectDomain === 'LANGUAGE_EN' ? (
            <div className="stack-xs">
              <label htmlFor="quiz-gen-cefr" className="field-label">
                CEFR Level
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
                Challenge Depth
              </label>
              <select
                id="quiz-gen-diff"
                className="field"
                value={difficultyLevel}
                onChange={(e) => setDifficultyLevel(e.target.value as QuizDifficultySetting)}
              >
                <option value="EASY">Starter / Easy</option>
                <option value="MEDIUM">Standard / Medium</option>
                <option value="HARD">Challenge / Hard</option>
                <option value="EXPERT">Expert / Deep Trivia</option>
              </select>
            </div>
          )}

          <div className="stack-xs">
            <label htmlFor="quiz-gen-count" className="field-label">
              Items
            </label>
            <select
              id="quiz-gen-count"
              className="field"
              value={count}
              onChange={(e) => setCount(Number(e.target.value))}
            >
              {[5, 8, 10, 12, 15, 20, 25, 30, 40, 50].map((n) => (
                <option key={n} value={n}>
                  {n} items
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="row-wrap">
          <button type="submit" className="btn btn-primary" disabled={loading}>
            {loading ? 'Generating with Gemini AI...' : '✨ Generate with AI'}
          </button>
          <button
            type="button"
            className="btn btn-outline"
            disabled={loading}
            data-testid="build-offline-notes-btn"
            onClick={handleBuildOfflineOrNotes}
          >
            {sourceText.trim() ? '📝 Build Instantly from Notes' : '⚡ Quick Offline Builder'}
          </button>
        </div>
      </form>

      {aiError ? (
        <div className="card card-soft-secondary stack-xs" role="alert" data-testid="ai-quiz-error-card" style={{ padding: 14 }}>
          <div className="row-between row-wrap">
            <strong>
              {aiError.code === 'AI_NOT_CONFIGURED' || aiError.code === 'AI_KEY_INVALID'
                ? 'Gemini Connection Setup Needed'
                : aiError.code === 'AI_BACKEND_UNREACHABLE'
                ? 'Backend API Unavailable on This Host'
                : 'AI Generation Notice'}
            </strong>
            <div className="row-wrap">
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => void handleGenerate()}
              >
                ↻ Retry AI
              </button>
              <button
                type="button"
                className="btn btn-mint btn-sm"
                data-testid="ai-error-offline-fallback-btn"
                onClick={handleBuildOfflineOrNotes}
              >
                ⚡ Build Offline from Topic / Notes
              </button>
            </div>
          </div>
          <span className="small">{aiError.message}</span>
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
                    📖 Storyline
                  </span>
                ) : null}
                <span>
                  {summary.slides > 0 ? `${summary.slides} slides · ` : ''}
                  {summary.playableQuestions} questions · {draft.cefrLevel} · {draft.source || 'OFFLINE'}
                </span>
              </div>
            </div>
            <div className="row-wrap">
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => void saveCustomQuiz(draft)}
              >
                💾 Save to Library
              </button>
              {onEditDraft ? (
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  onClick={() => onEditDraft(draft)}
                >
                  ✏️ Edit in Studio
                </button>
              ) : null}
              {onCreateFlashcards ? (
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  onClick={() => onCreateFlashcards(draft)}
                >
                  🃏 Flashcards
                </button>
              ) : null}
              {onStartNow ? (
                <button
                  type="button"
                  className="btn btn-mint btn-sm"
                  onClick={() => onStartNow(draft)}
                >
                  ▶ Play Now
                </button>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
};
