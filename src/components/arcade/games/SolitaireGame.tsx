import React, { useEffect, useState } from 'react';
import {
  PlayingCard,
  SUIT_COLOR,
  SUIT_SYMBOL,
  SolitairePileRef,
  SolitaireState,
  autoMoveCardToFoundation,
  autoStepToFoundation,
  canAutoFinishSolitaire,
  createInitialSolitaireState,
  drawFromStock,
  moveSolitaireCards,
  rankLabel,
} from '../../../utils/solitaireEngine';

interface SolitaireGameProps {
  isArabic: boolean;
  onSoundClick: () => void;
  onSoundSuccess: () => void;
  onSoundError: () => void;
}

const CardFace: React.FC<{
  card: PlayingCard;
  selected?: boolean;
  compact?: boolean;
}> = ({ card, selected, compact }) => {
  const isRed = SUIT_COLOR[card.suit] === 'red';
  return (
    <span className={`sol-card-face ${isRed ? 'is-red' : 'is-black'} ${selected ? 'is-selected' : ''} ${compact ? 'is-compact' : ''}`}>
      <span className="sol-card-corner">
        <strong>{rankLabel(card.rank)}</strong>
        <span>{SUIT_SYMBOL[card.suit]}</span>
      </span>
      <span className="sol-card-center" aria-hidden="true">
        {SUIT_SYMBOL[card.suit]}
      </span>
    </span>
  );
};

