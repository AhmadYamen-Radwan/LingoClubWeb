import React, { useEffect, useState } from 'react';
import { ActivityType, GuessingPack, GuessingPrompt } from '../types';
import { useApp } from '../context/AppContext';
import { GUESSING_PACKS } from '../data/curatedContent';
import { CefrBadge } from '../components/CefrBadge';
import { STUDIO_MEDIA_PRESETS } from '../utils/constants';
import { hasArabicChars, resolveTextDirection } from '../utils/gameLogic';
import { shuffleWithRng } from '../utils/randomization';

const MIXED_PARTY_DECK_ID = 'mixed_party_shuffle';

const PARTY_ROUND_TWISTS = [
  { id: 'TABOO', badge: '🚫 Classic Taboo', rule: 'Describe naturally without saying any forbidden words!' },
  { id: 'CHARADES', badge: '🎭 Silent Act', rule: 'Act it out with gestures & expressions ONLY — zero speaking!' },
  { id: 'VISUAL_CLUE', badge: '🖼️ Visual Scene', rule: 'Connect your clue to the studio scene shown below — without banned words!' },
  { id: 'ONE_WORD', badge: '⚡ 1-Word Clue', rule: 'Give your team ONLY ONE single-word clue for this card!' },
  { id: 'SLIDE_TIP', badge: '🎞️ Pro Party Slide', rule: 'Quick Coaching Slide: Use the 2-step speed strategy below!' },
  { id: 'BILINGUAL', badge: '🌙 Bilingual Flip', rule: 'Describe in Arabic if card is English (or vice versa)!' },
] as const;

