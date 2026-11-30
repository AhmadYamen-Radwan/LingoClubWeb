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
  {
    id: 'TABOO',
    badge: '🚫 Classic Taboo',
    badgeAr: '🚫 تابو كلاسيك',
    rule: 'Describe naturally without saying any forbidden words!',
    ruleAr: 'اشرح الكلمة بشكل طبيعي بدون ما تنطق أي كلمة ممنوعة!',
  },
  {
    id: 'CHARADES',
    badge: '🎭 Silent Act',
    badgeAr: '🎭 تمثيل صامت',
    rule: 'Act it out with gestures & expressions ONLY — zero speaking!',
    ruleAr: 'مثّل الكلمة بالإشارات والتعابير بس — ممنوع الحكي أبداً!',
  },
  {
    id: 'VISUAL_CLUE',
    badge: '🖼️ Visual Scene',
    badgeAr: '🖼️ مشهد بالصورة',
    rule: 'Connect your clue to the studio scene shown below — without banned words!',
    ruleAr: 'اربط تلميحك بصورة المشهد تحت — وبدون كلمات ممنوعة!',
  },
  {
    id: 'ONE_WORD',
    badge: '⚡ 1-Word Clue',
    badgeAr: '⚡ تلميح بكلمة وحدة',
    rule: 'Give your team ONLY ONE single-word clue for this card!',
    ruleAr: 'اعطي فريقك كلمة تلميح وحدة بس لهاي البطاقة!',
  },
  {
    id: 'SLIDE_TIP',
    badge: '🎞️ Pro Party Slide',
    badgeAr: '🎞️ شريحة خطّة سريعة',
    rule: 'Quick Coaching Slide: Use the 2-step speed strategy below!',
    ruleAr: 'شريحة مساعدة سريعة: اتّبع خطّة التلميح من خطوتين تحت!',
  },
  {
    id: 'BILINGUAL',
    badge: '🌙 Bilingual Flip',
    badgeAr: '🌙 قلبة ثنائية اللغة',
    rule: 'Describe in Arabic if card is English (or vice versa)!',
    ruleAr: 'اشرح بالعربي إذا الكلمة بالإنجليزي (أو بالعكس)!',
  },
] as const;