export const SolitaireGame: React.FC<SolitaireGameProps> = ({
  isArabic,
  onSoundClick,
  onSoundSuccess,
  onSoundError,
}) => {
  const tr = (en: string, ar: string) => (isArabic ? ar : en);

  const [drawCount, setDrawCount] = useState<1 | 3>(1);
  const [snapshots, setSnapshots] = useState<SolitaireState[]>(() => [createInitialSolitaireState(1)]);
  const [selected, setSelected] = useState<SolitairePileRef | null>(null);
  const [elapsedSec, setElapsedSec] = useState(0);

  const state = snapshots[snapshots.length - 1];

  useEffect(() => {
    if (state.won) return;
    const id = window.setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [state.won]);

  const commit = (next: SolitaireState) => {
    setSnapshots((prev) => [...prev, next]);
    setSelected(null);
    if (next.won) onSoundSuccess();
    else onSoundClick();
  };

  const handleNewDeal = (dc: 1 | 3 = drawCount) => {
    setDrawCount(dc);
    setSnapshots([createInitialSolitaireState(dc)]);
    setSelected(null);
    setElapsedSec(0);
    onSoundClick();
  };

  const handleUndo = () => {
    if (snapshots.length <= 1) return;
    setSnapshots((prev) => prev.slice(0, prev.length - 1));
    setSelected(null);
    onSoundClick();
  };

  const handleDraw = () => {
    const next = drawFromStock(state);
    if (next === state) return;
    commit(next);
  };

  const handleSmartAuto = () => {
    let cur = state;
    let moved = false;
    for (let step = 0; step < 52; step++) {
      const next = autoStepToFoundation(cur);
      if (!next) break;
      cur = next;
      moved = true;
    }
    if (moved) {
      commit(cur);
    } else {
      onSoundError();
    }
  };

  const handleWasteClick = () => {
    if (state.waste.length === 0) return;
    if (selected?.zone === 'waste') {
      const auto = autoMoveCardToFoundation(state, { zone: 'waste' });
      if (auto) {
        commit(auto);
        return;
      }
      setSelected(null);
      return;
    }
    const auto = autoMoveCardToFoundation(state, { zone: 'waste' });
    if (auto && !selected) {
      setSelected({ zone: 'waste' });
      onSoundClick();
      return;
    }
    setSelected({ zone: 'waste' });
    onSoundClick();
  };

  const handleFoundationClick = (fIdx: number) => {
    if (selected) {
      const moved = moveSolitaireCards(state, selected, 'foundation', fIdx);
      if (moved) {
        commit(moved);
        return;
      }
      onSoundError();
      setSelected(null);
      return;
    }
    if (state.foundations[fIdx].length > 0) {
      setSelected({ zone: 'foundation', index: fIdx });
      onSoundClick();
    }
  };

  const handleTableauClick = (colIdx: number, cardIdx: number | null) => {
    const col = state.tableau[colIdx];
    if (selected) {
      const moved = moveSolitaireCards(state, selected, 'tableau', colIdx);
      if (moved) {
        commit(moved);
        return;
      }
      // Re-tap top card to try auto-foundation
      if (
        selected.zone === 'tableau' &&
        selected.index === colIdx &&
        selected.cardIndex === col.length - 1
      ) {
        const auto = autoMoveCardToFoundation(state, selected);
        if (auto) {
          commit(auto);
          return;
        }
      }
    }

    if (cardIdx === null || col.length === 0) {
      setSelected(null);
      return;
    }
    const card = col[cardIdx];
    if (!card.faceUp) return;

    // Select clicked card (or deselect if already selected)
    if (
      selected?.zone === 'tableau' &&
      selected.index === colIdx &&
      selected.cardIndex === cardIdx
    ) {
      setSelected(null);
    } else {
      setSelected({ zone: 'tableau', index: colIdx, cardIndex: cardIdx });
      onSoundClick();
    }
  };

  const mins = Math.floor(elapsedSec / 60);
  const secs = elapsedSec % 60;
  const formattedTime = `${mins}:${secs.toString().padStart(2, '0')}`;
  const canAuto = canAutoFinishSolitaire(state);

  return (
    <div dir={isArabic ? 'rtl' : 'ltr'} className={`stack-md stage-enter ${isArabic ? 'arabic-text' : ''}`} data-testid="solitaire-game">
      <div className="card stack-sm" style={{ padding: 12 }}>
        <div className="row-between row-wrap" style={{ gap: 8 }}>
          <div className="row-wrap" style={{ gap: 6 }}>
            <button
              type="button"
              className={`chip ${drawCount === 1 ? 'selected' : ''}`}
              aria-pressed={drawCount === 1}
              onClick={() => handleNewDeal(1)}
            >
              {tr('Draw 1', 'سحب 1')}
            </button>
            <button
              type="button"
              className={`chip ${drawCount === 3 ? 'selected' : ''}`}
              aria-pressed={drawCount === 3}
              onClick={() => handleNewDeal(3)}
            >
              {tr('Draw 3', 'سحب 3')}
            </button>
            <span dir="ltr" className="badge-pill mono tabular-nums">
              ⏱ {formattedTime} · {tr('Moves', 'حركات')} {state.moves}
            </span>
          </div>
          <div className="row-wrap" style={{ gap: 6 }}>
            <button type="button" className={`btn btn-sm ${canAuto ? 'btn-mint' : 'btn-outline'}`} onClick={handleSmartAuto}>
              {tr('⚡ Auto-Stack', '⚡ تكديس تلقائي')}
            </button>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              disabled={snapshots.length <= 1}
              onClick={handleUndo}
            >
              {tr('↩ Undo', '↩ تراجع')}
            </button>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => handleNewDeal()}>
              {tr('New Deal', 'توزيع جديد')}
            </button>
          </div>
        </div>
        <span className="xs muted">
          {tr(
            'Tap a card to select, then tap its destination column or foundation. Double-tap the top card to send it home.',
            'اضغط لاختيار البطاقة ثم اضغط على العمود أو الكومة الهدف. اضغط مرتين لإرسال البطاقة العليا تلقائياً.'
          )}
        </span>
      </div>

      {state.won ? (
        <div className="card card-soft-mint row-between row-wrap stage-enter" style={{ padding: 14 }}>
          <strong style={{ fontSize: '1.05rem' }}>
            {tr(`🎉 You won Solitaire in ${state.moves} moves (${formattedTime})!`, `🎉 فزت في سوليتير خلال ${state.moves} حركة (${formattedTime})!`)}
          </strong>
          <button type="button" className="btn btn-mint btn-sm" onClick={() => handleNewDeal()}>
            {tr('Play Again', 'العب مجدداً')}
          </button>
        </div>
      ) : null}

      {/* Table (always LTR layout for card alignment) */}
      <div className="sol-table" dir="ltr">
        {/* Top Row: Stock, Waste, spacer, 4 Foundations */}
        <div className="sol-top-row">
          <div className="sol-stock-group">
            <button
              type="button"
              className={`sol-slot sol-stock-btn ${state.stock.length > 0 ? 'has-cards' : ''}`}
              aria-label={tr('Draw from stock pile', 'سحب من كومة البطاقات')}
              onClick={handleDraw}
            >
              {state.stock.length > 0 ? (
                <span className="sol-card-back">
                  <span className="mono">{state.stock.length}</span>
                </span>
              ) : (
                <span style={{ fontSize: '1.4rem', opacity: 0.7 }}>↻</span>
              )}
            </button>

            <button
              type="button"
              className="sol-slot"
              aria-label={tr('Waste pile', 'البطاقات المسحوبة')}
              onClick={handleWasteClick}
              disabled={state.waste.length === 0}
            >
              {state.waste.length > 0 ? (
                <CardFace
                  card={state.waste[state.waste.length - 1]}
                  selected={selected?.zone === 'waste'}
                />
              ) : (
                <span className="sol-slot-hint">—</span>
              )}
            </button>
          </div>

          <div className="sol-foundations-group">
            {state.foundations.map((pile, fIdx) => (
              <button
                key={fIdx}
                type="button"
                className="sol-slot sol-foundation-slot"
                aria-label={`${tr('Foundation', 'كومة الأساس')} ${fIdx + 1}`}
                onClick={() => handleFoundationClick(fIdx)}
              >
                {pile.length > 0 ? (
                  <CardFace
                    card={pile[pile.length - 1]}
                    selected={selected?.zone === 'foundation' && selected.index === fIdx}
                  />
                ) : (
                  <span className="sol-slot-hint">A</span>
                )}
              </button>
            ))}
          </div>
        </div>

        {/* 7 Tableau Columns */}
        <div className="sol-tableau">
          {state.tableau.map((col, colIdx) => (
            <div key={colIdx} className="sol-col">
              {col.length === 0 ? (
                <button
                  type="button"
                  className="sol-slot sol-empty-col"
                  aria-label={`${tr('Empty column', 'عمود فارغ')} ${colIdx + 1}`}
                  onClick={() => handleTableauClick(colIdx, null)}
                >
                  <span className="sol-slot-hint">K</span>
                </button>
              ) : (
                col.map((card, cardIdx) => {
                  const isSel =
                    selected?.zone === 'tableau' &&
                    selected.index === colIdx &&
                    cardIdx >= selected.cardIndex;
                  const topOffset = cardIdx * (card.faceUp ? 22 : 11);
                  return (
                    <button
                      key={card.id}
                      type="button"
                      className={`sol-tableau-card ${card.faceUp ? 'is-up' : 'is-down'}`}
                      style={{ top: topOffset, zIndex: cardIdx + 1 }}
                      aria-label={card.faceUp ? `${rankLabel(card.rank)}${SUIT_SYMBOL[card.suit]}` : tr('Face-down card', 'بطاقة مقلوبة')}
                      onClick={() => handleTableauClick(colIdx, cardIdx)}
                    >
                      {card.faceUp ? (
                        <CardFace card={card} selected={isSel} compact />
                      ) : (
                        <span className="sol-card-back is-compact" />
                      )}
                    </button>
                  );
                })
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
