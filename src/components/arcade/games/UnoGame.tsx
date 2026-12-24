import React, { useEffect, useState } from 'react';
import {
  UNO_COLORS,
  UNO_COLOR_NAME_AR,
  UNO_COLOR_NAME_EN,
  UnoCard,
  UnoColor,
  UnoState,
  callUnoForYou,
  canPlayUnoCard,
  createUnoGame,
  drawUnoCard,
  playUnoCard,
  stepUnoBotTurn,
  unoCardLabel,
} from '../../../utils/unoEngine';

interface UnoGameProps {
  playerName: string;
  botNames?: string[];
  isArabic: boolean;
  onSoundClick: () => void;
  onSoundSuccess: () => void;
  onSoundError: () => void;
}

const colorClass = (color: UnoColor | 'WILD'): string => {
  switch (color) {
    case 'RED':
      return 'is-red';
    case 'BLUE':
      return 'is-blue';
    case 'GREEN':
      return 'is-green';
    case 'YELLOW':
      return 'is-yellow';
    default:
      return 'is-wild';
  }
};

const UnoCardView: React.FC<{
  card: UnoCard;
  playable?: boolean;
  disabled?: boolean;
  onClick?: () => void;
}> = ({ card, playable, disabled, onClick }) => {
  const cls = `uno-card ${colorClass(card.color)} ${playable ? 'is-playable' : ''}`;
  const label = unoCardLabel(card);
  const sub =
    card.kind === 'SKIP'
      ? 'SKIP'
      : card.kind === 'REVERSE'
      ? 'REV'
      : card.kind === 'WILD'
      ? 'WILD'
      : card.kind === 'WILD4'
      ? 'WILD'
      : '';

  if (onClick) {
    return (
      <button type="button" className={cls} disabled={disabled} onClick={onClick}>
        <span className="uno-card-oval">
          <span className="uno-card-val">{label}</span>
          {sub ? <span className="uno-card-sub">{sub}</span> : null}
        </span>
      </button>
    );
  }
  return (
    <div className={cls}>
      <span className="uno-card-oval">
        <span className="uno-card-val">{label}</span>
        {sub ? <span className="uno-card-sub">{sub}</span> : null}
      </span>
    </div>
  );
};

