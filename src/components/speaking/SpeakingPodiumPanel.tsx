import React, { useState } from 'react';
import {
  SpeakingCompetitor,
  SpeakingStanding,
  SpeakingTurnEvaluation,
  SpeakingTurnRecord,
} from '../../utils/speakingCompetition';
import {
  buildSpeakingStreakTip,
  buildSpeakingWordHighlights,
} from '../../utils/speakingCoaching';
import { computeRoundRecapStats, RecapReviewItem } from '../../utils/gameRecap';
import { TrophyCanvas } from '../Canvas3D';
import { RoundRecapCard } from '../RoundRecapCard';

export interface SpeakingPodiumPanelProps {
  duelPhase: 'SETUP' | 'TURN' | 'REVIEW' | 'PODIUM';
  roundNumber: number;
  totalRounds: number;
  playerTurnIdx: number;
  players: SpeakingCompetitor[];
  activePlayer: SpeakingCompetitor;
  lastTurnEval: SpeakingTurnEvaluation | null;
  standings: SpeakingStanding[];
  turns: SpeakingTurnRecord[];
  isArabic: boolean;
  onSpeak?: (text: string) => void;
  onCopySuccess?: (msg: string) => void;
  onAdvanceTurn: () => void | Promise<void>;
  onQuickReplay?: () => void;
  onNewCompetition: () => void;
  onBackHome: () => void;
  duelXpEarned?: number;
  lastTurnTranscript?: string;
  pronunciationStreak?: number;
  dailyStreakDays?: number;
}

