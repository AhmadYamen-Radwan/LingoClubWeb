import React, { useEffect, useRef, useState } from 'react';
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
  TarneebHintResult,
  TarneebState,
  chooseBotTarneebCard,
  chooseTarneebTrump,
  createInitialTarneebState,
  getBestSuitForHand,
  getPlayableTarneebCards,
  playTarneebCard,
  submitTarneebBid,
  suggestBotBid,
  suggestTarneebHint,
} from '../../../utils/tarneebEngine';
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

interface TarneebGameProps {
  playerName: string;
  partnerName?: string;
  eastName?: string;
  westName?: string;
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

const CardChip: React.FC<{
  card: PlayingCard;
  playable?: boolean;
  hinted?: boolean;
  disabled?: boolean;
  onClick?: () => void;
}> = ({ card, playable, hinted, disabled, onClick }) => {
  const isRed = SUIT_COLOR[card.suit] === 'red';
  const cls = `tbl-card ${isRed ? 'is-red' : 'is-black'} ${playable ? 'is-playable' : ''} ${hinted ? 'is-hinted' : ''}`;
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
  const [undoStack, setUndoStack] = useState<TarneebState[]>([]);
  const [hint, setHint] = useState<TarneebHintResult | null>(null);
  const [matchResult, setMatchResult] = useState<TabletopMatchResult | null>(null);
  const recordedHandRef = useRef<number>(-1);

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
            const parsed = JSON.parse(doc.stateJson) as TarneebState;
            if (parsed && Array.isArray(parsed.seats)) {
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

  const syncNextState = (next: TarneebState) => {
    if (!activeRoom) return;
    moveCounterRef.current += 1;
    void pushTabletopRoomState({
      roomCode: activeRoom.roomCode,
      state: next,
      moveCount: moveCounterRef.current,
      status: next.phase === 'MATCH_OVER' ? 'FINISHED' : 'ACTIVE',
      winnerName:
        next.phase === 'MATCH_OVER'
          ? next.winnerTeam === 'A'
            ? 'Team A'
            : 'Team B'
          : '',
    });
  };

  // Record match outcome & XP cleanly on MATCH_OVER
  useEffect(() => {
    if (state.phase !== 'MATCH_OVER') return;
    if (recordedHandRef.current === state.handNumber) return;
    recordedHandRef.current = state.handNumber;
    const outcome: TabletopOutcome = state.winnerTeam === 'A' ? 'WIN' : 'LOSS';
    if (onRecordOutcome) {
      setMatchResult(onRecordOutcome(outcome, targetScore === 41 ? 15 : 5));
    }
    if (outcome === 'WIN') onSoundSuccess();
    else onSoundError();
  }, [onRecordOutcome, onSoundError, onSoundSuccess, state.handNumber, state.phase, state.winnerTeam, targetScore]);

  // Automate bot turns for bidding, trump choice, and trick plays
  useEffect(() => {
    const activeSeat = state.seats[state.turnSeat];
    if (!activeSeat?.isBot) return;
    if (state.phase === 'HAND_OVER' || state.phase === 'MATCH_OVER') return;
    // In live rooms, only the host drives bot seats to avoid duplicate writes
    if (activeRoom && activeRoom.hostUid !== myUid) return;

    const timer = window.setTimeout(() => {
      if (state.phase === 'BIDDING') {
        const bid = suggestBotBid(activeSeat.hand, state.highestBid);
        const next = submitTarneebBid(state, state.turnSeat, bid);
        setState(next);
        syncNextState(next);
        onSoundClick();
      } else if (state.phase === 'CHOOSE_TRUMP') {
        const suit = getBestSuitForHand(activeSeat.hand);
        const next = chooseTarneebTrump(state, suit);
        setState(next);
        syncNextState(next);
        onSoundClick();
      } else if (state.phase === 'PLAYING') {
        const card = chooseBotTarneebCard(state, state.turnSeat);
        if (card) {
          const next = playTarneebCard(state, state.turnSeat, card.id);
          if (next) {
            setState(next);
            syncNextState(next);
            onSoundClick();
          }
        }
      }
    }, 520);

    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeRoom, myUid, onSoundClick, state]);

  const handleHostRoom = async () => {
    setRoomBusy(true);
    try {
      const initial = createInitialTarneebState({
        playerName: playerName || 'You',
        partnerName: partnerName || 'Partner',
        eastName: eastName || 'East',
        westName: westName || 'West',
        targetScore,
      });
      const doc = await createTabletopRoom({
        gameKind: 'TARNEEB',
        hostName: playerName || 'Host',
        initialState: initial,
      });
      moveCounterRef.current = 0;
      setState(initial);
      setUndoStack([]);
      setHint(null);
      setMatchResult(null);
      recordedHandRef.current = -1;
      setActiveRoom(doc);
      onSoundSuccess();
      onToast?.(tr(`Tarneeb room created! PIN: ${doc.roomCode}`, `تم إنشاء غرفة طرنيب! الرمز: ${doc.roomCode}`), 'info');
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
        expectedGameKind: 'TARNEEB',
      });
      moveCounterRef.current = doc.moveCount;
      setActiveRoom(doc);
      try {
        const parsed = JSON.parse(doc.stateJson) as TarneebState;
        if (parsed && Array.isArray(parsed.seats)) setState(parsed);
      } catch {
        // Keep current hand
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

  const handleNewMatch = (nextTarget: 31 | 41 = targetScore) => {
    setTargetScore(nextTarget);
    const fresh = createInitialTarneebState({
      playerName: playerName || 'You',
      partnerName: partnerName || 'Partner',
      eastName: eastName || 'East',
      westName: westName || 'West',
      targetScore: nextTarget,
    });
    setState(fresh);
    setUndoStack([]);
    setHint(null);
    setMatchResult(null);
    recordedHandRef.current = -1;
    syncNextState(fresh);
    onSoundClick();
  };

  const handleNextHand = () => {
    const next = createInitialTarneebState({
      playerName: playerName || 'You',
      partnerName: partnerName || 'Partner',
      eastName: eastName || 'East',
      westName: westName || 'West',
      targetScore: state.targetScore,
      scores: state.scores,
      handNumber: state.handNumber + 1,
      dealerSeat: (state.dealerSeat + 1) % 4,
    });
    setState(next);
    setUndoStack([]);
    setHint(null);
    syncNextState(next);
    onSoundSuccess();
  };

  const handleUndo = () => {
    if (undoStack.length === 0 || activeRoom) return;
    const prevSnapshot = undoStack[undoStack.length - 1];
    setUndoStack((prev) => prev.slice(0, -1));
    setState(prevSnapshot);
    setHint(null);
    onSoundClick();
  };

  const handleHint = () => {
    const h = suggestTarneebHint(state, 0);
    if (!h) return;
    setHint(h);
    onSoundClick();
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
      <TabletopRoomBar
        gameKind="TARNEEB"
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

      {/* Header & Scoreboard */}
      <div className="card stack-sm" style={{ padding: 12 }}>
        <div className="row-between row-wrap" style={{ gap: 8 }}>
          <div className="row-wrap" style={{ gap: 6 }}>
            <span className="badge-pill card-soft-mint tabular-nums" style={{ fontWeight: 800 }}>
              🤝 {tr('Us', 'فريقنا')}: <bdi dir="ltr" className="mono">{state.scores.A}</bdi>{' '}
              (<bdi dir="ltr" className="mono">{state.tricksWon.A}</bdi> {tr('Tricks', 'أكلات')})
            </span>
            <span className="badge-pill card-soft-secondary tabular-nums" style={{ fontWeight: 800 }}>
              ⚔️ {tr('Rivals', 'الخصوم')}: <bdi dir="ltr" className="mono">{state.scores.B}</bdi>{' '}
              (<bdi dir="ltr" className="mono">{state.tricksWon.B}</bdi> {tr('Tricks', 'أكلات')})
            </span>
            <span className="badge-pill xs">
              {tr('Goal', 'الهدف')}: <bdi dir="ltr" className="mono">{state.targetScore}</bdi>
            </span>
          </div>
          <div className="row-wrap" style={{ gap: 6 }}>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              data-testid="tarneeb-hint-btn"
              disabled={state.turnSeat !== 0 || state.phase === 'HAND_OVER' || state.phase === 'MATCH_OVER'}
              onClick={handleHint}
            >
              {tr('💡 Hint', '💡 تلميح')}
            </button>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              disabled={undoStack.length === 0 || Boolean(activeRoom)}
              onClick={handleUndo}
            >
              {tr('↩ Undo', '↩ تراجع')}
            </button>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              aria-expanded={showGuide}
              onClick={() => setShowGuide((g) => !g)}
            >
              {tr('📖 Guide', '📖 دليل')}
            </button>
            <button type="button" className={`chip ${targetScore === 31 ? 'selected' : ''}`} onClick={() => handleNewMatch(31)}>
              31
            </button>
            <button type="button" className={`chip ${targetScore === 41 ? 'selected' : ''}`} onClick={() => handleNewMatch(41)}>
              41
            </button>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => handleNewMatch()}>
              {tr('New Match', 'جديد')}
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
              ? tr(`Bidding turn: ${activeSeat.name}`, `دور المزايدة: ${activeSeat.nameAr}`)
              : state.phase === 'CHOOSE_TRUMP'
              ? tr(
                  `${bidWinner?.name} is picking the Tarneeb (trump) suit...`,
                  `${bidWinner?.nameAr} يختار نوع الطرنيب...`
                )
              : tr(`Turn: ${activeSeat.name}`, `الدور: ${activeSeat.nameAr}`)}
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

        {hint ? (
          <div className="card card-soft-amber row-between row-wrap stage-enter" style={{ padding: '8px 12px', gap: 8 }} data-testid="tarneeb-hint-banner">
            <span className="xs" style={{ fontWeight: 700 }}>
              💡 {isArabic ? hint.reasonAr : hint.reasonEn}
            </span>
            <button type="button" className="btn-ghost xs" onClick={() => setHint(null)}>
              ✕
            </button>
          </div>
        ) : null}
      </div>

      {/* Match Over Recap Banner */}
      {state.phase === 'MATCH_OVER' ? (
        <TabletopRecapBanner
          outcome={state.winnerTeam === 'A' ? 'WIN' : 'LOSS'}
          titleEn={state.winnerTeam === 'A' ? 'Your Team Won the Tarneeb Match!' : 'Rivals Won This Match'}
          titleAr={state.winnerTeam === 'A' ? 'فاز فريقكم في مباراة الطرنيب!' : 'فاز فريق الخصوم في هذه المباراة'}
          xpEarned={matchResult?.xpEarned ?? 20}
          stats={matchResult?.stats ?? stats ?? { gameId: 'TARNEEB', gamesPlayed: 1, wins: 0, losses: 0, draws: 0, currentStreak: 0, bestStreak: 0, totalXp: 0 }}
          isNewBestStreak={matchResult?.isNewBestStreak}
          isArabic={isArabic}
          onRematch={() => handleNewMatch()}
        />
      ) : null}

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
                'Use 💡 Hint to get smart bid, trump suit, or card play advice, or ↩ Undo to replay your last move.',
                'استخدم زر 💡 تلميح للحصول على نصيحة ذكية، أو ↩ تراجع لإعادة آخر حركة.'
              )}
            </li>
            <li>
              {tr(
                'Follow the led suit when possible. First team to reach 31 (or 41) wins the match!',
                'اتبع نفس النوع المطلوب إن وُجد لديك. أول فريق يصل إلى 31 أو 41 يفوز بالمباراة!'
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
              className={`btn btn-outline btn-sm ${hint?.kind === 'BID' && hint.suggestedBid === 0 ? 'btn-mint' : ''}`}
              onClick={() => {
                setUndoStack((prev) => [...prev.slice(-8), state]);
                const next = submitTarneebBid(state, 0, 0);
                setState(next);
                setHint(null);
                syncNextState(next);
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
                  className={`btn btn-sm mono ${hint?.kind === 'BID' && hint.suggestedBid === n ? 'btn-mint' : 'btn-primary'}`}
                  onClick={() => {
                    setUndoStack((prev) => [...prev.slice(-8), state]);
                    const next = submitTarneebBid(state, 0, n);
                    setState(next);
                    setHint(null);
                    syncNextState(next);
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
                className={`btn btn-sm ${hint?.kind === 'TRUMP' && hint.suggestedSuit === suit ? 'btn-mint' : 'btn-outline'}`}
                onClick={() => {
                  const next = chooseTarneebTrump(state, suit);
                  setState(next);
                  setHint(null);
                  syncNextState(next);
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

      {/* Hand Over */}
      {state.phase === 'HAND_OVER' ? (
        <div className="card card-soft-mint row-between row-wrap stage-enter" style={{ padding: 14 }}>
          <strong>{tr(state.lastHandSummaryEn, state.lastHandSummaryAr)}</strong>
          <button type="button" className="btn btn-mint btn-sm" onClick={handleNextHand}>
            {tr('Deal Next Hand →', '← توزيع الجولة التالية')}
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
            const hinted = hint?.kind === 'CARD' && hint.suggestedCardId === card.id;
            return (
              <CardChip
                key={card.id}
                card={card}
                playable={playable}
                hinted={hinted}
                disabled={!playable}
                onClick={() => {
                  const next = playTarneebCard(state, 0, card.id);
                  if (next) {
                    setUndoStack((prev) => [...prev.slice(-8), state]);
                    setState(next);
                    setHint(null);
                    syncNextState(next);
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
