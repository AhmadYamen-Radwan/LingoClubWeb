import React, { useEffect, useState } from 'react';
import {
  CardSuit,
  PlayingCard,
  SUIT_COLOR,
  SUIT_NAME_AR,
  SUIT_NAME_EN,
  SUIT_ORDER,
  SUIT_SYMBOL,
  rankLabel,
} from '../../../utils/playingCards';
import {
  TarneebState,
  chooseBotTarneebCard,
  chooseTarneebTrump,
  createInitialTarneebState,
  getBestSuitForHand,
  getPlayableTarneebCards,
  playTarneebCard,
  submitTarneebBid,
  suggestBotBid,
} from '../../../utils/tarneebEngine';

interface TarneebGameProps {
  playerName: string;
  partnerName?: string;
  eastName?: string;
  westName?: string;
  isArabic: boolean;
  onSoundClick: () => void;
  onSoundSuccess: () => void;
  onSoundError: () => void;
}

const CardChip: React.FC<{
  card: PlayingCard;
  playable?: boolean;
  disabled?: boolean;
  onClick?: () => void;
}> = ({ card, playable, disabled, onClick }) => {
  const isRed = SUIT_COLOR[card.suit] === 'red';
  const cls = `tbl-card ${isRed ? 'is-red' : 'is-black'} ${playable ? 'is-playable' : ''}`;
  if (onClick) {
    return (
      <button type="button" className={cls} disabled={disabled} onClick={onClick}>
        <span className="tbl-card-rank">{rankLabel(card.rank)}</span>
        <span className="tbl-card-suit">{SUIT_SYMBOL[card.suit]}</span>
      </button>
    );
  }
  return (
    <div className={cls}>
      <span className="tbl-card-rank">{rankLabel(card.rank)}</span>
      <span className="tbl-card-suit">{SUIT_SYMBOL[card.suit]}</span>
    </div>
  );
};

