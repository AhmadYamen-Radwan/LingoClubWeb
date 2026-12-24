import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityType, CefrLevel, RoleplayScenario, SpeechEvaluationResult } from '../types';
import { useApp } from '../context/AppContext';
import { ROLEPLAY_SCENARIOS } from '../data/curatedContent';
import { lookupGlossaryWord } from '../data/dictionary';
import { aiService } from '../services/aiService';
import { SpeechInputController, ttsSpeaker } from '../services/speechMedia';
import { CEFR_LEVELS } from '../utils/constants';
import { computeRoleplayXp } from '../utils/activityRewards';
import { resolveTextDirection } from '../utils/gameLogic';
import { clampFirestoreCefrLevel } from '../utils/weeklyIpa';
import { CefrBadge } from '../components/CefrBadge';
import { TranslatableText } from '../components/TranslatableText';
import { SpeakingCoachHud } from '../components/speaking/SpeakingCoachHud';
import { RoleplayCoachPanel } from '../components/roleplay/RoleplayCoachPanel';
import {
  SpeakingCoachState,
  claimSpeakingMission,
  getRoleplayStars,
  loadSpeakingCoachState,
  recordRoleplayAttempt,
  saveSpeakingCoachState,
} from '../utils/speakingCoaching';

const ROLEPLAY_LEVEL_FILTERS: readonly string[] = ['ALL', ...CEFR_LEVELS, 'C1', 'C2'];
const ROLEPLAY_GEN_LEVELS: readonly string[] = [...CEFR_LEVELS, 'C1', 'C2'];

function buildArabicVocabHints(text: string): { word: string; arabic: string }[] {
  const tokens = text.split(/\s+/);
  const seen = new Set<string>();
  const hints: { word: string; arabic: string }[] = [];
  for (const raw of tokens) {
    const clean = raw.replace(/^[^a-zA-Z]+|[^a-zA-Z]+$/g, '');
    if (clean.length < 4) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    const hit = lookupGlossaryWord(clean);
    if (hit && hit.arabic) {
      seen.add(key);
      hints.push({ word: clean, arabic: hit.arabic });
    }
    if (hints.length >= 4) break;
  }
  return hints;
}

