import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityType, CefrLevel, RoleplayScenario, SpeechEvaluationResult } from '../types';
import { useApp } from '../context/AppContext';
import { ROLEPLAY_SCENARIOS } from '../data/curatedContent';
import { aiService } from '../services/aiService';
import { SpeechInputController, ttsSpeaker } from '../services/speechMedia';
import { CEFR_LEVELS } from '../utils/constants';
import { computeRoleplayXp } from '../utils/activityRewards';
import { resolveTextDirection } from '../utils/gameLogic';
import { CefrBadge } from '../components/CefrBadge';
import { TranslatableText } from '../components/TranslatableText';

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

  const [selectedId, setSelectedId] = useState(allScenarios[0]?.id || '');
  const [userRole, setUserRole] = useState<'A' | 'B'>('A');
  const [twistIdx, setTwistIdx] = useState(-1);

  // Generator form
  const [genTopic, setGenTopic] = useState('');
  const [genTone, setGenTone] = useState('Friendly');
  const [genLevel, setGenLevel] = useState<string>(profile.learningLevel || CefrLevel.B1);
  const [generating, setGenerating] = useState(false);

  // Voice Coach state
  const speechCtrlRef = useRef<SpeechInputController | null>(null);
  const [targetLine, setTargetLine] = useState('');
  const [spokenText, setSpokenText] = useState('');
  const [listening, setListening] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [evalResult, setEvalResult] = useState<SpeechEvaluationResult | null>(null);
  const [evaluating, setEvaluating] = useState(false);

  useEffect(() => {
    return () => {
      speechCtrlRef.current?.stop();
    };
  }, []);

  const scenario: RoleplayScenario | undefined =
    allScenarios.find((s) => s.id === selectedId) || allScenarios[0];
  const isCustom = customRoleplays.some((r) => r.id === scenario?.id);

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!genTopic.trim()) {
      toast(tr('Enter a roleplay scene topic first.', 'أدخل فكرة المشهد التمثيلي أولاً.'), 'info');
      return;
    }
    setGenerating(true);
    try {
      const created = await aiService.generateRoleplay({
        topic: genTopic,
        cefrLevel: genLevel,
        tone: genTone,
      });
      await saveCustomRoleplay(created);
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
          'Speak into the microphone or type your response first.',
          'تحدّث عبر الميكروفون أو اكتب إجابتك أولاً.'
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
      sfx.playReveal();
      if (res.score >= 70) {
        triggerConfetti('MILESTONE');
      }
      await awardActivity({
        activityType: ActivityType.ROLEPLAY,
        title: `Roleplay Stage · ${scenario?.title || 'Speaking Practice'}`,
        cefrLevel: scenario?.cefrLevel || profile.learningLevel,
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

      {/* Scene Generator */}
      <form onSubmit={handleGenerate} className="card card-soft-primary stack-sm">
        <h2 className={`card-title ${isArabic ? 'arabic-text' : ''}`} style={{ margin: 0 }}>
          {tr('Generate Custom Roleplay Scene', 'إنشاء مشهد تمثيلي مخصص')}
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
              {CEFR_LEVELS.map((l) => (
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
            ? tr('Drafting Dialogue...', 'جارٍ إعداد الحوار...')
            : tr('✨ Create Scene', '✨ إنشاء المشهد')}
        </button>
      </form>

      {/* Scenario Selector */}
      <div className="scroll-x" role="tablist" aria-label={tr('Roleplay scenarios', 'المشاهد التمثيلية')}>
        {allScenarios.map((sc) => (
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
              setTargetLine(sc.lines[0]?.text || '');
              setEvalResult(null);
            }}
          >
            <bdi dir={resolveTextDirection(sc.title)}>{sc.title}</bdi>
          </button>
        ))}
      </div>

      {scenario ? (
        <div className="stack-md">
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
            <p className="small muted" style={{ margin: 0 }}>
              {tr('Goal:', 'الهدف:')} <bdi dir={resolveTextDirection(scenario.goal)}>{scenario.goal}</bdi>
            </p>
            <div className="row-between row-wrap">
              <div className="row-wrap">
                <button
                  type="button"
                  className={`chip ${userRole === 'A' ? 'selected' : ''} ${isArabic ? 'arabic-text' : ''}`}
                  onClick={() => setUserRole('A')}
                >
                  {isArabic ? (
                    <>
                      الدور أ: <bdi dir="auto">{scenario.roleAName}</bdi>
                    </>
                  ) : (
                    `Play Role A: ${scenario.roleAName}`
                  )}
                </button>
                <button
                  type="button"
                  className={`chip ${userRole === 'B' ? 'selected' : ''} ${isArabic ? 'arabic-text' : ''}`}
                  onClick={() => setUserRole('B')}
                >
                  {isArabic ? (
                    <>
                      الدور ب: <bdi dir="auto">{scenario.roleBName}</bdi>
                    </>
                  ) : (
                    `Play Role B: ${scenario.roleBName}`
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
                  {tr('🎭 Plot Twist!', '🎭 مفاجأة في القصة!')}
                </button>
              ) : null}
            </div>

            {twistIdx >= 0 && scenario.plotTwists[twistIdx] ? (
              <div
                className="card card-soft-amber small"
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
              return (
                <div
                  key={idx}
                  className={`card stack-xs ${isMine ? 'card-soft-primary' : ''}`}
                >
                  <div className="row-between row-wrap" style={{ gap: 8 }}>
                    <span className="xs muted" style={{ fontWeight: 800 }}>
                      <bdi dir={resolveTextDirection(speakerName)}>{speakerName}</bdi>{' '}
                      {isMine ? tr('(Your Turn)', '(دورك)') : ''}
                    </span>
                    <div className="row" style={{ gap: 6 }}>
                      <button
                        type="button"
                        className="btn-icon"
                        aria-label={
                          isArabic
                            ? `الاستماع إلى جملة ${speakerName}`
                            : `Listen to ${speakerName} line`
                        }
                        onClick={() => ttsSpeaker.speak(ln.text)}
                      >
                        🔊
                      </button>
                      <button
                        type="button"
                        className={`chip ${isArabic ? 'arabic-text' : ''}`}
                        onClick={() => {
                          setTargetLine(ln.text);
                          setEvalResult(null);
                          sfx.playClick();
                        }}
                      >
                        {tr('🎤 Practice Line', '🎤 تدرّب على الجملة')}
                      </button>
                    </div>
                  </div>
                  <div dir="ltr" className="ltr-text">
                    <TranslatableText text={ln.text} />
                  </div>
                  {ln.keyHint ? (
                    <span className="xs muted" dir={resolveTextDirection(ln.keyHint)}>
                      {tr('Hint:', 'تلميح:')} {ln.keyHint}
                    </span>
                  ) : null}
                </div>
              );
            })}
          </div>

          {/* Speech Coaching Studio */}
          <section className="card stack-sm">
            <h3 className={`card-title ${isArabic ? 'arabic-text' : ''}`} style={{ margin: 0 }}>
              {tr('Speaking & Pronunciation Coach', 'مدرّب المحادثة والنطق')}
            </h3>
            <p className="small muted" style={{ margin: 0 }}>
              {tr('Target line:', 'الجملة المستهدفة:')}{' '}
              <bdi dir="ltr" className="ltr-text">
                &ldquo;{targetLine || scenario.lines[0]?.text}&rdquo;
              </bdi>
            </p>
            <div className="mic-meter" aria-hidden="true">
              <div
                className="mic-meter-bar"
                style={{ width: `${Math.round(micLevel * 100)}%` }}
              />
            </div>
            <textarea
              dir="auto"
              className="field"
              value={spokenText}
              onChange={(e) => setSpokenText(e.target.value)}
              placeholder={tr(
                'Tap Start Microphone or type what you spoke to get accuracy coaching...',
                'اضغط تشغيل الميكروفون أو اكتب ما قلته للحصول على تقييم الدقة...'
              )}
              aria-label={tr('Spoken transcript', 'النص المنطوق')}
            />
            <div className="row-between row-wrap">
              <button
                type="button"
                className={`btn ${listening ? 'btn-secondary' : 'btn-outline'} ${isArabic ? 'arabic-text' : ''}`}
                onClick={() => void toggleMic()}
              >
                {listening
                  ? tr('⏹ Stop Microphone', '⏹ إيقاف الميكروفون')
                  : tr('🎤 Start Microphone', '🎤 تشغيل الميكروفون')}
              </button>
              <button
                type="button"
                className={`btn btn-primary ${isArabic ? 'arabic-text' : ''}`}
                disabled={evaluating}
                onClick={() => void handleEvaluateSpeech()}
              >
                {evaluating
                  ? tr('Scoring...', 'جارٍ التقييم...')
                  : tr('Check Delivery (5–40 XP)', 'تقييم الأداء (5–40 XP)')}
              </button>
            </div>

            {evalResult ? (
              <div className="card card-soft-mint stack-xs">
                <div className="row-between row-wrap">
                  <strong className="tabular-nums">
                    {tr(`Score: ${evalResult.score}%`, `النتيجة: ${evalResult.score}%`)}
                  </strong>
                  <span dir={resolveTextDirection(evalResult.summary)}>{evalResult.summary}</span>
                </div>
                <span className="xs muted" dir={resolveTextDirection(evalResult.clarityFeedback)}>
                  {evalResult.clarityFeedback}
                </span>
                <span className="xs muted" dir={resolveTextDirection(evalResult.practiceTip)}>
                  {tr('Tip:', 'نصيحة:')} {evalResult.practiceTip}
                </span>
              </div>
            ) : null}
          </section>
        </div>
      ) : null}
    </div>
  );
};
