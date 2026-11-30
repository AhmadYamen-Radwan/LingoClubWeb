import React, { useMemo, useState } from 'react';
import { ActivityType } from '../types';
import { useApp } from '../context/AppContext';
import {
  CLOZE_PUZZLES,
  MATCH_PUZZLE_SETS,
  SENTENCE_PUZZLES,
} from '../data/curatedContent';
import { CefrBadge } from '../components/CefrBadge';
import { STUDIO_MEDIA_PRESETS } from '../utils/constants';
import { shuffleAvoidingFirst, shuffleWithRng } from '../utils/randomization';
import { normalizeAnswerText, sanitizeMediaUrl } from '../utils/quizLogic';

type PuzzleTab = 'MIXED' | 'SENTENCE' | 'MATCH' | 'CLOZE';

function shuffleTokens(tokens: string[]): string[] {
  return shuffleWithRng(tokens);
}

export const PuzzlesView: React.FC = () => {
  const { awardActivity, recordMistake, sfx, toast, triggerConfetti, navigate, isArabic, tr } = useApp();
  const [tab, setTab] = useState<PuzzleTab>('MIXED');
  const [mixedRound, setMixedRound] = useState(0);
  const [mixedScore, setMixedScore] = useState(0);
  const [mixedStreak, setMixedStreak] = useState(0);
  const [mixedDone, setMixedDone] = useState(false);
  const [mixedTyped, setMixedTyped] = useState('');
  const [mixedSelectedChoice, setMixedSelectedChoice] = useState<string | null>(null);
  const [mixedPickedIndices, setMixedPickedIndices] = useState<number[]>([]);

  // Randomized Puzzle Queues
  const [sentenceQueue, setSentenceQueue] = useState(() => shuffleWithRng(SENTENCE_PUZZLES));
  const [matchQueue, setMatchQueue] = useState(() => shuffleWithRng(MATCH_PUZZLE_SETS));
  const [clozeQueue, setClozeQueue] = useState(() => shuffleWithRng(CLOZE_PUZZLES));

  // Sentence Builder state
  const [sentIdx, setSentIdx] = useState(0);
  const curSentence = sentenceQueue[sentIdx % sentenceQueue.length];
  const initialPool = useMemo(() => shuffleTokens(curSentence.tokens), [curSentence]);
  const [pickedIndices, setPickedIndices] = useState<number[]>([]);
  const [sentenceSolved, setSentenceSolved] = useState(false);

  // Pair Match state
  const [matchIdx, setMatchIdx] = useState(0);
  const curMatch = matchQueue[matchIdx % matchQueue.length];
  const shuffledLeft = useMemo(
    () => shuffleWithRng(curMatch.pairs),
    [curMatch]
  );
  const shuffledRight = useMemo(
    () => shuffleTokens(curMatch.pairs.map((p) => p.right)),
    [curMatch]
  );
  const [selLeft, setSelLeft] = useState<string | null>(null);
  const [matchedPairs, setMatchedPairs] = useState<string[]>([]);

  // Cloze Fill state
  const [clozeIdx, setClozeIdx] = useState(0);
  const curCloze = clozeQueue[clozeIdx % clozeQueue.length];
  const shuffledClozeOpts = useMemo(() => shuffleWithRng(curCloze.options), [curCloze]);
  const [clozePick, setClozePick] = useState<string | null>(null);

  const curMixedKind = (
    ['SENTENCE', 'CLOZE_CHOICE', 'IMAGE_CLUE', 'TRUE_FALSE', 'TIP_SLIDE', 'TYPE_BLANK'] as const
  )[mixedRound % 6];
  const curMixedSentence = sentenceQueue[mixedRound % sentenceQueue.length];
  const curMixedCloze = clozeQueue[mixedRound % clozeQueue.length];
  const curMixedMatch = matchQueue[mixedRound % matchQueue.length];
  const curMixedPool = useMemo(() => shuffleTokens(curMixedSentence.tokens), [curMixedSentence]);
  const curMixedClozeOpts = useMemo(() => shuffleWithRng(curMixedCloze.options), [curMixedCloze]);
  const curSceneMedia = STUDIO_MEDIA_PRESETS[mixedRound % STUDIO_MEDIA_PRESETS.length];
  const curSceneOpts = useMemo(() => {
    const distractors = shuffleWithRng(
      STUDIO_MEDIA_PRESETS.filter((p) => p.id !== curSceneMedia.id).map((p) => p.label)
    ).slice(0, 3);
    return shuffleWithRng([curSceneMedia.label, ...distractors]);
  }, [curSceneMedia]);

  const builtSentence = pickedIndices.map((i) => initialPool[i]).join(' ');

  const reshuffleAllPuzzles = () => {
    sfx.playClick();
    setSentenceQueue(
      shuffleAvoidingFirst(SENTENCE_PUZZLES, curSentence?.tokens.join(' '), (p) => p.tokens.join(' '))
    );
    setMatchQueue(shuffleAvoidingFirst(MATCH_PUZZLE_SETS, curMatch?.title, (m) => m.title));
    setClozeQueue(
      shuffleAvoidingFirst(
        CLOZE_PUZZLES,
        curCloze?.answer || curCloze?.correctWord,
        (c) => c.answer || c.correctWord || ''
      )
    );
    setSentIdx(0);
    setPickedIndices([]);
    setSentenceSolved(false);
    setMatchIdx(0);
    setMatchedPairs([]);
    setSelLeft(null);
    setClozeIdx(0);
    setClozePick(null);
    setMixedRound(0);
    setMixedDone(false);
    setMixedTyped('');
    setMixedSelectedChoice(null);
    setMixedPickedIndices([]);
  };

  return (
    <div className="stack-lg" data-testid="puzzles-view">
      <div className="row-between row-wrap">
        <div className="stack-xs" style={{ gap: 2 }}>
          <h1 className="display-title" style={{ margin: 0 }}>
            {tr('🧩 Word Forge Puzzles', '🧩 ألغاز تركيب الكلمات')}
          </h1>
          <span className="small muted">
            {tr(
              'Freshly shuffled sentences, collocations & blanks every session',
              'جمل وتراكيب وفراغات مخلوطة وجديدة بكل جلسة'
            )}
          </span>
        </div>
        <div className="row-wrap">
          <button
            type="button"
            className="btn btn-soft btn-sm"
            onClick={reshuffleAllPuzzles}
            data-testid="shuffle-puzzles-btn"
          >
            {tr('🎲 Shuffle Puzzles', '🎲 خلط الألغاز')}
          </button>
          <button type="button" className="btn btn-outline btn-sm" onClick={() => navigate('home')}>
            {tr('← Home', '← الرئيسية')}
          </button>
        </div>
      </div>

      <div className="scroll-x">
        <button
          type="button"
          className={`chip ${tab === 'MIXED' ? 'selected' : ''}`}
          data-testid="puzzle-tab-mixed"
          onClick={() => {
            sfx.playClick();
            setTab('MIXED');
          }}
        >
          {tr('🎭 Mixed Forge (All Types)', '🎭 خلط منوّع (كل الأنواع)')}
        </button>
        <button
          type="button"
          className={`chip ${tab === 'SENTENCE' ? 'selected' : ''}`}
          onClick={() => {
            sfx.playClick();
            setTab('SENTENCE');
          }}
        >
          {tr(`🧱 Sentence Builder (${SENTENCE_PUZZLES.length})`, `🧱 تركيب الجمل (${SENTENCE_PUZZLES.length})`)}
        </button>
        <button
          type="button"
          className={`chip ${tab === 'MATCH' ? 'selected' : ''}`}
          onClick={() => {
            sfx.playClick();
            setTab('MATCH');
          }}
        >
          {tr(`🔗 Pair Match (${MATCH_PUZZLE_SETS.length})`, `🔗 وصل الثنائيات (${MATCH_PUZZLE_SETS.length})`)}
        </button>
        <button
          type="button"
          className={`chip ${tab === 'CLOZE' ? 'selected' : ''}`}
          onClick={() => {
            sfx.playClick();
            setTab('CLOZE');
          }}
        >
          {tr(`✏️ Cloze Fill (${CLOZE_PUZZLES.length})`, `✏️ كمّل الفراغ (${CLOZE_PUZZLES.length})`)}
        </button>
      </div>

      {tab === 'MIXED' ? (() => {
        const completeMixedChallenge = (correct: boolean, titleLabel: string, explanationText: string, expectedAns: string, userAns: string) => {
          setMixedDone(true);
          if (correct) {
            sfx.playSuccess();
            const nextStreak = mixedStreak + 1;
            const pts = 80 + Math.min(nextStreak, 5) * 15;
            setMixedStreak(nextStreak);
            setMixedScore((s) => s + pts);
            triggerConfetti({
              variant: nextStreak >= 3 ? 'streak' : 'victory',
              title: nextStreak >= 3 ? `${nextStreak}x Puzzle Streak!` : 'Word Puzzle Solved!',
              arTitle: nextStreak >= 3 ? `سلسلة ${nextStreak} ألغاز صح!` : 'حلّيت اللغز بنجاح!',
              subtitle: titleLabel,
              xp: 30,
            });
            void awardActivity({
              activityType: ActivityType.PUZZLE,
              title: `Mixed Forge · ${titleLabel}`,
              cefrLevel: curMixedSentence.cefrLevel,
              score: pts,
              xpDelta: 30,
              wordsPracticed: 2,
            });
            toast(tr(`Solved! +${pts} pts (+30 XP)`, `حلّيتها! +${pts} نقطة (+30 XP)`), 'info');
          } else {
            sfx.playError();
            setMixedStreak(0);
            recordMistake({
              source: 'PUZZLE',
              prompt: `Mixed Forge (${titleLabel})`,
              correctAnswer: expectedAns,
              userAnswer: userAns || '(blank)',
              explanation: explanationText,
              cefrLevel: String(curMixedCloze.cefrLevel),
            });
            toast(
              tr(`Not quite — correct answer: ${expectedAns}`, `مو تماماً — الجواب الصح: ${expectedAns}`),
              'error'
            );
          }
        };

        const advanceMixedRound = () => {
          sfx.playClick();
          setMixedRound((r) => r + 1);
          setMixedDone(false);
          setMixedTyped('');
          setMixedSelectedChoice(null);
          setMixedPickedIndices([]);
        };

        const tfPair = curMixedMatch.pairs[0] || { left: 'figure', right: 'out' };
        const tfAlt = curMixedMatch.pairs[1] || { left: 'break', right: 'down' };
        const tfShowValid = mixedRound % 2 === 0;
        const tfShownRight = tfShowValid ? tfPair.right : tfAlt.right;
        const clozeTarget = curMixedCloze.answer || curMixedCloze.correctWord || '';

        const mixedKindLabel =
          curMixedKind === 'SENTENCE'
            ? tr('🧱 Sentence Order', '🧱 ترتيب الجملة')
            : curMixedKind === 'CLOZE_CHOICE'
            ? tr('✏️ Cloze 4-Choice', '✏️ فراغ بـ 4 خيارات')
            : curMixedKind === 'IMAGE_CLUE'
            ? tr('🖼️ Visual Scene Match', '🖼️ مطابقة الصورة')
            : curMixedKind === 'TRUE_FALSE'
            ? tr('✓✕ Collocation True/False', '✓✕ صح ولا غلط للتراكيب')
            : curMixedKind === 'TIP_SLIDE'
            ? tr('🎞️ Bilingual Strategy Slide', '🎞️ شريحة خطّة سريعة')
            : tr('⌨️ Type Missing Word', '⌨️ اكتب الكلمة الناقصة');

        return (
          <section className="card stack-md" data-testid="puzzle-mixed-panel">
            <div className="row-between row-wrap">
              <div className="row-wrap">
                <span className="badge-pill card-soft-primary mono">
                  {tr(`Round #${mixedRound + 1}`, `جولة #${mixedRound + 1}`)}
                </span>
                <span className="badge-pill badge-indigo">{mixedKindLabel}</span>
              </div>
              <div className="row-wrap">
                <span className="badge-pill card-soft-mint mono">
                  {tr(`Score: ${mixedScore}`, `النقاط: ${mixedScore}`)}
                </span>
                {mixedStreak >= 2 ? (
                  <span className="badge-pill card-soft-amber">🔥 {mixedStreak}x</span>
                ) : null}
              </div>
            </div>

            {curMixedKind === 'SENTENCE' ? (
              <div className="stack-md">
                <p className="small muted" style={{ margin: 0 }}>
                  {tr('Hint:', 'تلميح:')}{' '}
                  {curMixedSentence.hint || curMixedSentence.promptHint || tr('Arrange the words naturally', 'رتّب الكلمات بالترتيب الصح')}
                </p>
                <div className="card card-soft-primary row-wrap" dir="ltr" style={{ minHeight: 62, alignItems: 'center' }}>
                  {mixedPickedIndices.length === 0 ? (
                    <span className="small muted" dir={isArabic ? 'rtl' : 'ltr'}>
                      {tr('Tap tiles below in order...', 'اكبس عالكلمات تحت بالترتيب...')}
                    </span>
                  ) : (
                    mixedPickedIndices.map((poolIdx, pos) => (
                      <button
                        key={`${poolIdx}_${pos}`}
                        type="button"
                        disabled={mixedDone}
                        className="chip selected"
                        onClick={() => setMixedPickedIndices((prev) => prev.filter((_, p) => p !== pos))}
                      >
                        {curMixedPool[poolIdx]}
                      </button>
                    ))
                  )}
                </div>
                <div className="row-wrap" dir="ltr">
                  {curMixedPool.map((tok, i) => {
                    const used = mixedPickedIndices.includes(i);
                    return (
                      <button
                        key={`${tok}_${i}`}
                        type="button"
                        disabled={used || mixedDone}
                        className="btn btn-outline btn-sm"
                        style={{ opacity: used ? 0.35 : 1 }}
                        onClick={() => {
                          sfx.playPop();
                          setMixedPickedIndices((prev) => [...prev, i]);
                        }}
                      >
                        {tok}
                      </button>
                    );
                  })}
                </div>
                {!mixedDone ? (
                  <div className="row-between">
                    <button type="button" className="btn btn-outline btn-sm" onClick={() => setMixedPickedIndices([])}>
                      {tr('Reset', 'مسح')}
                    </button>
                    <button
                      type="button"
                      className="btn btn-primary"
                      disabled={mixedPickedIndices.length === 0}
                      onClick={() => {
                        const built = mixedPickedIndices.map((i) => curMixedPool[i]).join(' ');
                        const expected = curMixedSentence.tokens.join(' ');
                        completeMixedChallenge(
                          normalizeAnswerText(built) === normalizeAnswerText(expected),
                          'Sentence Order',
                          curMixedSentence.explanation || 'Check natural word order.',
                          expected,
                          built
                        );
                      }}
                    >
                      {tr('Check Sentence', 'تأكّد من الجملة')}
                    </button>
                  </div>
                ) : null}
              </div>
            ) : curMixedKind === 'CLOZE_CHOICE' ? (
              <div className="stack-md">
                <div className="card card-soft-primary ltr-text" dir="ltr" style={{ fontSize: '1.12rem', lineHeight: 1.6 }}>
                  {curMixedCloze.before || curMixedCloze.beforeBlank || ''}{' '}
                  <strong style={{ color: 'var(--primary)', textDecoration: 'underline' }}>
                    {mixedSelectedChoice || '_____'}
                  </strong>{' '}
                  {curMixedCloze.after || curMixedCloze.afterBlank || ''}
                </div>
                <div className="grid-2" dir="ltr">
                  {curMixedClozeOpts.map((opt, idx) => (
                    <button
                      key={`mcloze-${mixedRound}-${idx}`}
                      type="button"
                      disabled={mixedDone}
                      className={`btn btn-outline ${
                        mixedDone ? (opt === clozeTarget ? 'card-soft-mint' : mixedSelectedChoice === opt ? 'card-soft-secondary' : '') : ''
                      }`}
                      onClick={() => {
                        setMixedSelectedChoice(opt);
                        completeMixedChallenge(
                          opt === clozeTarget,
                          'Cloze Fill',
                          curMixedCloze.explanation || '',
                          clozeTarget,
                          opt
                        );
                      }}
                    >
                      {opt}
                    </button>
                  ))}
                </div>
              </div>
            ) : curMixedKind === 'IMAGE_CLUE' ? (
              <div className="stack-md">
                <div className="quiz-media-banner" data-testid="puzzle-image-banner">
                  <img
                    src={sanitizeMediaUrl(curSceneMedia.url)}
                    alt={curSceneMedia.label}
                    className="quiz-media-img"
                  />
                  <div className="quiz-media-caption bilingual-pair" style={{ gap: 2 }}>
                    <span className="ltr-text">{curSceneMedia.sceneHint}</span>
                    <span dir="rtl" className="arabic-text">
                      {curSceneMedia.arHint}
                    </span>
                  </div>
                </div>
                <p className="small muted" style={{ margin: 0 }}>
                  {tr(
                    'Which LingoClub visual scene matches the picture & clue above?',
                    'أي مشهد من استوديو LingoClub بطابق الصورة والتلميح فوق؟'
                  )}
                </p>
                <div className="grid-2">
                  {curSceneOpts.map((opt, idx) => (
                    <button
                      key={`mimg-${mixedRound}-${idx}`}
                      type="button"
                      disabled={mixedDone}
                      className={`btn btn-outline ${
                        mixedDone
                          ? opt === curSceneMedia.label
                            ? 'card-soft-mint'
                            : mixedSelectedChoice === opt
                            ? 'card-soft-secondary'
                            : ''
                          : ''
                      }`}
                      onClick={() => {
                        setMixedSelectedChoice(opt);
                        completeMixedChallenge(
                          opt === curSceneMedia.label,
                          'Visual Scene Match',
                          curSceneMedia.sceneHint,
                          curSceneMedia.label,
                          opt
                        );
                      }}
                    >
                      {opt}
                    </button>
                  ))}
                </div>
              </div>
            ) : curMixedKind === 'TIP_SLIDE' ? (
              <div className="quiz-slide-stage" data-testid="puzzle-tip-slide">
                <div className="row-between row-wrap">
                  <span className="badge-pill badge-indigo">
                    {tr('🎞️ Vocabulary Coaching Slide', '🎞️ شريحة تدريب المفردات')}
                  </span>
                  <span className="badge-pill card-soft-mint">
                    {tr('Zero Penalty · +40 pts', 'بدون خصم · +40 نقطة')}
                  </span>
                </div>
                <h2 className="card-title" style={{ margin: 0 }}>
                  {curMixedMatch.title}
                </h2>
                <p className="small muted" style={{ margin: 0 }}>
                  {curMixedMatch.teachingTip || tr('Master natural English collocations by pairing verbs with exact nouns.', 'اتقن التراكيب الإنجليزية الطبيعية بربط الأفعال بالأسماء المناسبة.')}
                </p>
                <ul className="quiz-slide-bullets" dir="ltr">
                  {curMixedMatch.pairs.slice(0, 3).map((pair) => (
                    <li key={pair.left}>
                      <strong>{pair.left}</strong> + <strong>{pair.right}</strong>
                    </li>
                  ))}
                </ul>
                <div className="row-between row-wrap">
                  <span className="xs muted">
                    {tr('Study these pairings — ready for the next challenge?', 'تأمّل هاي التراكيب — جاهز للتحدّي الجاي؟')}
                  </span>
                  <button
                    type="button"
                    className="btn btn-primary"
                    data-testid="puzzle-slide-continue-btn"
                    onClick={() => {
                      sfx.playReveal();
                      setMixedScore((s) => s + 40);
                      void awardActivity({
                        activityType: ActivityType.PUZZLE,
                        title: `Mixed Forge · Slide Study`,
                        cefrLevel: curMixedMatch.cefrLevel,
                        score: 40,
                        xpDelta: 15,
                        wordsPracticed: 3,
                      });
                      toast(tr('Slide reviewed! +40 pts (+15 XP)', 'تمّت مراجعة الشريحة! +40 نقطة (+15 XP)'), 'info');
                      advanceMixedRound();
                    }}
                  >
                    {tr('👍 Got It · Next Challenge →', '👍 تمام · التحدّي اللي بعده →')}
                  </button>
                </div>
              </div>
            ) : curMixedKind === 'TRUE_FALSE' ? (
              <div className="stack-md">
                <div className="card card-soft-primary stack-xs">
                  <span className="xs muted">{curMixedMatch.title}</span>
                  <h2 className="card-title" style={{ margin: 0 }}>
                    {tr(
                      `True or False: "${tfPair.left}" naturally pairs with "${tfShownRight}"`,
                      `صح ولا غلط: الكلمة «${tfPair.left}» بتركب طبيعي مع «${tfShownRight}»؟`
                    )}
                  </h2>
                </div>
                <div className="grid-2">
                  {[
                    { label: tr('✓ True', '✓ صح'), val: true },
                    { label: tr('✕ False', '✕ غلط'), val: false },
                  ].map((c) => (
                    <button
                      key={c.label}
                      type="button"
                      disabled={mixedDone}
                      className="btn btn-outline"
                      style={{ minHeight: 54, fontWeight: 800 }}
                      onClick={() => {
                        setMixedSelectedChoice(c.label);
                        completeMixedChallenge(
                          c.val === tfShowValid,
                          'Collocation Check',
                          curMixedMatch.teachingTip || `"${tfPair.left}" pairs with "${tfPair.right}".`,
                          tfShowValid ? tr('True', 'صح') : tr('False', 'غلط'),
                          c.label
                        );
                      }}
                    >
                      {c.label}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="stack-md">
                <div className="card card-soft-primary ltr-text" dir="ltr" style={{ fontSize: '1.12rem', lineHeight: 1.6 }}>
                  {curMixedCloze.before || curMixedCloze.beforeBlank || ''}{' '}
                  <strong style={{ color: 'var(--primary)', textDecoration: 'underline' }}>
                    {mixedDone
                      ? clozeTarget
                      : `(${clozeTarget[0]}___ · ${clozeTarget.length} ${tr('chars', 'أحرف')})`}
                  </strong>{' '}
                  {curMixedCloze.after || curMixedCloze.afterBlank || ''}
                </div>
                <form
                  className="row"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (mixedDone || !mixedTyped.trim()) return;
                    completeMixedChallenge(
                      normalizeAnswerText(mixedTyped) === normalizeAnswerText(clozeTarget),
                      'Type Missing Word',
                      curMixedCloze.explanation || '',
                      clozeTarget,
                      mixedTyped
                    );
                  }}
                >
                  <input
                    type="text"
                    dir="ltr"
                    className="field flex-1"
                    disabled={mixedDone}
                    value={mixedTyped}
                    onChange={(e) => setMixedTyped(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.nativeEvent.isComposing && e.key === 'Enter') e.preventDefault();
                    }}
                    placeholder={tr(
                      `Type the ${clozeTarget.length}-letter word...`,
                      `اكتب الكلمة يلي من ${clozeTarget.length} حروف...`
                    )}
                    aria-label={tr('Type missing cloze word', 'اكتب الكلمة الناقصة')}
                  />
                  <button type="submit" className="btn btn-primary" disabled={mixedDone || !mixedTyped.trim()}>
                    {tr('Check', 'تأكّد')}
                  </button>
                </form>
              </div>
            )}

            {mixedDone && curMixedKind !== 'TIP_SLIDE' ? (
              <div className="row-between row-wrap">
                <span className="small muted">
                  {curMixedKind === 'SENTENCE'
                    ? curMixedSentence.explanation
                    : curMixedKind === 'TRUE_FALSE'
                    ? curMixedMatch.teachingTip
                    : curMixedKind === 'IMAGE_CLUE'
                    ? isArabic
                      ? curSceneMedia.arHint
                      : curSceneMedia.sceneHint
                    : curMixedCloze.explanation}
                </span>
                <button type="button" className="btn btn-primary" onClick={advanceMixedRound}>
                  {tr('Next Mixed Challenge →', 'التحدّي اللي بعده →')}
                </button>
              </div>
            ) : null}
          </section>
        );
      })() : null}

      {tab === 'SENTENCE' ? (
        <section className="card stack-md">
          <div className="row-between">
            <span className="badge-pill card-soft-primary">
              {tr('Puzzle', 'لغز')} {(sentIdx % sentenceQueue.length) + 1}/{sentenceQueue.length}
            </span>
            <CefrBadge level={curSentence.cefrLevel} />
          </div>
          <p className="small muted" style={{ margin: 0 }}>
            {tr('Hint:', 'تلميح:')}{' '}
            {curSentence.hint || curSentence.promptHint || tr('Arrange the words in natural English order', 'رتّب الكلمات بالترتيب الإنجليزي الطبيعي')}
          </p>

          <div
            dir="ltr"
            className={`card ${sentenceSolved ? 'card-soft-mint' : 'card-soft-primary'}`}
            style={{ minHeight: 72, display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}
          >
            {pickedIndices.length === 0 ? (
              <span className="small muted" dir={isArabic ? 'rtl' : 'ltr'}>
                {tr('Tap word tiles below to assemble the sentence...', 'اكبس عالكلمات تحت لتكوّن الجملة...')}
              </span>
            ) : (
              pickedIndices.map((poolIdx, pos) => (
                <button
                  key={`${poolIdx}_${pos}`}
                  type="button"
                  className="chip selected"
                  onClick={() => {
                    if (sentenceSolved) return;
                    sfx.playClick();
                    setPickedIndices((prev) => prev.filter((_, p) => p !== pos));
                  }}
                >
                  {initialPool[poolIdx]}
                </button>
              ))
            )}
          </div>

          <div className="row-wrap" dir="ltr">
            {initialPool.map((tok, i) => {
              const used = pickedIndices.includes(i);
              return (
                <button
                  key={`${tok}_${i}`}
                  type="button"
                  disabled={used || sentenceSolved}
                  className="btn btn-outline btn-sm"
                  style={{ opacity: used ? 0.35 : 1 }}
                  onClick={() => {
                    sfx.playPop();
                    setPickedIndices((prev) => [...prev, i]);
                  }}
                >
                  {tok}
                </button>
              );
            })}
          </div>

          {sentenceSolved && curSentence.explanation ? (
            <div className="card card-soft-mint small">{curSentence.explanation}</div>
          ) : null}

          <div className="row-between row-wrap">
            <button
              type="button"
              className="btn btn-outline"
              onClick={() => {
                setPickedIndices([]);
                setSentenceSolved(false);
              }}
            >
              {tr('Reset', 'مسح')}
            </button>
            {!sentenceSolved ? (
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  const target = curSentence.tokens.join(' ');
                  if (builtSentence.trim() === target.trim()) {
                    sfx.playSuccess();
                    triggerConfetti();
                    setSentenceSolved(true);
                    void awardActivity({
                      activityType: ActivityType.PUZZLE,
                      title: 'Word Forge · Sentence Builder',
                      cefrLevel: curSentence.cefrLevel,
                      score: 85,
                      xpDelta: 30,
                      wordsPracticed: curSentence.tokens.length,
                    });
                    toast(tr('Spot on! +30 XP', 'برافو! +30 XP'), 'info');
                  } else {
                    sfx.playError();
                    recordMistake({
                      source: 'PUZZLE',
                      prompt: curSentence.hint || curSentence.promptHint || 'Sentence order puzzle',
                      correctAnswer: target,
                      userAnswer: builtSentence || '(empty)',
                      explanation: curSentence.explanation || 'Arrange the tokens in natural English order.',
                      cefrLevel: String(curSentence.cefrLevel),
                    });
                    toast(
                      tr(
                        'Word order is not quite right yet — tap any placed tile to remove it.',
                        'ترتيب الكلمات لسّا مو صح تمام — اكبس على أي كلمة فوق لتشيلها.'
                      ),
                      'error'
                    );
                  }
                }}
              >
                {tr('Check Order', 'تأكّد من الترتيب')}
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  setSentIdx((i) => i + 1);
                  setPickedIndices([]);
                  setSentenceSolved(false);
                }}
              >
                {tr('Next Puzzle →', 'اللغز الجاي →')}
              </button>
            )}
          </div>
        </section>
      ) : null}

      {tab === 'MATCH' ? (
        <section className="card stack-md">
          <div className="row-between">
            <h2 className="card-title" style={{ margin: 0 }}>
              {curMatch.title}
            </h2>
            <CefrBadge level={curMatch.cefrLevel} />
          </div>
          {curMatch.teachingTip ? <p className="xs muted">{curMatch.teachingTip}</p> : null}
          <div className="grid-2" dir="ltr">
            <div className="stack-xs">
              {shuffledLeft.map((p) => {
                const done = matchedPairs.includes(p.left);
                return (
                  <button
                    key={p.left}
                    type="button"
                    disabled={done}
                    className={`btn btn-outline ${selLeft === p.left ? 'chip selected' : ''} ${
                      done ? 'card-soft-mint' : ''
                    }`}
                    onClick={() => {
                      sfx.playClick();
                      setSelLeft(p.left);
                    }}
                  >
                    {done ? '✅ ' : ''}
                    {p.left}
                  </button>
                );
              })}
            </div>
            <div className="stack-xs">
              {shuffledRight.map((rightText) => {
                const owning = curMatch.pairs.find((p) => p.right === rightText);
                const done = owning ? matchedPairs.includes(owning.left) : false;
                return (
                  <button
                    key={rightText}
                    type="button"
                    disabled={done}
                    className={`btn btn-outline ${done ? 'card-soft-mint' : ''}`}
                    onClick={() => {
                      if (!selLeft) {
                        toast(tr('Select a left-column starter first.', 'اختر كلمة من العمود الأوّل بالأوّل.'), 'info');
                        return;
                      }
                      const matchObj = curMatch.pairs.find((p) => p.left === selLeft);
                      if (matchObj && matchObj.right === rightText) {
                        sfx.playSuccess();
                        const next = [...matchedPairs, matchObj.left];
                        setMatchedPairs(next);
                        setSelLeft(null);
                        if (next.length === curMatch.pairs.length) {
                          triggerConfetti();
                          void awardActivity({
                            activityType: ActivityType.PUZZLE,
                            title: `Pair Match · ${curMatch.title}`,
                            cefrLevel: curMatch.cefrLevel,
                            score: 120,
                            xpDelta: 40,
                            wordsPracticed: curMatch.pairs.length,
                          });
                          toast(tr('All pairs matched! +40 XP', 'كل الثنائيات تطابقت! +40 XP'), 'info');
                        }
                      } else {
                        sfx.playError();
                        if (matchObj) {
                          recordMistake({
                            source: 'PUZZLE',
                            prompt: `Pair Match: ${curMatch.title} — ${matchObj.left}`,
                            correctAnswer: matchObj.right,
                            userAnswer: rightText,
                            explanation: curMatch.teachingTip,
                            cefrLevel: String(curMatch.cefrLevel),
                          });
                        }
                        setSelLeft(null);
                        toast(tr('Not a pair — try another combo!', 'ما طابقوا — جرّب كلمة تانية!'), 'error');
                      }
                    }}
                  >
                    {rightText}
                  </button>
                );
              })}
            </div>
          </div>
          <div className="row-between">
            <span className="small muted">
              {tr('Matched', 'تطابق')} {matchedPairs.length}/{curMatch.pairs.length}
            </span>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => {
                setMatchIdx((i) => i + 1);
                setMatchedPairs([]);
                setSelLeft(null);
              }}
            >
              {tr('Next Set →', 'المجموعة التالية →')}
            </button>
          </div>
        </section>
      ) : null}

      {tab === 'CLOZE' ? (
        <section className="card stack-md">
          <div className="row-between">
            <span className="badge-pill card-soft-primary">
              {tr('Cloze', 'فراغ')} {(clozeIdx % clozeQueue.length) + 1}/{clozeQueue.length}
            </span>
            <CefrBadge level={curCloze.cefrLevel} />
          </div>
          <div className="card card-soft-primary ltr-text" dir="ltr" style={{ fontSize: '1.15rem', lineHeight: 1.65 }}>
            {curCloze.before || curCloze.beforeBlank || ''}{' '}
            <strong style={{ color: 'var(--primary)', textDecoration: 'underline' }}>
              {clozePick || '_____'}
            </strong>{' '}
            {curCloze.after || curCloze.afterBlank || ''}
          </div>
          <div className="grid-2" dir="ltr" key={`cloze-grid-${clozeIdx}`}>
            {shuffledClozeOpts.map((opt, idx) => {
              const target = curCloze.answer || curCloze.correctWord || '';
              const chosen = clozePick === opt;
              return (
                <button
                  key={`cloze-${clozeIdx}-${idx}`}
                  type="button"
                  disabled={Boolean(clozePick)}
                  className={`btn btn-outline ${
                    clozePick ? (opt === target ? 'card-soft-mint' : chosen ? 'card-soft-secondary' : '') : ''
                  }`}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    setClozePick(opt);
                    if (opt === target) {
                      sfx.playSuccess();
                      void awardActivity({
                        activityType: ActivityType.PUZZLE,
                        title: 'Word Forge · Cloze Fill',
                        cefrLevel: curCloze.cefrLevel,
                        score: 70,
                        xpDelta: 25,
                        wordsPracticed: 1,
                      });
                    } else {
                      sfx.playError();
                      recordMistake({
                        source: 'PUZZLE',
                        prompt: `${curCloze.before || curCloze.beforeBlank || ''} _____ ${curCloze.after || curCloze.afterBlank || ''}`,
                        correctAnswer: target,
                        userAnswer: opt,
                        explanation: curCloze.explanation,
                        cefrLevel: String(curCloze.cefrLevel),
                      });
                    }
                  }}
                >
                  {opt}
                </button>
              );
            })}
          </div>
          {clozePick ? (
            <div className="row-between row-wrap">
              <span className="small muted">{curCloze.explanation}</span>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => {
                  setClozePick(null);
                  setClozeIdx((i) => i + 1);
                }}
              >
                {tr('Next Cloze →', 'السؤال اللي بعده →')}
              </button>
            </div>
          ) : null}
        </section>
      ) : null}
    </div>
  );
};