export const TarneebGame: React.FC<TarneebGameProps> = ({
  playerName,
  partnerName,
  eastName,
  westName,
  isArabic,
  onSoundClick,
  onSoundSuccess,
  onSoundError,
}) => {
  const tr = (en: string, ar: string) => (isArabic ? ar : en);
  const [targetScore, setTargetScore] = useState<31 | 41>(31);
  const [showGuide, setShowGuide] = useState(false);
  const [state, setState] = useState<TarneebState>(() =>
    createInitialTarneebState({
      playerName: playerName || 'You',
      partnerName: partnerName || 'Partner',
      eastName: eastName || 'East',
      westName: westName || 'West',
      targetScore: 31,
    })
  );

  // Automate bot turns for bidding, trump choice, and trick plays
  useEffect(() => {
    const activeSeat = state.seats[state.turnSeat];
    if (!activeSeat?.isBot) return;
    if (state.phase === 'HAND_OVER' || state.phase === 'MATCH_OVER') return;

    const timer = window.setTimeout(() => {
      if (state.phase === 'BIDDING') {
        const bid = suggestBotBid(activeSeat.hand, state.highestBid);
        setState((prev) => submitTarneebBid(prev, prev.turnSeat, bid));
        onSoundClick();
      } else if (state.phase === 'CHOOSE_TRUMP') {
        const suit = getBestSuitForHand(activeSeat.hand);
        setState((prev) => chooseTarneebTrump(prev, suit));
        onSoundClick();
      } else if (state.phase === 'PLAYING') {
        const card = chooseBotTarneebCard(state, state.turnSeat);
        if (card) {
          setState((prev) => playTarneebCard(prev, prev.turnSeat, card.id) || prev);
          onSoundClick();
        }
      }
    }, 520);

    return () => window.clearTimeout(timer);
  }, [onSoundClick, state]);

  const handleNewMatch = (nextTarget: 31 | 41 = targetScore) => {
    setTargetScore(nextTarget);
    setState(
      createInitialTarneebState({
        playerName: playerName || 'You',
        partnerName: partnerName || 'Partner',
        eastName: eastName || 'East',
        westName: westName || 'West',
        targetScore: nextTarget,
      })
    );
    onSoundClick();
  };

  const handleNextHand = () => {
    setState(
      createInitialTarneebState({
        playerName: playerName || 'You',
        partnerName: partnerName || 'Partner',
        eastName: eastName || 'East',
        westName: westName || 'West',
        targetScore: state.targetScore,
        scores: state.scores,
        handNumber: state.handNumber + 1,
        dealerSeat: (state.dealerSeat + 1) % 4,
      })
    );
    onSoundSuccess();
  };

  const myPlayableIds = new Set(
    state.phase === 'PLAYING' && state.turnSeat === 0
      ? getPlayableTarneebCards(state, 0).map((c) => c.id)
      : []
  );

  const bidWinner = state.bidWinnerSeat !== null ? state.seats[state.bidWinnerSeat] : null;
  const activeSeat = state.seats[state.turnSeat];
  const minBid = Math.max(7, state.highestBid + 1);
  const myHand = state.seats[0].hand;

  return (
    <div dir={isArabic ? 'rtl' : 'ltr'} className={`stack-md stage-enter ${isArabic ? 'arabic-text' : ''}`} data-testid="tarneeb-game">
      {/* Header & Scoreboard */}
      <div className="card stack-sm" style={{ padding: 12 }}>
        <div className="row-between row-wrap" style={{ gap: 8 }}>
          <div className="row-wrap" style={{ gap: 6 }}>
            <span className="badge-pill card-soft-mint mono tabular-nums" style={{ fontWeight: 800 }}>
              🤝 {tr('Us', 'فريقنا')}: {state.scores.A} ({tr('Tricks', 'أكلات')} {state.tricksWon.A})
            </span>
            <span className="badge-pill card-soft-secondary mono tabular-nums" style={{ fontWeight: 800 }}>
              ⚔️ {tr('Rivals', 'الخصوم')}: {state.scores.B} ({tr('Tricks', 'أكلات')} {state.tricksWon.B})
            </span>
            <span dir="ltr" className="badge-pill mono xs">
              {tr('Goal', 'الهدف')}: {state.targetScore}
            </span>
          </div>
          <div className="row-wrap" style={{ gap: 6 }}>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              aria-expanded={showGuide}
              onClick={() => setShowGuide((g) => !g)}
            >
              {tr('📖 Guide', '📖 دليل طرنيب')}
            </button>
            <button
              type="button"
              className={`chip ${targetScore === 31 ? 'selected' : ''}`}
              onClick={() => handleNewMatch(31)}
            >
              31
            </button>
            <button
              type="button"
              className={`chip ${targetScore === 41 ? 'selected' : ''}`}
              onClick={() => handleNewMatch(41)}
            >
              41
            </button>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => handleNewMatch()}>
              {tr('New Match', 'مباراة جديدة')}
            </button>
          </div>
        </div>

        <div className="row-between row-wrap" style={{ gap: 8 }}>
          <span className="small" style={{ fontWeight: 700 }}>
            {state.phase === 'MATCH_OVER'
              ? state.winnerTeam === 'A'
                ? tr('🏆 Your Team wins the Tarneeb match!', '🏆 فاز فريقكم في مباراة الطرنيب!')
                : tr('Rivals won the Tarneeb match!', 'فاز فريق الخصوم في الطرنيب!')
              : state.phase === 'HAND_OVER'
              ? tr(state.lastHandSummaryEn, state.lastHandSummaryAr)
              : state.phase === 'BIDDING'
              ? tr(
                  `Bidding turn: ${activeSeat.name}`,
                  `دور المزايدة: ${activeSeat.nameAr}`
                )
              : state.phase === 'CHOOSE_TRUMP'
              ? tr(
                  `${bidWinner?.name} is picking the Tarneeb (trump) suit...`,
                  `${bidWinner?.nameAr} يختار نوع الطرنيب...`
                )
              : tr(
                  `Turn: ${activeSeat.name}`,
                  `الدور: ${activeSeat.nameAr}`
                )}
          </span>
          <div className="row-wrap" style={{ gap: 6 }}>
            {state.highestBid > 0 ? (
              <span className="badge-pill card-soft-amber" style={{ fontWeight: 800 }}>
                {tr('Bid', 'الطلب')}: <bdi dir="ltr" className="mono">{state.highestBid}</bdi>{' '}
                {bidWinner ? `(${isArabic ? bidWinner.nameAr : bidWinner.name})` : ''}
              </span>
            ) : null}
            {state.trumpSuit ? (
              <span className="badge-pill card-soft-primary" style={{ fontWeight: 800 }}>
                {tr('Trump', 'طرنيب')}: {SUIT_SYMBOL[state.trumpSuit]}{' '}
                {isArabic ? SUIT_NAME_AR[state.trumpSuit] : SUIT_NAME_EN[state.trumpSuit]}
              </span>
            ) : null}
          </div>
        </div>
      </div>

      {/* Collapsible Tarneeb Guide */}
      {showGuide ? (
        <div className="card card-soft-primary stack-xs stage-enter" style={{ padding: 12 }}>
          <strong className="small">{tr('📖 How to Play Tarneeb (4 Players, 2 Teams)', '📖 دليل لعبة الطرنيب (4 لاعبين، فريقان)')}</strong>
          <ul className="game-guide-list small">
            <li>
              {tr(
                'Teams: You + North (Partner) vs East + West. Each player gets 13 cards (Ace is highest).',
                'الفرق: أنت وشريكك (شمال) ضد الشرق والغرب. يحصل كل لاعب على 13 ورقة (الآص هو الأعلى).'
              )}
            </li>
            <li>
              {tr(
                'Bidding: Call how many tricks (7–13) your team expects to win, or Pass. The highest bidder chooses the Tarneeb (trump suit).',
                'المزايدة: اطلب عدد الأكلات التي تتوقع الفوز بها (7–13) أو مرّر. صاحب أعلى طلب يختار نوع الطرنيب.'
              )}
            </li>
            <li>
              {tr(
                'Play: You must follow the led suit if you have it. Otherwise play a trump card to beat non-trumps or discard any card.',
                'اللعب: يجب اتباع نفس النوع المطلوب إن وُجد لديك. وإلا يمكنك لعب ورقة طرنيب للفوز أو رمي أي ورقة.'
              )}
            </li>
            <li>
              {tr(
                'Scoring: Make your bid to add tricks won; miss it and lose the bid value! Defenders always keep the tricks they win. First to 31 (or 41) wins.',
                'النقاط: تحقيق الطلب يمنحكم عدد الأكلات، والفشل يخصم قيمة الطلب! الخصوم يحصلون دائماً على أكلاتهم. أول فريق يصل إلى 31 أو 41 يفوز.'
              )}
            </li>
          </ul>
        </div>
      ) : null}

      {/* Bidding Controls */}
      {state.phase === 'BIDDING' && state.turnSeat === 0 ? (
        <div className="card card-soft-amber stack-xs stage-enter" style={{ padding: 12, textAlign: 'center' }}>
          <strong className="small">{tr('Your Bid (7–13 tricks or Pass):', 'مزايدتك (7–13 أكلة أو مرور):')}</strong>
          <div className="row-wrap" style={{ justifyContent: 'center', gap: 6 }}>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={() => {
                setState((prev) => submitTarneebBid(prev, 0, 0));
                onSoundClick();
              }}
            >
              {tr('Pass', 'مرور')}
            </button>
            {[7, 8, 9, 10, 11, 12, 13]
              .filter((n) => n >= minBid)
              .map((n) => (
                <button
                  key={n}
                  type="button"
                  className="btn btn-primary btn-sm mono"
                  onClick={() => {
                    setState((prev) => submitTarneebBid(prev, 0, n));
                    onSoundSuccess();
                  }}
                >
                  {n}
                </button>
              ))}
          </div>
        </div>
      ) : null}

      {/* Trump Suit Selection */}
      {state.phase === 'CHOOSE_TRUMP' && state.turnSeat === 0 ? (
        <div className="card card-soft-primary stack-xs stage-enter" style={{ padding: 12, textAlign: 'center' }}>
          <strong className="small">{tr('Choose the Tarneeb (trump suit):', 'اختر نوع الطرنيب:')}</strong>
          <div className="row-wrap" style={{ justifyContent: 'center', gap: 8 }}>
            {SUIT_ORDER.map((suit: CardSuit) => (
              <button
                key={suit}
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => {
                  setState((prev) => chooseTarneebTrump(prev, suit));
                  onSoundSuccess();
                }}
              >
                <span style={{ color: SUIT_COLOR[suit] === 'red' ? '#DC2626' : 'inherit', fontSize: '1.15rem' }}>
                  {SUIT_SYMBOL[suit]}
                </span>{' '}
                {isArabic ? SUIT_NAME_AR[suit] : SUIT_NAME_EN[suit]}
              </button>
            ))}
          </div>
        </div>
      ) : null}

      {/* Hand Over / Match Over */}
      {state.phase === 'HAND_OVER' || state.phase === 'MATCH_OVER' ? (
        <div className={`card ${state.winnerTeam === 'B' ? 'card-soft-secondary' : 'card-soft-mint'} row-between row-wrap stage-enter`} style={{ padding: 14 }}>
          <strong>{tr(state.lastHandSummaryEn, state.lastHandSummaryAr)}</strong>
          <button
            type="button"
            className="btn btn-mint btn-sm"
            onClick={state.phase === 'MATCH_OVER' ? () => handleNewMatch() : handleNextHand}
          >
            {state.phase === 'MATCH_OVER'
              ? tr('Play New Match', 'مباراة جديدة')
              : tr('Deal Next Hand →', '← توزيع الجولة التالية')}
          </button>
        </div>
      ) : null}

      {/* 4-Seat Table */}
      <div className="tarneeb-table" dir="ltr">
        <div className="tarneeb-seat is-north">
          <span className={`badge-pill xs ${state.turnSeat === 2 ? 'card-soft-mint' : ''}`}>
            {isArabic ? state.seats[2].nameAr : state.seats[2].name} ({state.seats[2].hand.length})
          </span>
        </div>

        <div className="tarneeb-middle">
          <div className="tarneeb-seat">
            <span className={`badge-pill xs ${state.turnSeat === 3 ? 'card-soft-mint' : ''}`}>
              {isArabic ? state.seats[3].nameAr : state.seats[3].name} ({state.seats[3].hand.length})
            </span>
          </div>

          <div className="tarneeb-trick-arena">
            {state.currentTrick.length > 0 ? (
              state.currentTrick.map((play) => (
                <div key={play.card.id} className="stack-xs" style={{ alignItems: 'center', gap: 2 }}>
                  <CardChip card={play.card} />
                  <span className="xs" style={{ color: '#FFFFFF', fontWeight: 700 }}>
                    {isArabic ? state.seats[play.seatId].nameAr : state.seats[play.seatId].name}
                  </span>
                </div>
              ))
            ) : state.lastCompletedTrick.length > 0 ? (
              <div className="stack-xs" style={{ alignItems: 'center', gap: 6 }}>
                <span className="xs" style={{ color: 'rgba(255,255,255,0.85)', fontWeight: 700 }}>
                  {state.lastTrickWinnerSeat !== null
                    ? tr(
                        `Last trick → ${state.seats[state.lastTrickWinnerSeat].name}`,
                        `آخر أكلة → ${state.seats[state.lastTrickWinnerSeat].nameAr}`
                      )
                    : ''}
                </span>
                <div className="row" style={{ gap: 4, opacity: 0.72, transform: 'scale(0.84)' }}>
                  {state.lastCompletedTrick.map((p) => (
                    <CardChip key={p.card.id} card={p.card} />
                  ))}
                </div>
              </div>
            ) : (
              <span className="small" style={{ color: 'rgba(255,255,255,0.75)', fontWeight: 700 }}>
                {tr('Trick Arena', 'ساحة الأكلات')}
              </span>
            )}
          </div>

          <div className="tarneeb-seat">
            <span className={`badge-pill xs ${state.turnSeat === 1 ? 'card-soft-mint' : ''}`}>
              {isArabic ? state.seats[1].nameAr : state.seats[1].name} ({state.seats[1].hand.length})
            </span>
          </div>
        </div>
      </div>

      {/* Player Hand */}
      <div className="stack-xs">
        <span className="xs muted" style={{ fontWeight: 800 }}>
          {tr(`Your Hand (${myHand.length} cards)`, `أوراقك (${myHand.length})`)}
        </span>
        <div className="tbl-hand" dir="ltr">
          {myHand.map((card) => {
            const playable = myPlayableIds.has(card.id);
            return (
              <CardChip
                key={card.id}
                card={card}
                playable={playable}
                disabled={!playable}
                onClick={() => {
                  const next = playTarneebCard(state, 0, card.id);
                  if (next) {
                    setState(next);
                    if (next.phase === 'HAND_OVER' || next.phase === 'MATCH_OVER') onSoundSuccess();
                    else onSoundClick();
                  } else {
                    onSoundError();
                  }
                }}
              />
            );
          })}
        </div>
      </div>
    </div>
  );
};