export const SpeakingPodiumPanel: React.FC<SpeakingPodiumPanelProps> = ({
  duelPhase,
  roundNumber,
  totalRounds,
  playerTurnIdx,
  players,
  activePlayer,
  lastTurnEval,
  standings,
  turns,
  isArabic,
  onSpeak,
  onCopySuccess,
  onAdvanceTurn,
  onQuickReplay,
  onNewCompetition,
  onBackHome,
  duelXpEarned,
  lastTurnTranscript = '',
  pronunciationStreak = 0,
  dailyStreakDays = 0,
}) => {
  const [speakingWord, setSpeakingWord] = useState<string | null>(null);
  const champion = standings[0];

  const handleListenWord = (word: string) => {
    if (!onSpeak) return;
    setSpeakingWord(word);
    onSpeak(word);
    window.setTimeout(() => {
      setSpeakingWord((prev) => (prev === word ? null : prev));
    }, 950);
  };

  const turnTier = lastTurnEval
    ? lastTurnEval.totalScore >= 85
      ? { key: 'gold', label: isArabic ? '🌟 أداء مذهل!' : '🌟 Outstanding!' }
      : lastTurnEval.totalScore >= 68
      ? { key: 'mint', label: isArabic ? '🎯 وضوح رائع' : '🎯 Strong Clarity' }
      : { key: 'primary', label: isArabic ? '💪 محاولة جيدة' : '💪 Solid Effort' }
    : null;

  const topVocabPlayerId = (() => {
    let bestId = '';
    let bestVal = 0;
    for (const st of standings) {
      if (st.bonusWordsMatched > bestVal) {
        bestVal = st.bonusWordsMatched;
        bestId = st.playerId;
      }
    }
    return bestVal > 0 ? bestId : '';
  })();

  const topTurnPlayerId = (() => {
    let bestId = '';
    let bestVal = 0;
    for (const st of standings) {
      if (st.bestTurnScore > bestVal) {
        bestVal = st.bestTurnScore;
        bestId = st.playerId;
      }
    }
    return bestVal > 0 ? bestId : '';
  })();

  const podiumItems: RecapReviewItem[] = (() => {
    const seen = new Set<string>();
    const list: RecapReviewItem[] = [];
    for (const turn of turns) {
      for (const wv of turn.evaluation.wordValidations || []) {
        const key = wv.word.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        list.push({
          id: `spk_${key}`,
          label: wv.word,
          detail:
            wv.status === 'MATCHED'
              ? `${wv.similarityPct}%`
              : wv.status === 'CLOSE' && wv.heardAs
              ? wv.heardAs
              : undefined,
          status: wv.status === 'MATCHED' ? 'MASTERED' : 'MISSED',
          speakText: wv.word,
        });
      }
    }
    return list;
  })();

  const totalValidated = podiumItems.length;
  const totalMatched = podiumItems.filter((item) => item.status === 'MASTERED').length;
  const podiumStats = computeRoundRecapStats({
    score: champion?.totalScore || 0,
    correct: totalMatched,
    total: Math.max(1, totalValidated),
    bestStreak: champion?.bonusWordsMatched || 0,
    xpEarned: typeof duelXpEarned === 'number' ? duelXpEarned : 65,
  });

  return (
    <div className="stack-md" dir={isArabic ? 'rtl' : 'ltr'}>
      {/* TURN REVIEW */}
      {duelPhase === 'REVIEW' && lastTurnEval ? (
        <section className="card speaking-review-card stack-md" data-testid="speaking-turn-review">
          <div className="row-between row-wrap">
            <div className="stack-xs" style={{ gap: 2 }}>
              <div className="row-wrap" style={{ gap: 8, alignItems: 'center' }}>
                <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`} style={{ fontWeight: 800 }}>
                  {isArabic ? (
                    <>نتيجة دور الجولة <bdi dir="ltr">{roundNumber}</bdi></>
                  ) : (
                    `ROUND ${roundNumber} TURN RESULT`
                  )}
                </span>
                {turnTier ? (
                  <span className={`speaking-score-tier is-${turnTier.key} ${isArabic ? 'arabic-text' : ''}`}>
                    {turnTier.label}
                  </span>
                ) : null}
              </div>
              <h2 className={`display-title ${isArabic ? 'arabic-text' : ''}`} style={{ margin: 0 }}>
                {isArabic ? (
                  <>
                    حقق <bdi dir="auto">{activePlayer.name}</bdi> <bdi dir="ltr">{lastTurnEval.totalScore}/100</bdi>
                  </>
                ) : (
                  `${activePlayer.name} scored ${lastTurnEval.totalScore}/100`
                )}
              </h2>
            </div>
            <span className={`badge-pill card-soft-mint tabular-nums ${isArabic ? 'arabic-text' : 'mono'}`}>
              {isArabic ? (
                <>
                  <bdi dir="ltr" className="mono">{lastTurnEval.wordCount}</bdi> كلمة ·{' '}
                  <bdi dir="ltr" className="mono">{lastTurnEval.wpm} WPM</bdi> · نطق{' '}
                  <bdi dir="ltr" className="mono">{lastTurnEval.pronunciationScore}%</bdi>
                </>
              ) : (
                `${lastTurnEval.wordCount} words · ${lastTurnEval.wpm} WPM · ${lastTurnEval.pronunciationScore}% pron.`
              )}
            </span>
          </div>

          <div className="kpi-strip">
            <div className="kpi-cell">
              <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`}>
                {isArabic ? 'النطق' : 'Pronunciation'}
              </span>
              <strong className="section-title mono tabular-nums" dir="ltr">
                {lastTurnEval.pronunciationScore}%
              </strong>
            </div>
            <div className="kpi-cell">
              <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`}>
                {isArabic ? 'الوضوح والطلاقة' : 'Clarity & Flow'}
              </span>
              <strong className="section-title mono tabular-nums" dir="ltr">
                {lastTurnEval.clarityScore}/40
              </strong>
            </div>
            <div className="kpi-cell">
              <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`}>
                {isArabic ? 'السيناريو' : 'Scenario & Twist'}
              </span>
              <strong className="section-title mono tabular-nums" dir="ltr">
                {lastTurnEval.scenarioScore}/35
              </strong>
            </div>
            <div className="kpi-cell">
              <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`}>
                {isArabic ? 'الكلمات المستهدفة' : 'Bonus Words'}
              </span>
              <strong className="section-title mono tabular-nums" dir="ltr">
                {lastTurnEval.vocabBonusScore}/25
              </strong>
            </div>
          </div>

          <div className="stack-xs">
            <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`} style={{ fontWeight: 700 }}>
              {isArabic
                ? 'تقييم الكلمات المستهدفة (اضغط للاستماع للنطق الصحيح):'
                : 'Selected Target Word Validation (tap any word to hear it):'}
            </span>
            <div className="target-word-grid" dir="ltr">
              {lastTurnEval.wordValidations.map((wv) => (
                <button
                  key={wv.word}
                  type="button"
                  onClick={() => handleListenWord(wv.word)}
                  aria-label={isArabic ? `استمع لنطق ${wv.word}` : `Listen to ${wv.word}`}
                  className={`target-word-token target-word-token-btn ${
                    wv.status === 'MATCHED' ? 'hit' : ''
                  } ${wv.status === 'CLOSE' ? 'speaking-word-close' : ''} ${
                    speakingWord === wv.word ? 'is-speaking' : ''
                  }`}
                >
                  <span>
                    {wv.status === 'MATCHED'
                      ? `✓ ${wv.word} (${wv.similarityPct}%)`
                      : wv.status === 'CLOSE'
                      ? `~ ${wv.word} (heard "${wv.heardAs}")`
                      : `○ ${wv.word}`}
                  </span>
                  {onSpeak ? <span aria-hidden="true" className="xs">🔊</span> : null}
                </button>
              ))}
            </div>
          </div>

          {lastTurnTranscript.trim() ? (() => {
            const reviewHighlights = buildSpeakingWordHighlights(
              lastTurnTranscript,
              lastTurnEval.wordValidations
            );
            if (!reviewHighlights.length) return null;
            return (
              <div
                className="speaking-transcript-highlights"
                data-testid="speaking-review-word-highlights"
              >
                <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`} style={{ fontWeight: 800 }}>
                  {isArabic ? 'تحليل نطقك كلمة بكلمة:' : 'Your Spoken Words Highlighted:'}
                </span>
                <div className="speaking-hl-flow" dir="ltr">
                  {reviewHighlights.map((tok, idx) =>
                    tok.status === 'CLOSE' && tok.expectedWord ? (
                      <button
                        key={`${tok.clean}-${idx}`}
                        type="button"
                        className="speaking-hl-token is-close"
                        onClick={() => handleListenWord(tok.expectedWord!)}
                      >
                        <span>{tok.text}</span>
                        <span className="speaking-hl-expected">→ {tok.expectedWord} 🔊</span>
                      </button>
                    ) : (
                      <span
                        key={`${tok.clean}-${idx}`}
                        className={`speaking-hl-token ${
                          tok.status === 'MATCHED' ? 'is-matched' : 'is-neutral'
                        }`}
                      >
                        {tok.status === 'MATCHED' ? `✓ ${tok.text}` : tok.text}
                      </span>
                    )
                  )}
                </div>
              </div>
            );
          })() : null}

          {(() => {
            const reviewTip = buildSpeakingStreakTip({
              pronunciationStreak,
              dailyStreakDays,
              pronunciationAccuracyPct: lastTurnEval.pronunciationScore,
              wpm: lastTurnEval.wpm,
              wordCount: lastTurnEval.wordCount,
              wordValidations: lastTurnEval.wordValidations,
            });
            return (
              <div
                className={`speaking-streak-tip is-${reviewTip.tone.toLowerCase()}`}
                data-testid="speaking-review-streak-tip"
              >
                <div className="row-between row-wrap" style={{ gap: 6 }}>
                  <strong className={`small ${isArabic ? 'arabic-text' : ''}`}>
                    {reviewTip.tone === 'HOT' ? '🔥 ' : reviewTip.tone === 'GOOD' ? '✨ ' : '🎯 '}
                    {isArabic ? reviewTip.titleAr : reviewTip.titleEn}
                  </strong>
                  {onSpeak && reviewTip.retryWords.length > 0 ? (
                    <button
                      type="button"
                      className={`btn btn-outline btn-sm ${isArabic ? 'arabic-text' : ''}`}
                      onClick={() => onSpeak(reviewTip.retryWords.join('. '))}
                    >
                      {isArabic ? '🔊 تدرّب على الكلمات الصعبة' : '🔊 Practice Missed Words'}
                    </button>
                  ) : null}
                </div>
                <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`}>
                  {isArabic ? reviewTip.bodyAr : reviewTip.bodyEn}
                </span>
              </div>
            );
          })()}

          <div className="card card-soft-mint stack-xs" style={{ padding: 14 }}>
            <strong className="small" dir="auto">
              {lastTurnEval.feedbackSummary}
            </strong>
            <span className="xs muted" dir="auto">
              {lastTurnEval.coachTip}
            </span>
          </div>

          <button
            type="button"
            className={`btn btn-primary ${isArabic ? 'arabic-text' : ''}`}
            onClick={() => void onAdvanceTurn()}
            data-testid="next-speaker-btn"
          >
            {playerTurnIdx + 1 < players.length ? (
              isArabic ? (
                <>المتحدث التالي: <bdi dir="auto">{players[playerTurnIdx + 1].name}</bdi> ←</>
              ) : (
                `Next Speaker: ${players[playerTurnIdx + 1].name} →`
              )
            ) : roundNumber < totalRounds ? (
              isArabic ? (
                <>ابدأ الجولة <bdi dir="ltr">{roundNumber + 1}</bdi> ←</>
              ) : (
                `Start Round ${roundNumber + 1} →`
              )
            ) : isArabic ? (
              '🏆 عرض منصة التتويج النهائية'
            ) : (
              '🏆 Reveal Final Podium'
            )}
          </button>
        </section>
      ) : null}

      {/* FINAL PODIUM */}
      {duelPhase === 'PODIUM' ? (
        <div className="stack-md" data-testid="speaking-podium">
          <div style={{ display: 'flex', justifyContent: 'center' }}>
            <TrophyCanvas size={96} />
          </div>
          {onQuickReplay ? (
            <div className="row-wrap" style={{ justifyContent: 'center', gap: 10 }}>
              <button
                type="button"
                className={`btn btn-mint ${isArabic ? 'arabic-text' : ''}`}
                onClick={onQuickReplay}
                data-testid="speaking-quick-replay-btn"
              >
                {isArabic ? '⚡ جولة سريعة بنفس اللاعبين' : '⚡ Quick Replay (Same Players)'}
              </button>
            </div>
          ) : null}
          <RoundRecapCard
            gameTitle={
              isArabic ? 'منافسة المحادثة والنطق' : 'Speaking Competition Champion'
            }
            stats={podiumStats}
            subtitle={
              champion
                ? isArabic
                  ? `الفائز: ${champion.playerName} · أفضل دور: ${champion.bestTurnScore}/100`
                  : `${champion.playerName} Wins! Best turn ${champion.bestTurnScore}/100`
                : undefined
            }
            items={podiumItems}
            isArabic={isArabic}
            onSpeak={onSpeak}
            onCopySuccess={onCopySuccess}
            onPlayAgain={onNewCompetition}
            playAgainLabel={isArabic ? '🔁 منافسة محادثة جديدة' : '🔁 New Speaking Competition'}
            onBack={onBackHome}
            backLabel={isArabic ? '← الرئيسية' : '← Home'}
            testId="speaking-podium-recap"
          />
        </div>
      ) : null}

      {/* Live Standings Table */}
      {duelPhase !== 'SETUP' ? (
        <section className="card stack-sm" aria-label={isArabic ? 'ترتيب المنافسة' : 'Competition standings'}>
          <div className="row-between">
            <h3 className={`card-title ${isArabic ? 'arabic-text' : ''}`} style={{ margin: 0 }}>
              {isArabic ? 'ترتيب المنافسة المباشر' : 'Live Competition Standings'}
            </h3>
            <span className={`xs muted tabular-nums ${isArabic ? 'arabic-text' : ''}`}>
              {isArabic ? (
                <><bdi dir="ltr">{turns.length}</bdi> أدوار مسجّلة</>
              ) : (
                `${turns.length} turn(s) scored`
              )}
            </span>
          </div>
          <div className="stack-xs">
            {standings.map((st) => {
              const isVocabAce = standings.length > 1 && st.playerId === topVocabPlayerId;
              const isBestTurn = standings.length > 1 && st.playerId === topTurnPlayerId;
              return (
                <div key={st.playerId} className="reveal-lb-row">
                  <div className="row" style={{ minWidth: 0, gap: 8 }}>
                    <span className="reveal-lb-rank" dir="ltr">
                      #{st.rank}
                    </span>
                    <span
                      aria-hidden="true"
                      style={{
                        width: 12,
                        height: 12,
                        borderRadius: '50%',
                        background: st.accentColor,
                        flexShrink: 0,
                      }}
                    />
                    <div className="stack-xs" style={{ gap: 2, minWidth: 0 }}>
                      <div className="row-wrap" style={{ gap: 6, alignItems: 'center' }}>
                        <strong className="small" dir="auto">{st.playerName}</strong>
                        {isVocabAce ? (
                          <span className={`speaking-standout-tag is-vocab ${isArabic ? 'arabic-text' : ''}`}>
                            {isArabic ? 'نجم المفردات' : 'Vocab Ace'}
                          </span>
                        ) : null}
                        {isBestTurn ? (
                          <span className={`speaking-standout-tag is-best ${isArabic ? 'arabic-text' : ''}`}>
                            {isArabic ? 'أفضل دور' : 'Best Turn'}
                          </span>
                        ) : null}
                      </div>
                      <span className={`xs muted tabular-nums ${isArabic ? 'arabic-text' : ''}`}>
                        {isArabic ? (
                          <>
                            <bdi dir="ltr">{st.turnsPlayed}</bdi> دور · الأفضل{' '}
                            <bdi dir="ltr">{st.bestTurnScore}/100</bdi> ·{' '}
                            <bdi dir="ltr">{st.bonusWordsMatched}</bdi> كلمات إضافية
                          </>
                        ) : (
                          `${st.turnsPlayed} turn(s) · Best ${st.bestTurnScore}/100 · ${st.bonusWordsMatched} bonus words`
                        )}
                      </span>
                    </div>
                  </div>
                  <strong className={`tabular-nums ${isArabic ? 'arabic-text' : 'mono'}`}>
                    {isArabic ? (
                      <><bdi dir="ltr" className="mono">{st.totalScore}</bdi> نقطة</>
                    ) : (
                      `${st.totalScore} pts`
                    )}
                  </strong>
                </div>
              );
            })}
          </div>
        </section>
      ) : null}
    </div>
  );
};