export const GuessingView: React.FC = () => {
  const { awardActivity, openTeamBuzzer, sfx, toast, triggerConfetti, navigate, isArabic, tr } = useApp();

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
    title: tr('🎭 Mixed Party Shuffle (All Packs)', '🎭 خلط السهرة الشامل (كل الحزم)'),
    description: tr(
      'Every card rotates Taboo, Silent Act, Visual Scene, 1-Word Clue, Pro Slide, and Bilingual Flip.',
      'كل بطاقة بتبدّل بين التابو، التمثيل الصامت، المشهد البصري، تلميح الكلمة، الشريحة السريعة، والقلبة الثنائية.'
    ),
    cefrLevel: 'B1',
    modeLabel: tr('Mixed Party', 'خلط السهرة'),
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
      toast(tr(`Saved ${gotCount} guessed cards!`, `انحفظت ${gotCount} بطاقة محزورة!`), 'info');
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
          <h1 className="display-title">{tr("🎉 Time's Up!", '🎉 خلص الوقت!')}</h1>
          <div className="display-title mono">
            {gotCount * 100} {tr('pts', 'نقطة')}
          </div>
          <p className="small muted">
            {tr(`Got It: ${gotCount} · Passed: ${passCount}`, `حزرنا: ${gotCount} · تخطّي: ${passCount}`)}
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
              {tr('Back to Packs', 'ارجع للحزم')}
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={saving}
              onClick={() => void finishAndSave()}
            >
              {saving ? tr('Saving...', 'عم ينحفظ...') : tr('Save XP & Continue', 'احفظ النقاط وكمّل')}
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
          <span className="badge-pill card-soft-secondary mono">
            ⏱ {timeLeft}{tr('s', 'ث')}
          </span>
          <span className="mono" style={{ fontWeight: 800 }}>
            {tr(`Got It: ${gotCount} · Passed: ${passCount}`, `حزرنا: ${gotCount} · تخطّي: ${passCount}`)}
          </span>
          <div className="row">
            <button
              type="button"
              className="btn btn-soft btn-sm"
              onClick={() =>
                openTeamBuzzer({
                  contextKey: 'guessing_party',
                  title: tr('Party Word Buzzer', 'جرس تحدّي الحزورة'),
                  prompt: tr(
                    `Describe "${curCard?.word}" without using forbidden words!`,
                    `اشرح كلمة "${curCard?.word}" بدون ما تقول الكلمات الممنوعة!`
                  ),
                })
              }
            >
              {tr('🚨 Buzzer', '🚨 جرس')}
            </button>
            <button type="button" className="btn btn-outline btn-sm" onClick={() => setPlaying(false)}>
              {tr('Exit', 'خروج')}
            </button>
          </div>
        </div>

        {curCard ? (
          <div className="card stack-md" style={{ textAlign: 'center', padding: '26px 18px' }}>
            <div className="row-between row-wrap">
              <div className="row-wrap">
                <span className="badge-pill card-soft-primary">
                  {curCard.category || tr('Party Card', 'بطاقة سهرة')}
                </span>
                <span className="badge-pill badge-indigo">
                  {isArabic ? curTwist.badgeAr : curTwist.badge}
                </span>
              </div>
              <CefrBadge level={activePack.cefrLevel} />
            </div>

            <div className="card card-soft-amber" style={{ padding: '8px 12px' }}>
              <span className="xs bold">{isArabic ? curTwist.ruleAr : curTwist.rule}</span>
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
                  <span className="xs muted">{isArabic ? sceneMedia.arHint : sceneMedia.sceneHint}</span>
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
                  <span className="badge-pill badge-indigo">
                    {tr('🎞️ Speed Clue Slide', '🎞️ شريحة التلميح السريع')}
                  </span>
                  <span className="xs muted">{tr('Zero Taboo Slips', 'بدون زلّات ممنوعة')}</span>
                </div>
                <strong className="small">{tr('2-Step Party Clue Formula', 'خطّة التلميح من خطوتين')}</strong>
                <ul className="quiz-slide-bullets">
                  <li>
                    {tr(
                      'Lead with the broad category (place, action, object, or feeling).',
                      'بلّش بالتصنيف العام (مكان، فعل، غرض، أو شعور).'
                    )}
                  </li>
                  <li>
                    {tr(
                      'Combine one synonym or opposite with a quick gesture!',
                      'اجمع مرادف أو عكس الكلمة مع حركة سريعة!'
                    )}
                  </li>
                </ul>
              </div>
            ) : null}

            <div className="display-title ltr-text" dir="ltr" style={{ fontSize: '2.1rem' }}>
              {curCard.word}
            </div>

            {forbidden.length > 0 ? (
              <div className="card card-soft-secondary stack-xs">
                <span className="xs" style={{ fontWeight: 800 }}>
                  {tr('TABOO / DO NOT SAY', 'كلمات ممنوعة — لا تقولها')}
                </span>
                <div className="row-wrap" style={{ justifyContent: 'center' }} dir="ltr">
                  {forbidden.map((fw) => (
                    <span key={fw} className="badge-pill" style={{ background: '#FFFFFF', color: '#881337' }}>
                      🚫 {fw}
                    </span>
                  ))}
                </div>
              </div>
            ) : null}

            <button type="button" className="chip" onClick={() => setShowHint((v) => !v)}>
              {showHint ? tr('Hide Clue Hint', 'إخفاء التلميح') : tr('💡 Need a Clue Hint?', '💡 بدّك تلميح؟')}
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
                {tr('⏭ Pass', '⏭ تخطّي')}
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
                {tr('✓ Got It! (+100)', '✓ حزرناها! (+100)')}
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
            {tr('🎭 Taboo & Act Guessing', '🎭 تحدّي التمثيل والتلميح')}
          </h1>
          <span className="small muted">
            {tr(
              '60-second party guessing rounds with rotating Taboo, Act, 1-Word & Bilingual twists',
              'جولات 60 ثانية للتحزير مع تبديل بين التابو، التمثيل، كلمة وحدة، والترجمة'
            )}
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
            {mixedTwistsOn ? tr('🎭 Mixed Twists On', '🎭 التحدّيات المنوّعة شغّالة') : tr('🎯 Classic Taboo', '🎯 تابو كلاسيك')}
          </button>
          <button type="button" className="btn btn-outline btn-sm" onClick={() => navigate('home')}>
            {tr('← Home', '← الرئيسية')}
          </button>
        </div>
      </div>

      <div className="card card-soft-primary row-between row-wrap">
        <div className="stack-xs" style={{ gap: 4 }}>
          <div className="row-wrap">
            <span className="badge-pill badge-indigo">{tr('FEATURED MIXED DECK', 'حزمة السهرة المميّزة')}</span>
            <span className="badge-pill">
              {shuffledMixedCards.length} {tr('shuffled cards', 'بطاقة مخلوطة')}
            </span>
          </div>
          <h2 className="card-title" style={{ margin: 0 }}>
            {tr('🎭 Mixed Party Shuffle (Taboo + Act + 1-Word + Bilingual)', '🎭 خلط السهرة (تابو + تمثيل + كلمة وحدة + ثنائي اللغة)')}
          </h2>
          <span className="small muted">
            {tr(
              'Cycles cards across every category with automatic round twists!',
              'بيخلط البطاقات من كل التصنيفات مع مفاجآت تلقائية كل جولة!'
            )}
          </span>
        </div>
        <button type="button" className="btn btn-primary" onClick={() => startRound(MIXED_PARTY_DECK_ID)}>
          {tr('▶ Play Mixed Party', '▶ بلّش السهرة المنوّعة')}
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
                {pack.description || pack.modeLabel} · {list.length} {tr('cards', 'بطاقة')}
              </p>
              <button type="button" className="btn btn-primary" onClick={() => startRound(pack.id)}>
                {tr('Start 60s Party Round', 'بلّش جولة 60 ثانية')}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
};
