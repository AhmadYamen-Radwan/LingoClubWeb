import React, { useEffect, useMemo, useState } from 'react';
import { ActivityType, GuessingPack, GuessingPrompt } from '../types';
import { useApp } from '../context/AppContext';
import { GUESSING_PACKS } from '../data/curatedContent';
import { CefrBadge } from '../components/CefrBadge';
import { RoundRecapCard } from '../components/RoundRecapCard';
import { hasArabicChars, resolveTextDirection } from '../utils/gameLogic';
import { ttsSpeaker } from '../services/speechMedia';
import {
  computeGuessingStreakBonus,
  computeRoundRecapStats,
  RecapReviewItem,
} from '../utils/gameRecap';
import { shuffleWithRng } from '../utils/randomization';

const TIMER_PRESETS = [45, 60, 90] as const;

interface GuessingOutcome {
  card: GuessingPrompt;
  status: 'GOT' | 'PASSED';
}

export const GuessingView: React.FC = () => {
  const {
    awardActivity,
    openTeamBuzzer,
    sfx,
    toast,
    triggerConfetti,
    navigate,
    isArabic,
    uiStrings,
  } = useApp();

  const [selectedPackId, setSelectedPackId] = useState(GUESSING_PACKS[0].id);
  const [roundDurationSec, setRoundDurationSec] = useState<number>(60);
  const [playing, setPlaying] = useState(false);
  const [roundCards, setRoundCards] = useState<GuessingPrompt[]>([]);
  const [isReplaySubset, setIsReplaySubset] = useState(false);
  const [cardIdx, setCardIdx] = useState(0);
  const [timeLeft, setTimeLeft] = useState(60);
  const [score, setScore] = useState(0);
  const [streak, setStreak] = useState(0);
  const [bestStreak, setBestStreak] = useState(0);
  const [outcomes, setOutcomes] = useState<GuessingOutcome[]>([]);
  const [showHint, setShowHint] = useState(false);
  const [finished, setFinished] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedRound, setSavedRound] = useState(false);

  const activePack: GuessingPack =
    GUESSING_PACKS.find((p) => p.id === selectedPackId) || GUESSING_PACKS[0];
  const deck = roundCards.length > 0 ? roundCards : activePack.cards || activePack.prompts || [];
  const curCard = deck[cardIdx % Math.max(1, deck.length)];

  const gotCount = useMemo(
    () => outcomes.filter((o) => o.status === 'GOT').length,
    [outcomes]
  );
  const passCount = useMemo(
    () => outcomes.filter((o) => o.status === 'PASSED').length,
    [outcomes]
  );

  const recapItems = useMemo<RecapReviewItem[]>(
    () =>
      outcomes.map((o, idx) => ({
        id: `${o.card.word}_${idx}`,
        label: o.card.word,
        detail: o.card.arabicHint || o.card.category,
        status: o.status === 'GOT' ? 'MASTERED' : 'PASSED',
        speakText: o.card.word,
      })),
    [outcomes]
  );

  const passedCards = useMemo(
    () => outcomes.filter((o) => o.status === 'PASSED').map((o) => o.card),
    [outcomes]
  );

  const xpEarned = Math.max(20, gotCount * 18 + bestStreak * 4);
  const recapStats = useMemo(
    () =>
      computeRoundRecapStats({
        score,
        correct: gotCount,
        total: Math.max(1, outcomes.length),
        bestStreak,
        xpEarned,
      }),
    [bestStreak, gotCount, outcomes.length, score, xpEarned]
  );

  useEffect(() => {
    if (!playing || finished) return;
    const id = window.setInterval(() => {
      setTimeLeft((t) => {
        if (t <= 1) return 0;
        if (t <= 5) sfx.playTick();
        return t - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [finished, playing, sfx]);

  useEffect(() => {
    if (!playing || finished || timeLeft > 0) return;
    setFinished(true);
    sfx.playFanfare();
    triggerConfetti();
  }, [finished, playing, sfx, timeLeft, triggerConfetti]);

  const startRound = (packId: string, customCards?: GuessingPrompt[], replayFlag = false) => {
    const pack = GUESSING_PACKS.find((p) => p.id === packId) || GUESSING_PACKS[0];
    const sourceCards = customCards && customCards.length > 0 ? customCards : pack.cards || pack.prompts || [];
    setSelectedPackId(packId);
    setRoundCards(shuffleWithRng(sourceCards));
    setIsReplaySubset(replayFlag);
    setPlaying(true);
    setCardIdx(0);
    setTimeLeft(roundDurationSec);
    setScore(0);
    setStreak(0);
    setBestStreak(0);
    setOutcomes([]);
    setShowHint(false);
    setFinished(false);
    setSaving(false);
    setSavedRound(false);
    sfx.playClick();
  };

  const persistRoundXp = async (): Promise<boolean> => {
    if (savedRound || outcomes.length === 0) return true;
    if (saving) return false;
    setSaving(true);
    try {
      const total = Math.max(1, gotCount + passCount);
      const acc = Math.round((gotCount / total) * 100);
      await awardActivity({
        activityType: ActivityType.GUESSING,
        title: `Taboo & Act · ${activePack.title}`,
        cefrLevel: activePack.cefrLevel,
        score,
        xpDelta: xpEarned,
        accuracyPct: acc,
        wordsPracticed: total,
      });
      setSavedRound(true);
      toast(
        isArabic
          ? `تم حفظ ${gotCount} كلمة! +${xpEarned} XP`
          : `Saved ${gotCount} guessed cards! +${xpEarned} XP`,
        'info'
      );
      return true;
    } finally {
      setSaving(false);
    }
  };

  const handleAction = (status: 'GOT' | 'PASSED') => {
    if (!curCard) return;
    setOutcomes((prev) => [...prev, { card: curCard, status }]);
    setShowHint(false);

    if (status === 'GOT') {
      const nextStreak = streak + 1;
      const bonus = computeGuessingStreakBonus(nextStreak);
      setStreak(nextStreak);
      setBestStreak((b) => Math.max(b, nextStreak));
      setScore((s) => s + 100 + bonus);
      sfx.playSuccess();
      if (bonus > 0) {
        toast(
          isArabic ? `سلسلة ${nextStreak}x! مكافأة +${bonus}` : `${nextStreak}x streak! +${bonus} bonus`,
          'info'
        );
      }
    } else {
      setStreak(0);
      sfx.playError();
    }

    if (isReplaySubset && cardIdx + 1 >= deck.length) {
      setFinished(true);
      sfx.playFanfare();
      triggerConfetti();
      return;
    }
    setCardIdx((i) => i + 1);
  };

  if (playing) {
    if (finished) {
      const uniquePassed = Array.from(new Map(passedCards.map((c) => [c.word, c])).values());
      return (
        <div className="stack-lg" data-testid="guessing-recap">
          <RoundRecapCard
            gameTitle={
              isArabic
                ? `تابو وتمثيل · ${activePack.title}`
                : `Taboo & Act · ${activePack.title}`
            }
            stats={recapStats}
            subtitle={
              isArabic
                ? `تم تخمين ${gotCount} بطاقة · تم تخطي ${passCount} بطاقة`
                : `Got It: ${gotCount} · Passed: ${passCount}`
            }
            items={recapItems}
            isArabic={isArabic}
            onSpeak={(txt) => void ttsSpeaker.speak(txt)}
            onCopySuccess={(msg) => toast(msg, 'info')}
            onReplayMissed={
              uniquePassed.length > 0
                ? async () => {
                    await persistRoundXp();
                    startRound(activePack.id, uniquePassed, true);
                  }
                : undefined
            }
            replayMissedLabel={
              isArabic
                ? `🔁 إعادة المتخطّاة (${uniquePassed.length})`
                : `🔁 Replay Passed (${uniquePassed.length})`
            }
            onPlayAgain={async () => {
              await persistRoundXp();
              startRound(activePack.id);
            }}
            playAgainLabel={isArabic ? '▶ جولة جديدة' : '▶ Save & Play Again'}
            onBack={async () => {
              await persistRoundXp();
              setPlaying(false);
              setFinished(false);
            }}
            backLabel={isArabic ? '← العودة للحزم' : '← Save & Back to Packs'}
            saving={saving}
            testId="guessing-recap-card"
          />
        </div>
      );
    }

    const forbidden = curCard?.tabooWords || curCard?.forbiddenWords || [];
    const streakBonusPreview = computeGuessingStreakBonus(streak + 1);

    return (
      <div className="stack-lg" data-testid="guessing-active" dir={isArabic ? 'rtl' : 'ltr'}>
        <div className="row-between row-wrap">
          <div className="row-wrap" style={{ gap: 8 }}>
            <span className="badge-pill card-soft-secondary mono" dir="ltr">
              ⏱ {timeLeft}s
            </span>
            <span className="badge-pill card-soft-primary mono" dir="ltr">
              {score.toLocaleString()} pts
            </span>
            {streak >= 2 ? (
              <span className="badge-pill card-soft-amber mono" dir="ltr">
                🔥 {streak}x
              </span>
            ) : null}
          </div>

          <span className={`small ${isArabic ? 'arabic-text' : ''}`} style={{ fontWeight: 800 }}>
            {isArabic
              ? `صحيح: ${gotCount} · تخطي: ${passCount}`
              : `Got It: ${gotCount} · Passed: ${passCount}`}
          </span>

          <div className="row" style={{ gap: 6 }}>
            <button
              type="button"
              className={`btn btn-soft btn-sm ${isArabic ? 'arabic-text' : ''}`}
              onClick={() =>
                openTeamBuzzer({
                  contextKey: 'guessing_party',
                  title: isArabic ? 'جرس تحدي الكلمات' : 'Party Word Buzzer',
                  prompt: isArabic
                    ? `صف كلمة "${curCard?.word}" دون قول الكلمات الممنوعة!`
                    : `Describe "${curCard?.word}" without using forbidden words!`,
                })
              }
            >
              {isArabic ? '🚨 الجرس' : '🚨 Buzzer'}
            </button>
            <button
              type="button"
              className={`btn btn-outline btn-sm ${isArabic ? 'arabic-text' : ''}`}
              onClick={() => {
                if (outcomes.length > 0) {
                  setFinished(true);
                  sfx.playFanfare();
                } else {
                  setPlaying(false);
                }
              }}
            >
              {outcomes.length > 0
                ? isArabic
                  ? '🏁 إنهاء وملخص'
                  : '🏁 End & Recap'
                : isArabic
                ? 'خروج'
                : 'Exit'}
            </button>
          </div>
        </div>

        <div className="progress-track" aria-hidden="true">
          <div
            className="progress-fill"
            style={{
              width: `${Math.max(4, Math.min(100, (timeLeft / Math.max(1, roundDurationSec)) * 100))}%`,
              background: timeLeft <= 10 ? 'var(--secondary)' : 'var(--primary)',
            }}
          />
        </div>

        {curCard ? (
          <div className="card stack-md" style={{ textAlign: 'center', padding: '26px 18px' }}>
            <div className="row-between">
              <span className="badge-pill card-soft-primary">
                {curCard.category || (isArabic ? 'بطاقة تحدٍ' : 'Party Card')}
              </span>
              <div className="row" style={{ gap: 6 }}>
                <button
                  type="button"
                  className="btn btn-soft btn-sm"
                  aria-label={isArabic ? `نطق ${curCard.word}` : `Speak ${curCard.word}`}
                  onClick={() => void ttsSpeaker.speak(curCard.word)}
                >
                  🔊
                </button>
                <CefrBadge level={activePack.cefrLevel} />
              </div>
            </div>

            <div className="display-title" dir="ltr" style={{ fontSize: '2.1rem' }}>
              {curCard.word}
            </div>

            {forbidden.length > 0 ? (
              <div className="card card-soft-secondary stack-xs">
                <span className={`xs ${isArabic ? 'arabic-text' : ''}`} style={{ fontWeight: 800 }}>
                  {isArabic ? 'كلمات ممنوعة (لا تقلها!)' : 'TABOO / DO NOT SAY'}
                </span>
                <div className="row-wrap" style={{ justifyContent: 'center' }}>
                  {forbidden.map((fw) => (
                    <span key={fw} className="badge-pill taboo-word-pill">
                      🚫 {fw}
                    </span>
                  ))}
                </div>
              </div>
            ) : null}

            <button
              type="button"
              className={`chip ${isArabic ? 'arabic-text' : ''}`}
              onClick={() => setShowHint((v) => !v)}
            >
              {showHint
                ? isArabic
                  ? 'إخفاء التلميح'
                  : 'Hide Clue Hint'
                : isArabic
                ? '💡 هل تحتاج تلميحاً؟'
                : '💡 Need a Clue Hint?'}
            </button>
            {showHint && (curCard.clueHint || curCard.arabicHint) ? (
              <div className="card card-soft-amber bilingual-pair" style={{ alignItems: 'center' }}>
                {curCard.clueHint ? (
                  <span
                    dir={resolveTextDirection(curCard.clueHint)}
                    className={`small ${hasArabicChars(curCard.clueHint) ? 'arabic-text' : 'ltr-text'}`}
                    style={{ textAlign: 'center' }}
                  >
                    {curCard.clueHint}
                  </span>
                ) : null}
                {curCard.arabicHint ? (
                  <span
                    dir="rtl"
                    className="small arabic-text"
                    style={{ textAlign: 'center', fontWeight: 700 }}
                  >
                    {curCard.arabicHint}
                  </span>
                ) : null}
              </div>
            ) : null}

            <div className="grid-2">
              <button
                type="button"
                className={`btn btn-outline btn-lg ${isArabic ? 'arabic-text' : ''}`}
                onClick={() => handleAction('PASSED')}
                data-testid="guessing-pass-btn"
              >
                {isArabic ? '⏭ تخطي' : '⏭ Pass'}
              </button>
              <button
                type="button"
                className={`btn btn-primary btn-lg ${isArabic ? 'arabic-text' : ''}`}
                onClick={() => handleAction('GOT')}
                data-testid="guessing-got-btn"
              >
                {isArabic ? '✓ صحيح!' : '✓ Got It!'}{' '}
                <bdi dir="ltr">(+{100 + streakBonusPreview})</bdi>
              </button>
            </div>
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <div className="stack-lg" data-testid="guessing-view" dir={isArabic ? 'rtl' : 'ltr'}>
      <div className="row-between row-wrap">
        <div className="stack-xs" style={{ gap: 2 }}>
          <h1 className={`display-title ${isArabic ? 'arabic-text' : ''}`} style={{ margin: 0 }}>
            {uiStrings.views.guessingTitle}
          </h1>
          <span className={`small muted ${isArabic ? 'arabic-text' : ''}`}>
            {uiStrings.views.guessingSubtitle}
          </span>
        </div>
        <button
          type="button"
          className={`btn btn-outline btn-sm ${isArabic ? 'arabic-text' : ''}`}
          onClick={() => navigate('home')}
        >
          {uiStrings.nav.backHomeBtn}
        </button>
      </div>

      {/* Timer preset strip */}
      <div className="card card-soft-primary row-between row-wrap" style={{ padding: '12px 16px' }}>
        <span className={`small ${isArabic ? 'arabic-text' : ''}`} style={{ fontWeight: 700 }}>
          {isArabic ? '⏱ مدة الجولة:' : '⏱ Round Timer:'}
        </span>
        <div className="row-wrap" style={{ gap: 8 }}>
          {TIMER_PRESETS.map((sec) => (
            <button
              key={sec}
              type="button"
              className={`chip ${roundDurationSec === sec ? 'selected' : ''}`}
              onClick={() => {
                sfx.playClick();
                setRoundDurationSec(sec);
              }}
              data-testid={`guessing-timer-${sec}`}
            >
              <bdi dir="ltr">{sec}s</bdi>
            </button>
          ))}
        </div>
      </div>

      <div className="grid-2">
        {GUESSING_PACKS.map((pack) => {
          const list = pack.cards || pack.prompts || [];
          return (
            <div key={pack.id} className="card stack-sm">
              <div className="row-between">
                <h2
                  className={`card-title ${hasArabicChars(pack.title) ? 'arabic-text' : ''}`}
                  dir={resolveTextDirection(pack.title)}
                  style={{ margin: 0 }}
                >
                  {pack.title}
                </h2>
                <CefrBadge level={pack.cefrLevel} />
              </div>
              <p className={`small muted ${isArabic ? 'arabic-text' : ''}`} style={{ margin: 0 }}>
                {pack.description || pack.modeLabel} ·{' '}
                {isArabic ? `${list.length} بطاقة` : `${list.length} cards`}
              </p>
              <button
                type="button"
                className={`btn btn-primary ${isArabic ? 'arabic-text' : ''}`}
                onClick={() => startRound(pack.id)}
                data-testid={`guessing-start-${pack.id}`}
              >
                {isArabic
                  ? `ابدأ جولة ${roundDurationSec} ثانية`
                  : `Start ${roundDurationSec}s Party Round`}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
};
