import React, { useEffect, useState } from 'react';
import {
  CardSuit,
  PlayingCard,
  SUIT_COLOR,
  SUIT_NAME_AR,
  SUIT_NAME_EN,
  SUIT_SYMBOL,
  rankLabel,
} from '../../../utils/solitaireEngine';
import {
  CrazyEightState,
  blackjackDoubleDown,
  blackjackHit,
  blackjackStand,
  canPlayCrazyEightCard,
  computeBlackjackValue,
  createCrazyEightsGame,
  createInitialBlackjackState,
  drawCrazyEightCard,
  playCrazyEightCard,
  startBlackjackRound,
  stepCrazyEightBotTurn,
} from '../../../utils/cardGamesEngine';

interface CardTableGameProps {
  playerName: string;
  isArabic: boolean;
  onSoundClick: () => void;
  onSoundSuccess: () => void;
  onSoundError: () => void;
}

const SUITS: CardSuit[] = ['S', 'H', 'D', 'C'];

const TableCard: React.FC<{
  card: PlayingCard;
  highlight?: boolean;
  disabled?: boolean;
  onClick?: () => void;
}> = ({ card, highlight, disabled, onClick }) => {
  if (!card.faceUp) {
    return (
      <div className="tbl-card is-back" aria-label="Hidden card">
        <span>LC</span>
      </div>
    );
  }
  const isRed = SUIT_COLOR[card.suit] === 'red';
  const cls = `tbl-card ${isRed ? 'is-red' : 'is-black'} ${highlight ? 'is-playable' : ''}`;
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

export const CardTableGame: React.FC<CardTableGameProps> = ({
  playerName,
  isArabic,
  onSoundClick,
  onSoundSuccess,
  onSoundError,
}) => {
  const tr = (en: string, ar: string) => (isArabic ? ar : en);
  const [subGame, setSubGame] = useState<'CRAZY8' | 'BLACKJACK'>('CRAZY8');

  // Crazy Eights state
  const [botCount, setBotCount] = useState<1 | 2 | 3>(2);
  const [c8, setC8] = useState<CrazyEightState>(() =>
    createCrazyEightsGame(2, playerName || 'You')
  );
  const [pendingWildCardId, setPendingWildCardId] = useState<string | null>(null);

  // Blackjack state
  const [bj, setBj] = useState(() => createInitialBlackjackState(500));
  const [selectedBet, setSelectedBet] = useState(50);

  // Step bot turns automatically in Crazy Eights
  useEffect(() => {
    if (subGame !== 'CRAZY8' || c8.winnerId) return;
    const cur = c8.players[c8.currentPlayerIndex];
    if (!cur?.isBot) return;
    const id = window.setTimeout(() => {
      const next = stepCrazyEightBotTurn(c8);
      setC8(next);
      if (next.winnerId) onSoundError();
      else onSoundClick();
    }, 650);
    return () => window.clearTimeout(id);
  }, [c8, onSoundClick, onSoundError, subGame]);

  const handleRestartC8 = (bots: 1 | 2 | 3 = botCount) => {
    setBotCount(bots);
    setC8(createCrazyEightsGame(bots, playerName || 'You'));
    setPendingWildCardId(null);
    onSoundClick();
  };

  const handlePlayC8Card = (card: PlayingCard, suitOverride?: CardSuit) => {
    const next = playCrazyEightCard(c8, card.id, suitOverride);
    if (!next) {
      onSoundError();
      return;
    }
    setC8(next);
    setPendingWildCardId(null);
    if (next.winnerId === 'you') onSoundSuccess();
    else onSoundClick();
  };

  const topC8 = c8.discardPile[c8.discardPile.length - 1];
  const isMyTurnC8 = c8.currentPlayerIndex === 0 && !c8.winnerId;
  const myHandC8 = c8.players[0]?.hand || [];
  const hasPlayableC8 = myHandC8.some((c) => canPlayCrazyEightCard(c, topC8, c8.activeSuit));

  const bjPlayerVal = computeBlackjackValue(bj.playerHand);
  const bjDealerVal = computeBlackjackValue(bj.dealerHand.filter((c) => c.faceUp));

  return (
    <div dir={isArabic ? 'rtl' : 'ltr'} className={`stack-md stage-enter ${isArabic ? 'arabic-text' : ''}`} data-testid="card-table-game">
      {/* Sub-game switcher */}
      <div className="row-between row-wrap card" style={{ padding: 12, gap: 8 }}>
        <div className="row-wrap" role="tablist" style={{ gap: 6 }}>
          <button
            type="button"
            role="tab"
            aria-selected={subGame === 'CRAZY8'}
            className={`chip ${subGame === 'CRAZY8' ? 'selected' : ''}`}
            onClick={() => {
              setSubGame('CRAZY8');
              onSoundClick();
            }}
          >
            {tr('🃏 Crazy Eights', '🃏 ثمانية المجنونة')}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subGame === 'BLACKJACK'}
            className={`chip ${subGame === 'BLACKJACK' ? 'selected' : ''}`}
            onClick={() => {
              setSubGame('BLACKJACK');
              onSoundClick();
            }}
          >
            {tr('🂡 Blackjack 21', '🂡 بلاك جاك 21')}
          </button>
        </div>

        {subGame === 'CRAZY8' ? (
          <div className="row-wrap" style={{ gap: 6 }}>
            {([1, 2, 3] as const).map((cnt) => (
              <button
                key={cnt}
                type="button"
                className={`chip ${botCount === cnt ? 'selected' : ''}`}
                aria-pressed={botCount === cnt}
                onClick={() => handleRestartC8(cnt)}
              >
                {tr(`${cnt} Bot${cnt > 1 ? 's' : ''}`, `${cnt} خصم`)}
              </button>
            ))}
            <button type="button" className="btn btn-primary btn-sm" onClick={() => handleRestartC8()}>
              {tr('New Match', 'جولة جديدة')}
            </button>
          </div>
        ) : (
          <div className="row-wrap" style={{ gap: 8 }}>
            <span dir="ltr" className="badge-pill card-soft-amber mono tabular-nums" style={{ fontWeight: 800 }}>
              🪙 {bj.chips}
            </span>
            {bj.chips < 10 ? (
              <button
                type="button"
                className="btn btn-mint btn-sm"
                onClick={() => {
                  setBj(createInitialBlackjackState(500));
                  setSelectedBet(50);
                  onSoundClick();
                }}
              >
                {tr('Refill 500', 'شحن 500')}
              </button>
            ) : null}
          </div>
        )}
      </div>

      {/* CRAZY EIGHTS */}
      {subGame === 'CRAZY8' ? (
        <div className="stack-md stage-enter">
          {/* Opponents */}
          <div className="row-wrap" style={{ gap: 10 }}>
            {c8.players.slice(1).map((bot, idx) => {
              const isTurn = c8.currentPlayerIndex === idx + 1 && !c8.winnerId;
              return (
                <div
                  key={bot.id}
                  className={`card flex-1 stack-xs ${isTurn ? 'card-soft-primary' : ''}`}
                  style={{ minWidth: 120, padding: 10, textAlign: 'center' }}
                >
                  <strong className="small">{isArabic ? bot.nameAr : bot.name}</strong>
                  <span className="xs muted mono tabular-nums">
                    {tr(`${bot.hand.length} cards`, `${bot.hand.length} أوراق`)}
                  </span>
                </div>
              );
            })}
          </div>

          {/* Center Table */}
          <div className="tbl-center-area" dir="ltr">
            <button
              type="button"
              className="tbl-card is-back is-draw"
              disabled={!isMyTurnC8}
              onClick={() => {
                setC8((prev) => drawCrazyEightCard(prev));
                onSoundClick();
              }}
            >
              <span>+{c8.drawPile.length}</span>
            </button>
            <div className="stack-xs" style={{ alignItems: 'center', gap: 4 }}>
              <TableCard card={topC8} />
              <span
                className={`badge-pill ${SUIT_COLOR[c8.activeSuit] === 'red' ? 'card-soft-secondary' : ''}`}
                style={{ fontWeight: 800 }}
              >
                {SUIT_SYMBOL[c8.activeSuit]}{' '}
                {isArabic ? SUIT_NAME_AR[c8.activeSuit] : SUIT_NAME_EN[c8.activeSuit]}
              </span>
            </div>
          </div>

          <div className={`card ${c8.winnerId === 'you' ? 'card-soft-mint' : c8.winnerId ? 'card-soft-secondary' : 'card-soft-primary'}`} style={{ padding: 12, textAlign: 'center' }}>
            <strong className="small">
              {c8.winnerId
                ? c8.winnerId === 'you'
                  ? tr('🎉 You won Crazy Eights!', '🎉 فزت في ثمانية المجنونة!')
                  : tr(
                      `${c8.players.find((p) => p.id === c8.winnerId)?.name || 'Bot'} won!`,
                      `فاز ${c8.players.find((p) => p.id === c8.winnerId)?.nameAr || 'الخصم'}!`
                    )
                : isMyTurnC8
                ? hasPlayableC8
                  ? tr('Your turn — play a matching card or an 8!', 'دورك — العب ورقة مطابقة أو الرقم 8!')
                  : tr('No match — tap the draw pile!', 'لا يوجد تطابق — اسحب من الكومة!')
                : tr(c8.lastActionEn, c8.lastActionAr)}
            </strong>
          </div>

          {/* Wild 8 Suit Picker */}
          {pendingWildCardId ? (
            <div className="card card-soft-amber stack-xs stage-enter" style={{ padding: 12, textAlign: 'center' }}>
              <strong className="small">{tr('Choose the next suit for your Wild 8:', 'اختر النوع الجديد للورقة 8:')}</strong>
              <div className="row-wrap" style={{ justifyContent: 'center', gap: 8 }}>
                {SUITS.map((s) => (
                  <button
                    key={s}
                    type="button"
                    className="btn btn-outline btn-sm"
                    onClick={() => {
                      const card = myHandC8.find((c) => c.id === pendingWildCardId);
                      if (card) handlePlayC8Card(card, s);
                    }}
                  >
                    <span style={{ color: SUIT_COLOR[s] === 'red' ? '#DC2626' : 'inherit', fontSize: '1.1rem' }}>
                      {SUIT_SYMBOL[s]}
                    </span>{' '}
                    {isArabic ? SUIT_NAME_AR[s] : SUIT_NAME_EN[s]}
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          {/* Player Hand */}
          <div className="tbl-hand" dir="ltr">
            {myHandC8.map((card) => {
              const playable = isMyTurnC8 && canPlayCrazyEightCard(card, topC8, c8.activeSuit);
              return (
                <TableCard
                  key={card.id}
                  card={card}
                  highlight={playable}
                  disabled={!playable}
                  onClick={() => {
                    if (card.rank === 8) {
                      setPendingWildCardId(card.id);
                      onSoundClick();
                    } else {
                      handlePlayC8Card(card);
                    }
                  }}
                />
              );
            })}
          </div>
        </div>
      ) : (
        /* BLACKJACK 21 */
        <div className="stack-md stage-enter">
          <div className="card stack-sm" style={{ padding: 14, alignItems: 'center', textAlign: 'center' }}>
            <span className="xs muted" style={{ fontWeight: 800 }}>
              {tr('DEALER', 'الموزّع')} {bj.dealerHand.length > 0 ? `(${bjDealerVal})` : ''}
            </span>
            <div className="tbl-hand" dir="ltr" style={{ justifyContent: 'center' }}>
              {bj.dealerHand.map((c, i) => (
                <TableCard key={`${c.id}-${i}`} card={c} />
              ))}
            </div>
          </div>

          <div className="card stack-sm" style={{ padding: 14, alignItems: 'center', textAlign: 'center' }}>
            <span className="xs muted" style={{ fontWeight: 800 }}>
              {tr('YOUR HAND', 'يدك')} {bj.playerHand.length > 0 ? `(${bjPlayerVal})` : ''}
            </span>
            <div className="tbl-hand" dir="ltr" style={{ justifyContent: 'center' }}>
              {bj.playerHand.map((c, i) => (
                <TableCard key={`${c.id}-${i}`} card={c} />
              ))}
            </div>

            {bj.phase === 'RESULT' && bj.outcome ? (
              <div
                className={`badge-pill ${
                  bj.outcome === 'WIN' || bj.outcome === 'BLACKJACK'
                    ? 'card-soft-mint'
                    : bj.outcome === 'PUSH'
                    ? 'card-soft-amber'
                    : 'card-soft-secondary'
                }`}
                style={{ fontWeight: 800 }}
              >
                {bj.outcome === 'BLACKJACK'
                  ? tr('🎉 BLACKJACK! You won 1.5x!', '🎉 بلاك جاك 21! ربحت 1.5×!')
                  : bj.outcome === 'WIN'
                  ? tr(`🎉 You win +${bj.bet} chips!`, `🎉 ربحت +${bj.bet} عملة!`)
                  : bj.outcome === 'PUSH'
                  ? tr('🤝 Push — bet returned', '🤝 تعادل — استرداد الرهان')
                  : tr(`Dealer wins (-${bj.bet})`, `فاز الموزّع (-${bj.bet})`)}
              </div>
            ) : null}

            {bj.phase === 'PLAYER_TURN' ? (
              <div className="row-wrap" style={{ justifyContent: 'center', gap: 8 }}>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => {
                    const next = blackjackHit(bj);
                    setBj(next);
                    if (next.outcome === 'LOSE') onSoundError();
                    else onSoundClick();
                  }}
                >
                  {tr('Hit', 'سحب')}
                </button>
                <button
                  type="button"
                  className="btn btn-mint"
                  onClick={() => {
                    const next = blackjackStand(bj);
                    setBj(next);
                    if (next.outcome === 'WIN') onSoundSuccess();
                    else if (next.outcome === 'LOSE') onSoundError();
                    else onSoundClick();
                  }}
                >
                  {tr('Stand', 'توقّف')}
                </button>
                {bj.playerHand.length === 2 && bj.chips >= bj.bet * 2 ? (
                  <button
                    type="button"
                    className="btn btn-outline"
                    onClick={() => {
                      const next = blackjackDoubleDown(bj);
                      setBj(next);
                      if (next.outcome === 'WIN') onSoundSuccess();
                      else if (next.outcome === 'LOSE') onSoundError();
                      else onSoundClick();
                    }}
                  >
                    {tr('Double', 'مضاعفة')}
                  </button>
                ) : null}
              </div>
            ) : (
              <div className="stack-xs" style={{ alignItems: 'center', gap: 8 }}>
                <div className="row-wrap" style={{ justifyContent: 'center', gap: 6 }}>
                  {[25, 50, 100, 200].map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      className={`chip mono ${selectedBet === amt ? 'selected' : ''}`}
                      disabled={bj.chips < amt}
                      onClick={() => setSelectedBet(amt)}
                    >
                      🪙 {amt}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={bj.chips < 10}
                  onClick={() => {
                    const next = startBlackjackRound(bj, selectedBet);
                    setBj(next);
                    if (next.outcome === 'BLACKJACK') onSoundSuccess();
                    else onSoundClick();
                  }}
                >
                  {tr('Deal Cards', 'توزيع الأوراق')}
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
