import React, { useEffect, useRef, useState } from 'react';
import {
  UNO_COLORS,
  UNO_COLOR_NAME_AR,
  UNO_COLOR_NAME_EN,
  UnoCard,
  UnoColor,
  UnoHintResult,
  UnoState,
  callUnoForYou,
  canPlayUnoCard,
  createUnoGame,
  drawUnoCard,
  playUnoCard,
  stepUnoBotTurn,
  suggestUnoHint,
  unoCardLabel,
} from '../../../utils/unoEngine';
import {
  TabletopGameStats,
  TabletopMatchResult,
  TabletopOutcome,
} from '../../../utils/tabletopGamification';
import {
  TabletopRoomDoc,
  createTabletopRoom,
  deleteTabletopRoom,
  joinTabletopRoom,
  pushTabletopRoomState,
  subscribeTabletopRoom,
} from '../../../services/tabletopSyncService';
import { auth } from '../../../firebase';
import { TabletopRoomBar } from './TabletopRoomBar';
import { TabletopRecapBanner } from './TabletopRecapBanner';

interface UnoGameProps {
  playerName: string;
  botNames?: string[];
  isArabic: boolean;
  isSignedIn?: boolean;
  stats?: TabletopGameStats;
  onRecordOutcome?: (outcome: TabletopOutcome, difficultyBonus?: number) => TabletopMatchResult;
  onSoundClick: () => void;
  onSoundSuccess: () => void;
  onSoundError: () => void;
  onToast?: (msg: string, kind?: 'info' | 'error') => void;
  onSignIn?: () => void;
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
  hinted?: boolean;
  disabled?: boolean;
  onClick?: () => void;
}> = ({ card, playable, hinted, disabled, onClick }) => {
  const cls = `uno-card ${colorClass(card.color)} ${playable ? 'is-playable' : ''} ${hinted ? 'is-hinted' : ''}`;
  const label = unoCardLabel(card);
  const sub =
    card.kind === 'SKIP'
      ? 'SKIP'
      : card.kind === 'REVERSE'
      ? 'REV'
      : card.kind === 'WILD' || card.kind === 'WILD4'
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
  isSignedIn = false,
  stats,
  onRecordOutcome,
  onSoundClick,
  onSoundSuccess,
  onSoundError,
  onToast,
  onSignIn,
}) => {
  const tr = (en: string, ar: string) => (isArabic ? ar : en);
  const [botCount, setBotCount] = useState<1 | 2 | 3>(2);
  const [showGuide, setShowGuide] = useState(false);
  const [state, setState] = useState<UnoState>(() =>
    createUnoGame({ botCount: 2, playerName: playerName || 'You', botNames })
  );
  const [pendingWildId, setPendingWildId] = useState<string | null>(null);
  const [hint, setHint] = useState<UnoHintResult | null>(null);
  const [matchResult, setMatchResult] = useState<TabletopMatchResult | null>(null);
  const recordedWinnerRef = useRef<string | null>(null);

  // Live Firestore room sync
  const [activeRoom, setActiveRoom] = useState<TabletopRoomDoc | null>(null);
  const [roomBusy, setRoomBusy] = useState(false);
  const moveCounterRef = useRef(0);
  const myUid = auth.currentUser?.uid || '';

  useEffect(() => {
    if (!activeRoom?.roomCode) return;
    const unsub = subscribeTabletopRoom(
      activeRoom.roomCode,
      (doc) => {
        if (!doc) {
          setActiveRoom(null);
          return;
        }
        setActiveRoom(doc);
        if (doc.moveCount !== moveCounterRef.current) {
          moveCounterRef.current = doc.moveCount;
          try {
            const parsed = JSON.parse(doc.stateJson) as UnoState;
            if (parsed && Array.isArray(parsed.players)) {
              setState(parsed);
              setHint(null);
            }
          } catch {
            // Ignore malformed sync payload
          }
        }
      },
      () => onToast?.(tr('Sync connection interrupted.', 'انقطع الاتصال بالمزامنة.'), 'error')
    );
    return () => unsub();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeRoom?.roomCode]);

  const syncNextState = (next: UnoState) => {
    if (!activeRoom) return;
    moveCounterRef.current += 1;
    void pushTabletopRoomState({
      roomCode: activeRoom.roomCode,
      state: next,
      moveCount: moveCounterRef.current,
      status: next.winnerId ? 'FINISHED' : 'ACTIVE',
      winnerName: next.winnerId
        ? next.players.find((p) => p.id === next.winnerId)?.name || 'Winner'
        : '',
    });
  };

  // Record match outcome & XP cleanly on win/loss
  useEffect(() => {
    if (!state.winnerId || recordedWinnerRef.current === state.winnerId) return;
    recordedWinnerRef.current = state.winnerId;
    const outcome: TabletopOutcome = state.winnerId === 'you' ? 'WIN' : 'LOSS';
    if (onRecordOutcome) {
      setMatchResult(onRecordOutcome(outcome, botCount * 6));
    }
    if (outcome === 'WIN') onSoundSuccess();
    else onSoundError();
  }, [botCount, onRecordOutcome, onSoundError, onSoundSuccess, state.winnerId]);

  useEffect(() => {
    if (state.winnerId) return;
    const cur = state.players[state.currentPlayerIndex];
    if (!cur?.isBot) return;
    if (activeRoom && activeRoom.hostUid !== myUid) return;
    const timer = window.setTimeout(() => {
      const next = stepUnoBotTurn(state);
      setState(next);
      syncNextState(next);
      if (next.winnerId) onSoundError();
      else onSoundClick();
    }, 620);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeRoom, myUid, onSoundClick, onSoundError, state]);

  const handleHostRoom = async () => {
    setRoomBusy(true);
    try {
      const fresh = createUnoGame({ botCount, playerName: playerName || 'You', botNames });
      const doc = await createTabletopRoom({
        gameKind: 'UNO',
        hostName: playerName || 'Host',
        initialState: fresh,
      });
      moveCounterRef.current = 0;
      setState(fresh);
      setPendingWildId(null);
      setHint(null);
      setMatchResult(null);
      recordedWinnerRef.current = null;
      setActiveRoom(doc);
      onSoundSuccess();
      onToast?.(tr(`UNO room created! PIN: ${doc.roomCode}`, `تم إنشاء غرفة أونو! الرمز: ${doc.roomCode}`), 'info');
    } catch (err) {
      onToast?.(err instanceof Error ? err.message : tr('Unable to host room.', 'تعذّر إنشاء الغرفة.'), 'error');
    } finally {
      setRoomBusy(false);
    }
  };

  const handleJoinRoom = async (roomCode: string) => {
    setRoomBusy(true);
    try {
      const doc = await joinTabletopRoom({
        roomCode,
        nickname: playerName || 'Player',
        expectedGameKind: 'UNO',
      });
      moveCounterRef.current = doc.moveCount;
      setActiveRoom(doc);
      try {
        const parsed = JSON.parse(doc.stateJson) as UnoState;
        if (parsed && Array.isArray(parsed.players)) setState(parsed);
      } catch {
        // Keep current game
      }
      onSoundSuccess();
    } catch (err) {
      onToast?.(err instanceof Error ? err.message : tr('Unable to join room.', 'تعذّر الانضمام.'), 'error');
    } finally {
      setRoomBusy(false);
    }
  };

  const handleLeaveRoom = async () => {
    if (!activeRoom) return;
    setRoomBusy(true);
    try {
      if (activeRoom.hostUid === myUid) await deleteTabletopRoom(activeRoom.roomCode);
      setActiveRoom(null);
      onSoundClick();
    } finally {
      setRoomBusy(false);
    }
  };

  const handleNewGame = (count: 1 | 2 | 3 = botCount) => {
    setBotCount(count);
    const fresh = createUnoGame({ botCount: count, playerName: playerName || 'You', botNames });
    setState(fresh);
    setPendingWildId(null);
    setHint(null);
    setMatchResult(null);
    recordedWinnerRef.current = null;
    syncNextState(fresh);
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
    setHint(null);
    syncNextState(next);
    if (next.winnerId === 'you') onSoundSuccess();
    else onSoundClick();
  };

  const handleHint = () => {
    const h = suggestUnoHint(state, 0);
    if (!h) return;
    setHint(h);
    onSoundClick();
  };

  const topCard = state.discardPile[state.discardPile.length - 1];
  const isMyTurn = state.currentPlayerIndex === 0 && !state.winnerId;
  const myHand = state.players[0]?.hand || [];
  const hasPlayable = myHand.some((c) => canPlayUnoCard(c, topCard, state.activeColor));
  const showUnoBtn = myHand.length === 2 || (myHand.length === 1 && !state.unoCalledByYou);

  return (
    <div dir={isArabic ? 'rtl' : 'ltr'} className={`stack-md stage-enter ${isArabic ? 'arabic-text' : ''}`} data-testid="uno-game">
      <TabletopRoomBar
        gameKind="UNO"
        isArabic={isArabic}
        isSignedIn={isSignedIn}
        playerName={playerName || 'Player'}
        activeRoom={activeRoom}
        busy={roomBusy}
        onHostRoom={handleHostRoom}
        onJoinRoom={handleJoinRoom}
        onLeaveRoom={handleLeaveRoom}
        onToast={onToast}
        onSignIn={onSignIn}
      />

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
            <span className="badge-pill" style={{ fontWeight: 800 }}>
              <bdi dir="ltr">{state.direction === 1 ? '↻' : '↺'}</bdi> {tr('Order', 'الاتجاه')}
            </span>
          </div>
          <div className="row-wrap" style={{ gap: 6 }}>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              data-testid="uno-hint-btn"
              disabled={!isMyTurn}
              onClick={handleHint}
            >
              {tr('💡 Hint', '💡 تلميح')}
            </button>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              aria-expanded={showGuide}
              onClick={() => setShowGuide((g) => !g)}
            >
              {tr('📖 Guide', '📖 دليل')}
            </button>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => handleNewGame()}>
              {tr('New Game', 'جديد')}
            </button>
          </div>
        </div>

        {hint ? (
          <div className="card card-soft-amber row-between row-wrap stage-enter" style={{ padding: '8px 12px', gap: 8 }} data-testid="uno-hint-banner">
            <span className="xs" style={{ fontWeight: 700 }}>
              💡 {isArabic ? hint.reasonAr : hint.reasonEn}
            </span>
            <button type="button" className="btn-ghost xs" onClick={() => setHint(null)}>
              ✕
            </button>
          </div>
        ) : null}
      </div>

      {/* End-of-Match Recap Banner */}
      {state.winnerId ? (
        <TabletopRecapBanner
          outcome={state.winnerId === 'you' ? 'WIN' : 'LOSS'}
          titleEn={
            state.winnerId === 'you'
              ? 'UNO! You Emptied Your Hand & Won!'
              : `${state.players.find((p) => p.id === state.winnerId)?.name || 'Opponent'} Won This Round`
          }
          titleAr={
            state.winnerId === 'you'
              ? 'أونو! أنهيت أوراقك وفزت!'
              : `فاز ${state.players.find((p) => p.id === state.winnerId)?.nameAr || 'الخصم'} بهذه الجولة`
          }
          xpEarned={matchResult?.xpEarned ?? 16}
          stats={matchResult?.stats ?? stats ?? { gameId: 'UNO', gamesPlayed: 1, wins: 0, losses: 0, draws: 0, currentStreak: 0, bestStreak: 0, totalXp: 0 }}
          isNewBestStreak={matchResult?.isNewBestStreak}
          isArabic={isArabic}
          onRematch={() => handleNewGame()}
        />
      ) : null}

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
              <span className="xs muted tabular-nums">
                <bdi dir="ltr" className="mono">{bot.hand.length}</bdi> {tr('cards', 'أوراق')}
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
            const next = drawUnoCard(state);
            setState(next);
            setHint(null);
            syncNextState(next);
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
              const next = callUnoForYou(state);
              setState(next);
              syncNextState(next);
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
                className={`uno-color-btn ${colorClass(c)} ${hint?.recommendedColor === c ? 'is-hinted' : ''}`}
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
          const hinted = hint?.cardId === card.id;
          return (
            <UnoCardView
              key={card.id}
              card={card}
              playable={playable}
              hinted={hinted}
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
