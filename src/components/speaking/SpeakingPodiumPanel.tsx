import React from 'react';
import {
  SpeakingCompetitor,
  SpeakingStanding,
  SpeakingTurnEvaluation,
  SpeakingTurnRecord,
} from '../../utils/speakingCompetition';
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
  onNewCompetition: () => void;
  onBackHome: () => void;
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
  onNewCompetition,
  onBackHome,
}) => {
  const champion = standings[0];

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
    xpEarned: 65,
  });

  return (
    <div className="stack-md" dir={isArabic ? 'rtl' : 'ltr'}>
      {/* TURN REVIEW */}
      {duelPhase === 'REVIEW' && lastTurnEval ? (
        <section className="card stack-md" data-testid="speaking-turn-review">
          <div className="row-between row-wrap">
            <div className="stack-xs" style={{ gap: 2 }}>
              <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`} style={{ fontWeight: 800 }}>
                {isArabic ? `نتيجة دور الجولة ${roundNumber}` : `ROUND ${roundNumber} TURN RESULT`}
              </span>
              <h2 className={`display-title ${isArabic ? 'arabic-text' : ''}`} style={{ margin: 0 }}>
                {isArabic ? (
                  <>
                    حقق {activePlayer.name} <bdi dir="ltr">{lastTurnEval.totalScore}/100</bdi>
                  </>
                ) : (
                  `${activePlayer.name} scored ${lastTurnEval.totalScore}/100`
                )}
              </h2>
            </div>
            <span className="badge-pill card-soft-mint mono tabular-nums" dir="ltr">
              {lastTurnEval.wordCount} {isArabic ? 'كلمة' : 'words'} · {lastTurnEval.wpm} WPM ·{' '}
              {lastTurnEval.pronunciationScore}% pron.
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
              {isArabic ? 'تقييم الكلمات المستهدفة:' : 'Selected Target Word Validation:'}
            </span>
            <div className="target-word-grid" dir="ltr">
              {lastTurnEval.wordValidations.map((wv) => (
                <span
                  key={wv.word}
                  className={`target-word-token ${wv.status === 'MATCHED' ? 'hit' : ''} ${
                    wv.status === 'CLOSE' ? 'speaking-word-close' : ''
                  }`}
                >
                  {wv.status === 'MATCHED'
                    ? `✓ ${wv.word} (${wv.similarityPct}%)`
                    : wv.status === 'CLOSE'
                    ? `~ ${wv.word} (${isArabic ? 'سُمعت' : 'heard'} "${wv.heardAs}")`
                    : `○ ${wv.word}`}
                </span>
              ))}
            </div>
          </div>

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
            {playerTurnIdx + 1 < players.length
              ? isArabic
                ? `المتحدث التالي: ${players[playerTurnIdx + 1].name} ←`
                : `Next Speaker: ${players[playerTurnIdx + 1].name} →`
              : roundNumber < totalRounds
              ? isArabic
                ? `ابدأ الجولة ${roundNumber + 1} ←`
                : `Start Round ${roundNumber + 1} →`
              : isArabic
              ? '🏆 عرض منصة التتويج النهائية'
              : '🏆 Reveal Final Podium'}
          </button>
        </section>
      ) : null}

      {/* FINAL PODIUM */}
      {duelPhase === 'PODIUM' ? (
        <div className="stack-md" data-testid="speaking-podium">
          <div style={{ display: 'flex', justifyContent: 'center' }}>
            <TrophyCanvas size={96} />
          </div>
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
              {isArabic ? `${turns.length} أدوار مسجّلة` : `${turns.length} turn(s) scored`}
            </span>
          </div>
          <div className="stack-xs">
            {standings.map((st) => (
              <div key={st.playerId} className="reveal-lb-row">
                <div className="row" style={{ minWidth: 0 }}>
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
                  <div className="stack-xs" style={{ gap: 1 }}>
                    <strong className="small">{st.playerName}</strong>
                    <span className={`xs muted tabular-nums ${isArabic ? 'arabic-text' : ''}`}>
                      {isArabic
                        ? `${st.turnsPlayed} دور · الأفضل ${st.bestTurnScore}/100 · ${st.bonusWordsMatched} كلمات إضافية`
                        : `${st.turnsPlayed} turn(s) · Best ${st.bestTurnScore}/100 · ${st.bonusWordsMatched} bonus words`}
                    </span>
                  </div>
                </div>
                <strong className="mono tabular-nums" dir="ltr">
                  {st.totalScore} pts
                </strong>
              </div>
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
};