export const GuessingView: React.FC = () => {
  const { awardActivity, openTeamBuzzer, sfx, toast, triggerConfetti, navigate } = useApp();

  const [selectedPackId, setSelectedPackId] = useState(MIXED_PARTY_DECK_ID);
  const [mixedTwistsOn, setMixedTwistsOn] = useState(true);
  const [playing, setPlaying] = useState(false);
  const [cardIdx, setCardIdx] = useState(0);
  const [timeLeft, setTimeLeft] = useState(60);
  const [gotCount, setGotCount] = useState(0);
  const [passCount, setPassCount] = useState(0);
  const [showHint, setShowHint] = useState(false);
  const [finished, setFinished] = useState(false);
  const [saving, setSaving] = useState(false);
  const [shuffledMixedCards, setShuffledMixedCards] = useState<GuessingPrompt[]>(() =>
    shuffleWithRng(GUESSING_PACKS.flatMap((p) => p.cards || p.prompts || []))
  );

  const mixedPackObj: GuessingPack = {
    id: MIXED_PARTY_DECK_ID,
    title: '🎭 Mixed Party Shuffle (All Packs)',
    description: 'Every card rotates Taboo, Silent Act, Visual Scene, 1-Word Clue, Pro Slide, and Bilingual Flip.',
    cefrLevel: 'B1',
    modeLabel: 'Mixed Party',
    cards: shuffledMixedCards,
  };

  const activePack: GuessingPack =
    selectedPackId === MIXED_PARTY_DECK_ID
      ? mixedPackObj
      : GUESSING_PACKS.find((p) => p.id === selectedPackId) || GUESSING_PACKS[0];
  const cards: GuessingPrompt[] = activePack.cards || activePack.prompts || [];
  const curCard = cards[cardIdx % Math.max(1, cards.length)];
  const curTwist = mixedTwistsOn
    ? PARTY_ROUND_TWISTS[cardIdx % PARTY_ROUND_TWISTS.length]
    : PARTY_ROUND_TWISTS[0];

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

  const startRound = (packId: string) => {
    if (packId === MIXED_PARTY_DECK_ID) {
      setShuffledMixedCards(
        shuffleWithRng(GUESSING_PACKS.flatMap((p) => p.cards || p.prompts || []))
      );
    }
    setSelectedPackId(packId);
    setPlaying(true);
    setCardIdx(0);
    setTimeLeft(60);
    setGotCount(0);
    setPassCount(0);
    setShowHint(false);
    setFinished(false);
    setSaving(false);
    sfx.playClick();
  };

  const finishAndSave = async () => {
    if (saving) return;
    setSaving(true);
    try {
      const score = gotCount * 100;
      const total = Math.max(1, gotCount + passCount);
      const acc = Math.round((gotCount / total) * 100);
      await awardActivity({
        activityType: ActivityType.GUESSING,
        title: `Taboo & Act · ${activePack.title}`,
        cefrLevel: activePack.cefrLevel,
        score,
        xpDelta: Math.max(20, gotCount * 18),
        accuracyPct: acc,
        wordsPracticed: total,
      });
      toast(`Saved ${gotCount} guessed cards!`, 'info');
      setPlaying(false);
      setFinished(false);
    } finally {
      setSaving(false);
    }
  };

  if (playing) {
    if (finished) {
      return (
        <div className="card card-soft-mint stack-md" style={{ textAlign: 'center', padding: 28 }}>
          <h1 className="display-title">🎉 Time&apos;s Up!</h1>
          <div className="display-title mono">{gotCount * 100} pts</div>
          <p className="small muted">
            Got It: {gotCount} · Passed: {passCount}
          </p>
          <div className="row-between row-wrap">
            <button
              type="button"
              className="btn btn-outline"
              disabled={saving}
              onClick={() => {
                if (gotCount > 0) {
                  void finishAndSave();
                } else {
                  setPlaying(false);
                  setFinished(false);
                }
              }}
            >
              Back to Packs
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={saving}
              onClick={() => void finishAndSave()}
            >
              {saving ? 'Saving...' : 'Save XP & Continue'}
            </button>
          </div>
        </div>
      );
    }

    const forbidden = curCard?.tabooWords || curCard?.forbiddenWords || [];
    const sceneMedia = STUDIO_MEDIA_PRESETS[cardIdx % STUDIO_MEDIA_PRESETS.length];

    return (
      <div className="stack-lg" data-testid="guessing-active">
        <div className="row-between row-wrap">
          <span className="badge-pill card-soft-secondary mono">⏱ {timeLeft}s</span>
          <span className="mono" style={{ fontWeight: 800 }}>
            Got It: {gotCount} · Passed: {passCount}
          </span>
          <div className="row">
            <button
              type="button"
              className="btn btn-soft btn-sm"
              onClick={() =>
                openTeamBuzzer({
                  contextKey: 'guessing_party',
                  title: 'Party Word Buzzer',
                  prompt: `Describe "${curCard?.word}" without using forbidden words!`,
                })
              }
            >
              🚨 Buzzer
            </button>
            <button type="button" className="btn btn-outline btn-sm" onClick={() => setPlaying(false)}>
              Exit
            </button>
          </div>
        </div>

        {curCard ? (
          <div className="card stack-md" style={{ textAlign: 'center', padding: '26px 18px' }}>
            <div className="row-between row-wrap">
              <div className="row-wrap">
                <span className="badge-pill card-soft-primary">{curCard.category || 'Party Card'}</span>
                <span className="badge-pill badge-indigo">{curTwist.badge}</span>
              </div>
              <CefrBadge level={activePack.cefrLevel} />
            </div>

            <div className="card card-soft-amber" style={{ padding: '8px 12px' }}>
              <span className="xs bold">{curTwist.rule}</span>
            </div>

            {curTwist.id === 'VISUAL_CLUE' ? (
              <div
                className="arcade-media-banner"
                style={{ textAlign: 'start' }}
                data-testid="guessing-visual-banner"
              >
                <img src={sceneMedia.url} alt={sceneMedia.label} className="arcade-media-thumb" />
                <div className="stack-xs" style={{ gap: 2 }}>
                  <strong className="small">🖼️ {sceneMedia.label}</strong>
                  <span className="xs muted">{sceneMedia.sceneHint}</span>
                </div>
              </div>
            ) : null}

            {curTwist.id === 'SLIDE_TIP' ? (
              <div
                className="quiz-slide-stage"
                style={{ padding: 12, textAlign: 'start' }}
                data-testid="guessing-slide-tip"
              >
                <div className="row-between row-wrap">
                  <span className="badge-pill badge-indigo">🎞️ Speed Clue Slide</span>
                  <span className="xs muted">Zero Taboo Slips</span>
                </div>
                <strong className="small">2-Step Party Clue Formula</strong>
                <ul className="quiz-slide-bullets">
                  <li>Lead with the broad category (place, action, object, or feeling).</li>
                  <li>Combine one synonym or opposite with a quick gesture!</li>
                </ul>
              </div>
            ) : null}

            <div className="display-title" style={{ fontSize: '2.1rem' }}>
              {curCard.word}
            </div>

            {forbidden.length > 0 ? (
              <div className="card card-soft-secondary stack-xs">
                <span className="xs" style={{ fontWeight: 800 }}>
                  TABOO / DO NOT SAY
                </span>
                <div className="row-wrap" style={{ justifyContent: 'center' }}>
                  {forbidden.map((fw) => (
                    <span key={fw} className="badge-pill" style={{ background: '#FFFFFF', color: '#881337' }}>
                      🚫 {fw}
                    </span>
                  ))}
                </div>
              </div>
            ) : null}

            <button type="button" className="chip" onClick={() => setShowHint((v) => !v)}>
              {showHint ? 'Hide Clue Hint' : '💡 Need a Clue Hint?'}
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
                className="btn btn-outline btn-lg"
                onClick={() => {
                  sfx.playError();
                  setPassCount((p) => p + 1);
                  setShowHint(false);
                  setCardIdx((i) => i + 1);
                }}
              >
                ⏭ Pass
              </button>
              <button
                type="button"
                className="btn btn-primary btn-lg"
                onClick={() => {
                  sfx.playSuccess();
                  setGotCount((g) => g + 1);
                  setShowHint(false);
                  setCardIdx((i) => i + 1);
                }}
              >
                ✓ Got It! (+100)
              </button>
            </div>
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <div className="stack-lg" data-testid="guessing-view">
      <div className="row-between row-wrap">
        <div className="stack-xs" style={{ gap: 2 }}>
          <h1 className="display-title" style={{ margin: 0 }}>
            🎭 Taboo &amp; Act Guessing
          </h1>
          <span className="small muted">
            60-second party guessing rounds with rotating Taboo, Act, 1-Word &amp; Bilingual twists
          </span>
        </div>
        <div className="row-wrap">
          <button
            type="button"
            className={`chip ${mixedTwistsOn ? 'selected' : ''}`}
            onClick={() => {
              sfx.playClick();
              setMixedTwistsOn((v) => !v);
            }}
          >
            {mixedTwistsOn ? '🎭 Mixed Twists On' : '🎯 Classic Taboo'}
          </button>
          <button type="button" className="btn btn-outline btn-sm" onClick={() => navigate('home')}>
            ← Home
          </button>
        </div>
      </div>

      <div className="card card-soft-primary row-between row-wrap">
        <div className="stack-xs" style={{ gap: 4 }}>
          <div className="row-wrap">
            <span className="badge-pill badge-indigo">FEATURED MIXED DECK</span>
            <span className="badge-pill">{shuffledMixedCards.length} shuffled cards</span>
          </div>
          <h2 className="card-title" style={{ margin: 0 }}>
            🎭 Mixed Party Shuffle (Taboo + Act + 1-Word + Bilingual)
          </h2>
          <span className="small muted">
            Cycles cards across every category with automatic round twists!
          </span>
        </div>
        <button type="button" className="btn btn-primary" onClick={() => startRound(MIXED_PARTY_DECK_ID)}>
          ▶ Play Mixed Party
        </button>
      </div>

      <div className="grid-2">
        {GUESSING_PACKS.map((pack) => {
          const list = pack.cards || pack.prompts || [];
          return (
            <div key={pack.id} className="card stack-sm">
              <div className="row-between">
                <h2 className="card-title" style={{ margin: 0 }}>
                  {pack.title}
                </h2>
                <CefrBadge level={pack.cefrLevel} />
              </div>
              <p className="small muted" style={{ margin: 0 }}>
                {pack.description || pack.modeLabel} · {list.length} cards
              </p>
              <button type="button" className="btn btn-primary" onClick={() => startRound(pack.id)}>
                Start 60s Party Round
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
};
