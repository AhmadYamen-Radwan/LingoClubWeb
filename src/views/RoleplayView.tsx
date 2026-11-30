import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityType, CefrLevel, RoleplayScenario, SpeechEvaluationResult } from '../types';
import { useApp } from '../context/AppContext';
import { ROLEPLAY_SCENARIOS } from '../data/curatedContent';
import { aiService } from '../services/aiService';
import { SpeechInputController, ttsSpeaker } from '../services/speechMedia';
import { CEFR_LEVELS } from '../utils/constants';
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
    uiLanguage,
    tr,
  } = useApp();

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
      toast(tr('Enter a roleplay scene topic first.', 'اكتب موضوع المشهد التمثيلي أوّل شي.'), 'info');
      return;
    }
    setGenerating(true);
    try {
      const created = await aiService.generateRoleplay({
        topic: genTopic,
        cefrLevel: genLevel,
        tone: genTone,
        language: uiLanguage === 'ar' ? 'AR' : 'EN',
      });
      await saveCustomRoleplay(created);
      setSelectedId(created.id);
      sfx.playSuccess();
      setGenTopic('');
      toast(
        created.isOfflineFallback
          ? tr('Saved scene using Offline Draft Mode.', 'انحفظ المشهد بوضع المسوّدة الأوفلاين.')
          : tr('Custom roleplay scene ready!', 'المشهد التمثيلي صار جاهز!'),
        'info'
      );
    } catch (err) {
      toast(
        err instanceof Error ? err.message : tr('Could not generate roleplay scene.', 'ما قدرنا نولّد المشهد التمثيلي.'),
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
      toast(tr('Speak into the microphone or type your response first.', 'احكي بالمايك أو اكتب جوابك بالأوّل.'), 'error');
      return;
    }
    setEvaluating(true);
    try {
      const res = await aiService.evaluateSpeech({
        expected,
        spoken: spokenText,
        cefrLevel: scenario?.cefrLevel || profile.learningLevel,
        language: uiLanguage === 'ar' ? 'AR' : 'EN',
      });
      setEvalResult(res);
      sfx.playReveal();
      if (res.score >= 70) {
        triggerConfetti();
      }
      await awardActivity({
        activityType: ActivityType.ROLEPLAY,
        title: `Roleplay Stage · ${scenario?.title || 'Speaking Practice'}`,
        cefrLevel: scenario?.cefrLevel || profile.learningLevel,
        score: Math.max(40, res.score),
        xpDelta: 35,
        accuracyPct: res.score,
        wordsPracticed: expected.split(/\s+/).length,
        roleplayCompleted: true,
      });
    } catch (err) {
      toast(
        err instanceof Error ? err.message : tr('Unable to evaluate speech right now.', 'ما قدرنا نقيّم النطق هلق.'),
        'error'
      );
    } finally {
      setEvaluating(false);
    }
  };

  return (
    <div className="stack-lg" data-testid="roleplay-view">
      <div className="row-between row-wrap">
        <div className="stack-xs" style={{ gap: 2 }}>
          <h1 className="display-title" style={{ margin: 0 }}>
            {tr('🎙️ Roleplay Stage', '🎙️ مسرح الحوار والتمثيل')}
          </h1>
          <span className="small muted">
            {tr(
              'Perform A/B dialogues, trigger plot twists & practice with Speech Coach',
              'مثّل حوارات ثنائية، فعّل مفاجآت القصة وتمرّن مع مدرّب النطق'
            )}
          </span>
        </div>
        <div className="row-wrap">
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => navigate('speaking')}
          >
            {tr('🏆 Speaking Competitions', '🏆 تحدّيات الحكي')}
          </button>
          <button type="button" className="btn btn-outline btn-sm" onClick={() => navigate('home')}>
            {tr('← Home', '← الرئيسية')}
          </button>
        </div>
      </div>

      {/* Scene Generator */}
      <form onSubmit={handleGenerate} className="card card-soft-primary stack-sm">
        <h2 className="card-title" style={{ margin: 0 }}>
          {tr('Generate Custom Roleplay Scene', 'توليد مشهد حواري مخصّص')}
        </h2>
        <div className="grid-2">
          <input
            type="text"
            dir="auto"
            className="field"
            value={genTopic}
            onChange={(e) => setGenTopic(e.target.value)}
            placeholder={tr('Scene idea (e.g. Returning a hotel keycard)', 'فكرة المشهد (متل: ترجيع مفتاح أوتيل)')}
            aria-label={tr('Roleplay scene topic', 'موضوع المشهد الحواري')}
          />
          <div className="select-row">
            <select
              className="field"
              value={genLevel}
              onChange={(e) => setGenLevel(e.target.value)}
              aria-label={tr('Roleplay CEFR level', 'مستوى المشهد')}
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
              <option value="Professional">{tr('Work', 'شغل رسمي')}</option>
            </select>
          </div>
        </div>
        <button type="submit" className="btn btn-primary btn-sm" disabled={generating}>
          {generating ? tr('Drafting Dialogue...', 'عم نكتب الحوار...') : tr('✨ Create Scene', '✨ أنشئ المشهد')}
        </button>
      </form>

      {/* Scenario Selector */}
      <div className="scroll-x">
        {allScenarios.map((sc) => (
          <button
            key={sc.id}
            type="button"
            className={`chip ${scenario?.id === sc.id ? 'selected' : ''}`}
            onClick={() => {
              sfx.playClick();
              setSelectedId(sc.id);
              setTwistIdx(-1);
              setTargetLine(sc.lines[0]?.text || '');
              setEvalResult(null);
            }}
          >
            {sc.title}
          </button>
        ))}
      </div>

      {scenario ? (
        <div className="stack-md">
          <section className="card stack-sm">
            <div className="row-between row-wrap">
              <div>
                <h2 className="card-title" style={{ margin: 0 }}>
                  {scenario.title}
                </h2>
                <span className="xs muted">{scenario.setting}</span>
              </div>
              <div className="row-wrap">
                <CefrBadge level={scenario.cefrLevel} />
                {scenario.isOfflineFallback ? (
                  <span className="badge-pill card-soft-amber">{tr('Offline Draft Mode', 'مسوّدة أوفلاين')}</span>
                ) : null}
                {isCustom ? (
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    onClick={() => void deleteCustomRoleplay(scenario.id)}
                  >
                    {tr('Delete', 'حذف')}
                  </button>
                ) : null}
              </div>
            </div>
            <p className="small muted" style={{ margin: 0 }}>
              {tr('Goal:', 'الهدف:')} {scenario.goal}
            </p>
            <div className="row-between row-wrap">
              <div className="row-wrap">
                <button
                  type="button"
                  className={`chip ${userRole === 'A' ? 'selected' : ''}`}
                  onClick={() => setUserRole('A')}
                >
                  {tr('Play Role A:', 'العب دور أ:')} {scenario.roleAName}
                </button>
                <button
                  type="button"
                  className={`chip ${userRole === 'B' ? 'selected' : ''}`}
                  onClick={() => setUserRole('B')}
                >
                  {tr('Play Role B:', 'العب دور ب:')} {scenario.roleBName}
                </button>
              </div>
              {scenario.plotTwists.length > 0 ? (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => {
                    sfx.playReveal();
                    setTwistIdx((i) => (i + 1) % scenario.plotTwists.length);
                  }}
                >
                  {tr('🎭 Plot Twist!', '🎭 مفاجأة بالقصّة!')}
                </button>
              ) : null}
            </div>

            {twistIdx >= 0 && scenario.plotTwists[twistIdx] ? (
              <div className="card card-soft-amber small" style={{ fontWeight: 700 }}>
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
                  <div className="row-between">
                    <span className="xs muted" style={{ fontWeight: 800 }}>
                      {speakerName} {isMine ? tr('(Your Turn)', '(دورك)') : ''}
                    </span>
                    <div className="row">
                      <button
                        type="button"
                        className="btn-icon"
                        aria-label={tr(`Listen to ${speakerName} line`, `اسمع جملة ${speakerName}`)}
                        onClick={() => ttsSpeaker.speak(ln.text)}
                      >
                        🔊
                      </button>
                      <button
                        type="button"
                        className="chip"
                        onClick={() => {
                          setTargetLine(ln.text);
                          setEvalResult(null);
                          sfx.playClick();
                        }}
                      >
                        {tr('🎤 Practice Line', '🎤 تدرّب عالجملة')}
                      </button>
                    </div>
                  </div>
                  <TranslatableText text={ln.text} />
                  {ln.keyHint ? (
                    <span className="xs muted">
                      {tr('Hint:', 'تلميح:')} {ln.keyHint}
                    </span>
                  ) : null}
                </div>
              );
            })}
          </div>

          {/* Speech Coaching Studio */}
          <section className="card stack-sm">
            <h3 className="card-title" style={{ margin: 0 }}>
              {tr('Speaking & Pronunciation Coach', 'مدرّب الحكي والنطق')}
            </h3>
            <p className="small muted" style={{ margin: 0 }}>
              {tr('Target line:', 'الجملة المطلوبة:')}{' '}
              <bdi dir="ltr">&ldquo;{targetLine || scenario.lines[0]?.text}&rdquo;</bdi>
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
                'اكبس شغّل المايك أو اكتب شو حكيت لتاخد تقييم النطق...'
              )}
              aria-label={tr('Spoken transcript', 'نص كلامك')}
            />
            <div className="row-between row-wrap">
              <button
                type="button"
                className={`btn ${listening ? 'btn-secondary' : 'btn-outline'}`}
                onClick={() => void toggleMic()}
              >
                {listening ? tr('⏹ Stop Microphone', '⏹ وقّف المايك') : tr('🎤 Start Microphone', '🎤 شغّل المايك')}
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={evaluating}
                onClick={() => void handleEvaluateSpeech()}
              >
                {evaluating ? tr('Scoring...', 'عم يتقيّم...') : tr('Check Delivery (+35 XP)', 'قيّم أدائي (+35 XP)')}
              </button>
            </div>

            {evalResult ? (
              <div className="card card-soft-mint stack-xs">
                <div className="row-between">
                  <strong>{tr(`Score: ${evalResult.score}%`, `النتيجة: ${evalResult.score}%`)}</strong>
                  <span>{evalResult.summary}</span>
                </div>
                <span className="xs muted">{evalResult.clarityFeedback}</span>
                <span className="xs muted">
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