export const UnoGame: React.FC<UnoGameProps> = ({
  playerName,
  botNames = [],
  isArabic,
  onSoundClick,
  onSoundSuccess,
  onSoundError,
}) => {
  const tr = (en: string, ar: string) => (isArabic ? ar : en);
  const [botCount, setBotCount] = useState<1 | 2 | 3>(2);
  const [showGuide, setShowGuide] = useState(true);
  const [state, setState] = useState<UnoState>(() =>
    createUnoGame({ botCount: 2, playerName: playerName || 'You', botNames })
  );
  const [pendingWildId, setPendingWildId] = useState<string | null>(null);

  useEffect(() => {
    if (state.winnerId) return;
    const cur = state.players[state.currentPlayerIndex];
    if (!cur?.isBot) return;
    const timer = window.setTimeout(() => {
      const next = stepUnoBotTurn(state);
      setState(next);
      if (next.winnerId) onSoundError();
      else onSoundClick();
    }, 620);
    return () => window.clearTimeout(timer);
  }, [onSoundClick, onSoundError, state]);

  const handleNewGame = (count: 1 | 2 | 3 = botCount) => {
    setBotCount(count);
    setState(createUnoGame({ botCount: count, playerName: playerName || 'You', botNames }));
    setPendingWildId(null);
    onSoundClick();
  };

  const handlePlayCard = (card: UnoCard, chosenColor?: UnoColor) => {
    const next = playUnoCard(state, card.id, chosenColor);
    if (!next) {
      onSoundError();
      return;
    }
    setState(next);
    setPendingWildId(null);
    if (next.winnerId === 'you') onSoundSuccess();
    else onSoundClick();
  };

  const topCard = state.discardPile[state.discardPile.length - 1];
  const isMyTurn = state.currentPlayerIndex === 0 && !state.winnerId;
  const myHand = state.players[0]?.hand || [];
  const hasPlayable = myHand.some((c) => canPlayUnoCard(c, topCard, state.activeColor));
  const showUnoBtn = myHand.length === 2 || (myHand.length === 1 && !state.unoCalledByYou);

  return (
    <div dir={isArabic ? 'rtl' : 'ltr'} className={`stack-md stage-enter ${isArabic ? 'arabic-text' : ''}`} data-testid="uno-game">
      {/* Controls Bar */}
      <div className="card stack-sm" style={{ padding: 12 }}>
        <div className="row-between row-wrap" style={{ gap: 8 }}>
          <div className="row-wrap" style={{ gap: 6 }}>
            {([1, 2, 3] as const).map((n) => (
              <button
                key={n}
                type="button"
                className={`chip ${botCount === n ? 'selected' : ''}`}
                aria-pressed={botCount === n}
                onClick={() => handleNewGame(n)}
              >
                {tr(`${n} Bot${n > 1 ? 's' : ''}`, `${n} خصم`)}
              </button>
            ))}
            <span className="badge-pill mono" style={{ fontWeight: 800 }}>
              {state.direction === 1 ? '↻' : '↺'} {tr('Order', 'الاتجاه')}
            </span>
          </div>
          <div className="row-wrap" style={{ gap: 6 }}>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              aria-expanded={showGuide}
              onClick={() => setShowGuide((g) => !g)}
            >
              {tr('📖 Guide', '📖 دليل أونو')}
            </button>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => handleNewGame()}>
              {tr('New Game', 'لعبة جديدة')}
            </button>
          </div>
        </div>
      </div>

      {/* Built-in Interactive Bilingual UNO Guide */}
      {showGuide ? (
        <div className="card card-soft-primary stack-xs stage-enter" style={{ padding: 12 }} data-testid="uno-guide">
          <div className="row-between">
            <strong className="small">{tr('📖 UNO Quick Guide & Action Cards', '📖 دليل أونو السريع وبطاقات الأكشن')}</strong>
            <button type="button" className="btn-ghost xs" onClick={() => setShowGuide(false)}>
              {tr('Hide', 'إخفاء')}
            </button>
          </div>
          <div className="uno-guide-grid">
            <div className="uno-guide-item">
              <span className="uno-guide-badge is-red">7</span>
              <span className="xs">{tr('Match Color or Number', 'طابق اللون أو الرقم')}</span>
            </div>
            <div className="uno-guide-item">
              <span className="uno-guide-badge is-blue">⊘</span>
              <span className="xs">{tr('Skip next player', 'تخطّي اللاعب التالي')}</span>
            </div>
            <div className="uno-guide-item">
              <span className="uno-guide-badge is-green">⇄</span>
              <span className="xs">{tr('Reverse turn order', 'عكس اتجاه اللعب')}</span>
            </div>
            <div className="uno-guide-item">
              <span className="uno-guide-badge is-yellow">+2</span>
              <span className="xs">{tr('Next draws 2 & skips', 'يسحب التالي 2 ويتخطّى')}</span>
            </div>
            <div className="uno-guide-item">
              <span className="uno-guide-badge is-wild">★</span>
              <span className="xs">{tr('Wild: pick any color', 'تغيير اللون: اختر أي لون')}</span>
            </div>
            <div className="uno-guide-item">
              <span className="uno-guide-badge is-wild">+4</span>
              <span className="xs">{tr('Wild +4: pick color + draw 4', 'تغيير اللون + سحب 4 أوراق')}</span>
            </div>
          </div>
        </div>
      ) : null}

      {/* Opponents Row */}
      <div className="row-wrap" style={{ gap: 10 }}>
        {state.players.slice(1).map((bot, idx) => {
          const isTurn = state.currentPlayerIndex === idx + 1 && !state.winnerId;
          return (
            <div
              key={bot.id}
              className={`card flex-1 stack-xs ${isTurn ? 'card-soft-primary' : ''}`}
              style={{ minWidth: 110, padding: 10, textAlign: 'center' }}
            >
              <strong className="small">{isArabic ? bot.nameAr : bot.name}</strong>
              <span className="xs muted mono tabular-nums">
                {tr(`${bot.hand.length} cards`, `${bot.hand.length} أوراق`)}
                {bot.hand.length === 1 ? ' · UNO!' : ''}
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
          disabled={!isMyTurn}
          onClick={() => {
            setState((prev) => drawUnoCard(prev));
            onSoundClick();
          }}
        >
          <span>+{state.drawPile.length}</span>
        </button>

        <div className="stack-xs" style={{ alignItems: 'center', gap: 6 }}>
          <UnoCardView card={topCard} />
          <span className={`uno-color-pill ${colorClass(state.activeColor)}`}>
            {isArabic ? UNO_COLOR_NAME_AR[state.activeColor] : UNO_COLOR_NAME_EN[state.activeColor]}
          </span>
        </div>
      </div>

      {/* Status Banner + UNO Call Button */}
      <div
        className={`card row-between row-wrap ${
          state.winnerId === 'you'
            ? 'card-soft-mint'
            : state.winnerId
            ? 'card-soft-secondary'
            : 'card-soft-primary'
        }`}
        style={{ padding: 12, gap: 8 }}
      >
        <strong className="small">
          {state.winnerId
            ? state.winnerId === 'you'
              ? tr('🎉 UNO! You emptied your hand and won!', '🎉 أونو! أنهيت أوراقك وفزت!')
              : tr(
                  `${state.players.find((p) => p.id === state.winnerId)?.name || 'Opponent'} won!`,
                  `فاز ${state.players.find((p) => p.id === state.winnerId)?.nameAr || 'الخصم'}!`
                )
            : isMyTurn
            ? hasPlayable
              ? tr('Your turn — play a matching color, number, or Wild card!', 'دورك — العب ورقة مطابقة أو ورقة تغيير لون!')
              : tr('No match — tap the draw pile!', 'لا يوجد تطابق — اسحب ورقة!')
            : tr(state.lastActionEn, state.lastActionAr)}
        </strong>

        {!state.winnerId && showUnoBtn ? (
          <button
            type="button"
            className={`btn btn-sm ${state.unoCalledByYou ? 'btn-mint' : 'btn-primary'}`}
            onClick={() => {
              setState((prev) => callUnoForYou(prev));
              onSoundSuccess();
            }}
          >
            {state.unoCalledByYou ? tr('✓ UNO Called!', '✓ قلت أونو!') : 'UNO!'}
          </button>
        ) : null}
      </div>

      {/* Wild Color Picker */}
      {pendingWildId ? (
        <div className="card card-soft-amber stack-xs stage-enter" style={{ padding: 12, textAlign: 'center' }}>
          <strong className="small">{tr('Choose the next color:', 'اختر اللون الجديد:')}</strong>
          <div className="row-wrap" style={{ justifyContent: 'center', gap: 8 }}>
            {UNO_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                className={`uno-color-btn ${colorClass(c)}`}
                onClick={() => {
                  const card = myHand.find((x) => x.id === pendingWildId);
                  if (card) handlePlayCard(card, c);
                }}
              >
                {isArabic ? UNO_COLOR_NAME_AR[c] : UNO_COLOR_NAME_EN[c]}
              </button>
            ))}
          </div>
        </div>
      ) : null}

      {/* Player Hand */}
      <div className="tbl-hand" dir="ltr">
        {myHand.map((card) => {
          const playable = isMyTurn && canPlayUnoCard(card, topCard, state.activeColor);
          return (
            <UnoCardView
              key={card.id}
              card={card}
              playable={playable}
              disabled={!playable}
              onClick={() => {
                if (card.color === 'WILD') {
                  setPendingWildId(card.id);
                  onSoundClick();
                } else {
                  handlePlayCard(card);
                }
              }}
            />
          );
        })}
      </div>
    </div>
  );
};