export const RoleplayView: React.FC = () => {
  const {
    profile,
    customRoleplays,
    saveCustomRoleplay,
    deleteCustomRoleplay,
    awardActivity,
    sfx,
    toast,
    triggerConfetti,
    navigate,
    isArabic,
    uiStrings,
  } = useApp();

  const tr = (en: string, ar: string) => (isArabic ? ar : en);

  const allScenarios = useMemo(
    () => [...customRoleplays, ...ROLEPLAY_SCENARIOS],
    [customRoleplays]
  );

  const [levelFilter, setLevelFilter] = useState<string>('ALL');
  const [showArabicHints, setShowArabicHints] = useState<boolean>(isArabic);
  const [selectedId, setSelectedId] = useState(allScenarios[0]?.id || '');
  const [userRole, setUserRole] = useState<'A' | 'B'>('A');
  const [twistIdx, setTwistIdx] = useState(-1);

  const filteredScenarios = useMemo(() => {
    if (levelFilter === 'ALL') return allScenarios;
    return allScenarios.filter((s) => String(s.cefrLevel || '').toUpperCase() === levelFilter);
  }, [allScenarios, levelFilter]);

  // Generator form
  const [genTopic, setGenTopic] = useState('');
  const [genTone, setGenTone] = useState('Friendly');
  const [genLevel, setGenLevel] = useState<string>(profile.learningLevel || CefrLevel.B1);
  const [generating, setGenerating] = useState(false);

  // Voice Coach state
  const speechCtrlRef = useRef<SpeechInputController | null>(null);
  const [targetLine, setTargetLine] = useState('');
  const [targetLineIndex, setTargetLineIndex] = useState(0);
  const [practicedLinesByScenario, setPracticedLinesByScenario] = useState<Record<string, number[]>>({});
  const [spokenText, setSpokenText] = useState('');
  const [listening, setListening] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [evalResult, setEvalResult] = useState<SpeechEvaluationResult | null>(null);
  const [evaluating, setEvaluating] = useState(false);

  // Shared persistent coaching HUD state (localStorage, frontend-only)
  const [coachState, setCoachState] = useState<SpeakingCoachState>(() =>
    loadSpeakingCoachState()
  );
  const coachStateRef = useRef<SpeakingCoachState>(coachState);
  useEffect(() => {
    coachStateRef.current = coachState;
    saveSpeakingCoachState(coachState);
  }, [coachState]);

  useEffect(() => {
    return () => {
      speechCtrlRef.current?.stop();
    };
  }, []);

  const scenario: RoleplayScenario | undefined =
    filteredScenarios.find((s) => s.id === selectedId) || filteredScenarios[0] || allScenarios[0];
  const isCustom = customRoleplays.some((r) => r.id === scenario?.id);

  const masteredScenesCount = useMemo(
    () =>
      allScenarios.filter(
        (sc) => (coachState.roleplayBestScores[sc.id] || 0) >= 68
      ).length,
    [allScenarios, coachState.roleplayBestScores]
  );

  const activePracticedLines = scenario
    ? practicedLinesByScenario[scenario.id] || []
    : [];
  const activeScenarioBest = scenario
    ? coachState.roleplayBestScores[scenario.id] || 0
    : 0;

  const handleClaimSpeakingMission = async (missionId: string) => {
    const result = claimSpeakingMission(coachStateRef.current, missionId);
    if (!result.claimed) return;
    coachStateRef.current = result.nextState;
    setCoachState(result.nextState);
    triggerConfetti('MILESTONE');
    sfx.playUnlock();
    await awardActivity({
      activityType: ActivityType.ROLEPLAY,
      title: isArabic ? 'مهمة المحادثة اليومية' : 'Daily Speaking Mission',
      cefrLevel: clampFirestoreCefrLevel(scenario?.cefrLevel || profile.learningLevel),
      score: 100,
      xpDelta: result.rewardXp,
      accuracyPct: 100,
      wordsPracticed: 0,
    });
    toast(
      isArabic
        ? `تم استلام مكافأة المهمة! +${result.rewardXp} XP`
        : `Mission reward claimed! +${result.rewardXp} XP`,
      'info'
    );
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!genTopic.trim()) {
      toast(tr('Enter a scene idea first.', 'أدخل فكرة المشهد أولاً.'), 'info');
      return;
    }
    setGenerating(true);
    try {
      const safeLevel = clampFirestoreCefrLevel(genLevel);
      const created = await aiService.generateRoleplay({
        topic: genTopic,
        cefrLevel: safeLevel,
        tone: genTone,
      });
      await saveCustomRoleplay({ ...created, cefrLevel: safeLevel });
      setLevelFilter('ALL');
      setSelectedId(created.id);
      sfx.playSuccess();
      setGenTopic('');
      toast(
        created.isOfflineFallback
          ? tr('Saved scene using Offline Draft Mode.', 'تم حفظ المشهد في وضع المسودة غير المتصلة.')
          : tr('Custom roleplay scene ready!', 'أصبح المشهد التمثيلي المخصص جاهزاً!'),
        'info'
      );
    } catch (err) {
      toast(
        err instanceof Error
          ? err.message
          : tr('Could not generate roleplay scene.', 'تعذّر إنشاء المشهد التمثيلي.'),
        'error'
      );
    } finally {
      setGenerating(false);
    }
  };

  const toggleMic = async () => {
    if (!speechCtrlRef.current) {
      speechCtrlRef.current = new SpeechInputController();
    }
    if (listening) {
      speechCtrlRef.current.stop();
      setListening(false);
      setMicLevel(0);
      return;
    }
    setListening(true);
    await speechCtrlRef.current.start({
      lang: 'en-US',
      existingText: spokenText,
      onTranscript: setSpokenText,
      onMicLevel: setMicLevel,
      onError: (msg) => toast(msg, 'error'),
      onEnd: () => {
        setListening(false);
        setMicLevel(0);
      },
    });
  };

  const handleEvaluateSpeech = async () => {
    const expected = targetLine || scenario?.lines[0]?.text || '';
    if (!expected) return;
    if (!spokenText.trim()) {
      toast(
        tr(
          'Speak or type your reply first.',
          'تحدّث أو اكتب ردك أولاً.'
        ),
        'error'
      );
      return;
    }
    setEvaluating(true);
    try {
      const res = await aiService.evaluateSpeech({
        expected,
        spoken: spokenText,
        cefrLevel: scenario?.cefrLevel || profile.learningLevel,
      });
      const xpEarned = computeRoleplayXp(res.score);
      setEvalResult(res);
      if (scenario) {
        const nextCoach = recordRoleplayAttempt(coachStateRef.current, {
          scenarioId: scenario.id,
          score: res.score,
        });
        coachStateRef.current = nextCoach;
        setCoachState(nextCoach);
        setPracticedLinesByScenario((prev) => {
          const cur = prev[scenario.id] || [];
          if (cur.includes(targetLineIndex)) return prev;
          return { ...prev, [scenario.id]: [...cur, targetLineIndex] };
        });
      }
      sfx.playReveal();
      if (res.score >= 70) {
        triggerConfetti('MILESTONE');
      }
      await awardActivity({
        activityType: ActivityType.ROLEPLAY,
        title: `Roleplay Stage · ${scenario?.title || 'Speaking Practice'}`,
        cefrLevel: clampFirestoreCefrLevel(scenario?.cefrLevel || profile.learningLevel),
        score: res.score,
        xpDelta: xpEarned,
        accuracyPct: res.score,
        wordsPracticed: expected.split(/\s+/).length,
        roleplayCompleted: res.score >= 50,
      });
      toast(
        isArabic
          ? `تم تقييم الأداء: ${res.score}% (+${xpEarned} XP)`
          : `Delivery scored ${res.score}% (+${xpEarned} XP)`,
        'info'
      );
    } catch (err) {
      toast(
        err instanceof Error
          ? err.message
          : tr('Unable to evaluate speech right now.', 'تعذّر تقييم النطق حالياً.'),
        'error'
      );
    } finally {
      setEvaluating(false);
    }
  };

  return (
    <div
      className={`stack-lg ${isArabic ? 'arabic-text' : ''}`}
      dir={isArabic ? 'rtl' : 'ltr'}
      data-testid="roleplay-view"
    >
      <div className="row-between row-wrap">
        <div className="stack-xs" style={{ gap: 2 }}>
          <h1 className={`display-title ${isArabic ? 'arabic-text' : ''}`} style={{ margin: 0 }}>
            {uiStrings.views.roleplayTitle}
          </h1>
          <span className={`small muted ${isArabic ? 'arabic-text' : ''}`}>
            {uiStrings.views.roleplaySubtitle}
          </span>
        </div>
        <div className="row-wrap">
          <button
            type="button"
            className={`btn btn-primary btn-sm ${isArabic ? 'arabic-text' : ''}`}
            onClick={() => navigate('speaking')}
          >
            {uiStrings.views.speakingTitle}
          </button>
          <button
            type="button"
            className={`btn btn-outline btn-sm ${isArabic ? 'arabic-text' : ''}`}
            onClick={() => navigate('home')}
          >
            {uiStrings.nav.backHomeBtn}
          </button>
        </div>
      </div>

      {/* Shared Speaking & Roleplay Coaching HUD */}
      <SpeakingCoachHud
        state={coachState}
        masteredScenesCount={masteredScenesCount}
        totalScenesCount={allScenarios.length}
        isArabic={isArabic}
        onClaimMission={(id) => void handleClaimSpeakingMission(id)}
      />

      {/* Scene Generator */}
      <form onSubmit={handleGenerate} className="card card-soft-primary stack-sm stage-enter">
        <h2 className={`card-title ${isArabic ? 'arabic-text' : ''}`} style={{ margin: 0 }}>
          {tr('New Custom Scene', 'مشهد تمثيلي جديد')}
        </h2>
        <div className="grid-2">
          <input
            type="text"
            dir="auto"
            className="field"
            value={genTopic}
            onChange={(e) => setGenTopic(e.target.value)}
            placeholder={tr(
              'Scene idea (e.g. Returning a hotel keycard)',
              'فكرة المشهد (مثل: إعادة بطاقة غرفة الفندق)'
            )}
            aria-label={tr('Roleplay scene topic', 'موضوع المشهد التمثيلي')}
          />
          <div className="select-row">
            <select
              className="field"
              value={genLevel}
              onChange={(e) => setGenLevel(e.target.value)}
              aria-label={tr('Roleplay CEFR level', 'مستوى CEFR للمشهد')}
            >
              {ROLEPLAY_GEN_LEVELS.map((l) => (
                <option key={l} value={l}>
                  {l}
                </option>
              ))}
            </select>
            <select
              className="field"
              value={genTone}
              onChange={(e) => setGenTone(e.target.value)}
              aria-label={tr('Roleplay tone', 'أسلوب المشهد')}
            >
              <option value="Friendly">{tr('Friendly', 'ودّي')}</option>
              <option value="Funny">{tr('Funny', 'مضحك')}</option>
              <option value="Detective">{tr('Mystery', 'غموض وتحقيق')}</option>
              <option value="Professional">{tr('Work', 'عملي ومهني')}</option>
            </select>
          </div>
        </div>
        <button
          type="submit"
          className={`btn btn-primary btn-sm ${isArabic ? 'arabic-text' : ''}`}
          disabled={generating}
        >
          {generating
            ? tr('Creating…', 'جارٍ الإنشاء…')
            : tr('✨ Create Scene', '✨ إنشاء المشهد')}
        </button>
      </form>

      {/* Level Picker & Scenario Selector */}
      <div className="stack-xs" style={{ gap: 8 }}>
        <div className="row-between row-wrap" style={{ gap: 8 }}>
          <div className="row-wrap" data-testid="roleplay-level-filters" style={{ gap: 6 }}>
            {ROLEPLAY_LEVEL_FILTERS.map((lvl) => (
              <button
                key={lvl}
                type="button"
                aria-pressed={levelFilter === lvl}
                data-testid={`roleplay-level-${lvl}`}
                className={`chip ${levelFilter === lvl ? 'selected' : ''} ${isArabic ? 'arabic-text' : ''}`}
                onClick={() => {
                  sfx.playClick();
                  setLevelFilter(lvl);
                  const nextList =
                    lvl === 'ALL'
                      ? allScenarios
                      : allScenarios.filter((s) => String(s.cefrLevel || '').toUpperCase() === lvl);
                  if (nextList.length > 0 && !nextList.some((s) => s.id === selectedId)) {
                    setSelectedId(nextList[0].id);
                    setTwistIdx(-1);
                    setTargetLineIndex(0);
                    setTargetLine(nextList[0].lines[0]?.text || '');
                    setEvalResult(null);
                  }
                }}
              >
                {lvl === 'ALL' ? uiStrings.views.allWithCount(allScenarios.length) : lvl}
              </button>
            ))}
          </div>

          <button
            type="button"
            aria-pressed={showArabicHints}
            data-testid="roleplay-arabic-hints-toggle"
            className={`chip ${showArabicHints ? 'selected' : ''} ${isArabic ? 'arabic-text' : ''}`}
            onClick={() => {
              sfx.playClick();
              setShowArabicHints((v) => !v);
            }}
          >
            {showArabicHints
              ? tr('Arabic Hints: ON', 'تلميحات عربية: مفعّل')
              : tr('Arabic Hints: OFF', 'تلميحات عربية: متوقف')}
          </button>
        </div>

        <div className="row-wrap" role="tablist" aria-label={tr('Roleplay scenarios', 'المشاهد التمثيلية')} style={{ gap: 6 }}>
          {filteredScenarios.map((sc) => {
            const scStars = getRoleplayStars(coachState.roleplayBestScores[sc.id] || 0);
            return (
              <button
                key={sc.id}
                type="button"
                role="tab"
                aria-selected={scenario?.id === sc.id}
                className={`chip ${scenario?.id === sc.id ? 'selected' : ''}`}
                onClick={() => {
                  sfx.playClick();
                  setSelectedId(sc.id);
                  setTwistIdx(-1);
                  setTargetLineIndex(0);
                  setTargetLine(sc.lines[0]?.text || '');
                  setSpokenText('');
                  setEvalResult(null);
                }}
              >
                <CefrBadge level={sc.cefrLevel} />{' '}
                <bdi dir={resolveTextDirection(sc.title)}>{sc.title}</bdi>
                {scStars > 0 ? (
                  <span className="arcade-card-stars" style={{ marginInlineStart: 4, fontSize: '0.72rem' }} aria-label={`${scStars} stars`}>
                    {'★'.repeat(scStars)}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
      </div>

      {filteredScenarios.length === 0 ? (
        <div
          className="card stack-sm stage-enter"
          data-testid="roleplay-empty-level"
          style={{ textAlign: 'center', alignItems: 'center', padding: '28px 18px' }}
        >
          <span aria-hidden="true" style={{ fontSize: '1.8rem' }}>🎭</span>
          <strong className={`small ${isArabic ? 'arabic-text' : ''}`}>
            {tr(`No ${levelFilter} scenes yet.`, `لا مشاهد بمستوى ${levelFilter} بعد.`)}
          </strong>
          <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`}>
            {tr('Create one above or view all levels.', 'أنشئ مشهداً بالأعلى أو اعرض كل المستويات.')}
          </span>
          <button
            type="button"
            className={`btn btn-primary btn-sm ${isArabic ? 'arabic-text' : ''}`}
            onClick={() => {
              sfx.playClick();
              setLevelFilter('ALL');
            }}
          >
            {tr('Show All Levels', 'عرض كل المستويات')}
          </button>
        </div>
      ) : scenario ? (
        <div key={scenario.id} className="stack-md stage-enter">
          <section className="card stack-sm">
            <div className="row-between row-wrap">
              <div>
                <h2 className="card-title" style={{ margin: 0 }} dir={resolveTextDirection(scenario.title)}>
                  {scenario.title}
                </h2>
                <span className="xs muted" dir={resolveTextDirection(scenario.setting)}>
                  {scenario.setting}
                </span>
              </div>
              <div className="row-wrap">
                <CefrBadge level={scenario.cefrLevel} />
                {scenario.isOfflineFallback ? (
                  <span className={`badge-pill card-soft-amber ${isArabic ? 'arabic-text' : ''}`}>
                    {tr('Offline Draft Mode', 'مسودة غير متصلة')}
                  </span>
                ) : null}
                {isCustom ? (
                  <button
                    type="button"
                    className={`btn btn-outline btn-sm ${isArabic ? 'arabic-text' : ''}`}
                    onClick={() => void deleteCustomRoleplay(scenario.id)}
                  >
                    {tr('Delete', 'حذف')}
                  </button>
                ) : null}
              </div>
            </div>
            <p className="small muted" style={{ margin: 0, textAlign: 'start' }}>
              <strong className={isArabic ? 'arabic-text' : ''}>{tr('Goal:', 'الهدف:')}</strong>{' '}
              <bdi dir={resolveTextDirection(scenario.goal)}>{scenario.goal}</bdi>
            </p>
            <div className="row-between row-wrap">
              <div className="row-wrap">
                <button
                  type="button"
                  aria-pressed={userRole === 'A'}
                  className={`chip ${userRole === 'A' ? 'selected' : ''} ${isArabic ? 'arabic-text' : ''}`}
                  onClick={() => setUserRole('A')}
                >
                  {isArabic ? (
                    <>
                      الدور أ: <bdi dir="auto">{scenario.roleAName}</bdi>
                    </>
                  ) : (
                    `Role A: ${scenario.roleAName}`
                  )}
                </button>
                <button
                  type="button"
                  aria-pressed={userRole === 'B'}
                  className={`chip ${userRole === 'B' ? 'selected' : ''} ${isArabic ? 'arabic-text' : ''}`}
                  onClick={() => setUserRole('B')}
                >
                  {isArabic ? (
                    <>
                      الدور ب: <bdi dir="auto">{scenario.roleBName}</bdi>
                    </>
                  ) : (
                    `Role B: ${scenario.roleBName}`
                  )}
                </button>
              </div>
              {scenario.plotTwists.length > 0 ? (
                <button
                  type="button"
                  className={`btn btn-secondary btn-sm ${isArabic ? 'arabic-text' : ''}`}
                  onClick={() => {
                    sfx.playReveal();
                    setTwistIdx((i) => (i + 1) % scenario.plotTwists.length);
                  }}
                >
                  {tr('🎭 Plot Twist', '🎭 مفاجأة')}
                </button>
              ) : null}
            </div>

            {twistIdx >= 0 && scenario.plotTwists[twistIdx] ? (
              <div
                key={`twist-${twistIdx}`}
                className="card card-soft-amber small stage-enter"
                dir={resolveTextDirection(scenario.plotTwists[twistIdx])}
                style={{ fontWeight: 700 }}
              >
                {scenario.plotTwists[twistIdx]}
              </div>
            ) : null}
          </section>

          {/* Script Lines */}
          <div className="stack-sm">
            {scenario.lines.map((ln, idx) => {
              const isMine = ln.speakerRole === userRole;
              const speakerName = ln.speakerRole === 'A' ? scenario.roleAName : scenario.roleBName;
              const vocabFallback = !ln.arabic && showArabicHints ? buildArabicVocabHints(ln.text) : [];
              const arabicSpeakText =
                ln.arabic ||
                (vocabFallback.length > 0
                  ? vocabFallback.map((h) => h.arabic).join('، ')
                  : '');
              const highlights = ln.highlights || [];
              return (
                <div
                  key={idx}
                  className={`card stack-xs ${isMine ? 'card-soft-primary' : ''}`}
                  style={{ gap: 8 }}
                >
                  <div className="row-between row-wrap" style={{ gap: 8 }}>
                    <span className="xs muted" style={{ fontWeight: 800 }}>
                      <bdi dir={resolveTextDirection(speakerName)}>{speakerName}</bdi>{' '}
                      {isMine ? tr('(Your Turn)', '(دورك)') : ''}
                    </span>
                    <div className="row-wrap" style={{ gap: 6 }}>
                      <button
                        type="button"
                        className="btn-icon"
                        style={{ width: 32, height: 32, minWidth: 32, minHeight: 32, padding: 0, fontSize: '0.86rem' }}
                        title={tr('Slow US (0.72x)', 'نطق أمريكي بطيء (0.72x)')}
                        aria-label={tr(`Listen slowly to ${speakerName}`, `استمع ببطء لجملة ${speakerName}`)}
                        onClick={() => ttsSpeaker.speak(ln.text, { lang: 'en-US', rate: 0.72 })}
                      >
                        🐢
                      </button>
                      <button
                        type="button"
                        className="btn-icon"
                        style={{ width: 32, height: 32, minWidth: 32, minHeight: 32, padding: 0 }}
                        title={tr('US pronunciation', 'نطق أمريكي')}
                        aria-label={
                          isArabic
                            ? `الاستماع إلى جملة ${speakerName}`
                            : `Listen to ${speakerName} line`
                        }
                        onClick={() => ttsSpeaker.speak(ln.text, { lang: 'en-US', rate: 1.0 })}
                      >
                        🔊
                      </button>
                      {arabicSpeakText ? (
                        <button
                          type="button"
                          dir="ltr"
                          data-testid={`roleplay-ar-audio-${idx}`}
                          className="chip"
                          style={{ minHeight: 30, padding: '2px 9px', fontSize: '0.72rem', fontWeight: 700 }}
                          title={tr('Listen in Arabic', 'استمع بالعربية')}
                          aria-label={tr(`Play Arabic audio for line ${idx + 1}`, `تشغيل الصوت العربي للجملة ${idx + 1}`)}
                          onClick={() => ttsSpeaker.speak(arabicSpeakText, { lang: 'ar-SA', rate: 0.92 })}
                        >
                          🔊 AR
                        </button>
                      ) : null}
                      <button
                        type="button"
                        aria-pressed={targetLineIndex === idx}
                        className={`chip ${targetLineIndex === idx ? 'selected' : ''} ${isArabic ? 'arabic-text' : ''}`}
                        onClick={() => {
                          setTargetLineIndex(idx);
                          setTargetLine(ln.text);
                          setEvalResult(null);
                          sfx.playClick();
                        }}
                      >
                        {activePracticedLines.includes(idx) ? '✓ ' : '🎤 '}
                        {tr('Practice', 'تدرّب')}
                      </button>
                    </div>
                  </div>
                  <div dir="ltr" className="ltr-text" style={{ textAlign: 'left' }}>
                    <TranslatableText text={ln.text} />
                  </div>

                  {showArabicHints && ln.arabic ? (
                    <div
                      className="small arabic-text"
                      dir="rtl"
                      style={{
                        margin: 0,
                        padding: '8px 10px',
                        borderRadius: 'var(--r-sm)',
                        background: 'var(--surface)',
                        borderInlineStart: '3px solid var(--tertiary)',
                        color: 'var(--muted)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 8,
                      }}
                    >
                      <span>{ln.arabic}</span>
                    </div>
                  ) : null}

                  {showArabicHints && !ln.arabic && vocabFallback.length > 0 ? (
                    <div
                      className="row-wrap"
                      data-testid={`roleplay-ar-vocab-${idx}`}
                      style={{ gap: 6, alignItems: 'center' }}
                    >
                      <span className="xs muted arabic-text" style={{ fontWeight: 700 }}>
                        {tr('Arabic keys:', 'مفاتيح عربية:')}
                      </span>
                      {vocabFallback.map((vf) => (
                        <button
                          key={vf.word}
                          type="button"
                          className="chip"
                          style={{ minHeight: 26, padding: '2px 8px', fontSize: '0.72rem' }}
                          onClick={() => ttsSpeaker.speak(vf.arabic, { lang: 'ar-SA', rate: 0.92 })}
                          title={tr('Tap to hear Arabic meaning', 'اضغط لسماع المعنى بالعربية')}
                        >
                          <bdi dir="ltr" style={{ fontWeight: 700 }}>{vf.word}</bdi>
                          {' · '}
                          <bdi dir="rtl" className="arabic-text">{vf.arabic}</bdi>
                        </button>
                      ))}
                    </div>
                  ) : null}

                  {(ln.keyHint || (showArabicHints && ln.keyHintAr)) ? (
                    <div className="stack-xs" style={{ gap: 2 }}>
                      {showArabicHints && ln.keyHintAr ? (
                        <span className="xs muted arabic-text" dir="rtl" style={{ opacity: 0.94, textAlign: 'right' }}>
                          🧭 {ln.keyHintAr}
                        </span>
                      ) : null}
                      {ln.keyHint && !(isArabic && showArabicHints && ln.keyHintAr) ? (
                        <span className="xs muted ltr-text" dir="ltr" style={{ textAlign: 'left' }}>
                          💡 <strong>Hint:</strong> {ln.keyHint}
                        </span>
                      ) : null}
                    </div>
                  ) : null}

                  {highlights.length > 0 ? (
                    <div className="grid-2" data-testid={`roleplay-highlights-${idx}`} style={{ gap: 8, paddingTop: 2 }}>
                      {highlights.map((hl, hIdx) => (
                        <div
                          key={`${hl.phrase}_${hIdx}`}
                          style={{
                            padding: '8px 10px',
                            borderRadius: 'var(--r-sm)',
                            background: 'var(--surface)',
                            border: '1px solid var(--outline-soft)',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 2,
                          }}
                        >
                          <div className="row-between" dir="ltr" style={{ gap: 6 }}>
                            <strong className="xs ltr-text" style={{ color: 'var(--primary)' }}>
                              {hl.phrase}
                            </strong>
                            <button
                              type="button"
                              className="btn-icon"
                              style={{ width: 24, height: 24, minWidth: 24, minHeight: 24, padding: 0, fontSize: '0.72rem' }}
                              aria-label={`Pronounce ${hl.phrase}`}
                              onClick={() => ttsSpeaker.speak(hl.phrase, { lang: 'en-US', rate: 0.92 })}
                            >
                              🔊
                            </button>
                          </div>
                          <span className="xs muted ltr-text" dir="ltr">
                            {hl.meaning}
                          </span>
                          {hl.example ? (
                            <span className="xs muted ltr-text" dir="ltr" style={{ fontStyle: 'italic', opacity: 0.85 }}>
                              &ldquo;{hl.example}&rdquo;
                            </span>
                          ) : null}
                        </div>
                      ))}
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>

          {/* Speech Coaching Studio */}
          <RoleplayCoachPanel
            isArabic={isArabic}
            targetLine={targetLine || scenario.lines[targetLineIndex]?.text || scenario.lines[0]?.text || ''}
            targetLineIndex={targetLineIndex}
            totalLines={scenario.lines.length}
            practicedLineIndices={activePracticedLines}
            scenarioBestScore={activeScenarioBest}
            spokenText={spokenText}
            listening={listening}
            micLevel={micLevel}
            evaluating={evaluating}
            evalResult={evalResult}
            onSpokenTextChange={setSpokenText}
            onToggleMic={() => void toggleMic()}
            onEvaluate={() => void handleEvaluateSpeech()}
            onRetryLine={() => {
              setSpokenText('');
              setEvalResult(null);
            }}
            onNextLine={() => {
              const nextIdx = Math.min(scenario.lines.length - 1, targetLineIndex + 1);
              setTargetLineIndex(nextIdx);
              setTargetLine(scenario.lines[nextIdx]?.text || '');
              setSpokenText('');
              setEvalResult(null);
              sfx.playClick();
            }}
            onReplayScene={() => {
              setPracticedLinesByScenario((prev) => ({ ...prev, [scenario.id]: [] }));
              setTargetLineIndex(0);
              setTargetLine(scenario.lines[0]?.text || '');
              setSpokenText('');
              setEvalResult(null);
              sfx.playClick();
            }}
            onTriggerTwist={
              scenario.plotTwists.length > 0
                ? () => {
                    sfx.playReveal();
                    setTwistIdx((i) => (i + 1) % scenario.plotTwists.length);
                  }
                : undefined
            }
            onGoSpeakingClash={() => navigate('speaking')}
          />
        </div>
      ) : null}
    </div>
  );
};
