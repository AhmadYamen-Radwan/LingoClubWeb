import React, { useState } from 'react';
import {
  TabletopRoomDoc,
  TabletopRoomGameKind,
  listOpenTabletopRooms,
} from '../../../services/tabletopSyncService';

interface TabletopRoomBarProps {
  gameKind: TabletopRoomGameKind;
  isArabic: boolean;
  isSignedIn: boolean;
  playerName: string;
  activeRoom: TabletopRoomDoc | null;
  busy?: boolean;
  onHostRoom: () => Promise<void>;
  onJoinRoom: (roomCode: string) => Promise<void>;
  onLeaveRoom: () => Promise<void>;
  onToast?: (msg: string, kind?: 'info' | 'error') => void;
  onSignIn?: () => void;
}

export const TabletopRoomBar: React.FC<TabletopRoomBarProps> = ({
  gameKind,
  isArabic,
  isSignedIn,
  activeRoom,
  busy = false,
  onHostRoom,
  onJoinRoom,
  onLeaveRoom,
  onToast,
  onSignIn,
}) => {
  const tr = (en: string, ar: string) => (isArabic ? ar : en);
  const [expanded, setExpanded] = useState(false);
  const [pinInput, setPinInput] = useState('');
  const [openRooms, setOpenRooms] = useState<TabletopRoomDoc[]>([]);
  const [loadingList, setLoadingList] = useState(false);
  const [copied, setCopied] = useState(false);

  const handleCopyPin = async () => {
    if (!activeRoom) return;
    try {
      await navigator.clipboard.writeText(activeRoom.roomCode);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
      onToast?.(tr('Room PIN copied!', 'تم نسخ رمز الغرفة!'), 'info');
    } catch {
      onToast?.(tr('Could not copy PIN.', 'تعذّر نسخ الرمز.'), 'error');
    }
  };

  const handleRefreshRooms = async () => {
    setLoadingList(true);
    try {
      const list = await listOpenTabletopRooms(gameKind);
      setOpenRooms(list);
    } finally {
      setLoadingList(false);
    }
  };

  if (activeRoom) {
    const seats = activeRoom.seats || [];
    const maxSeats = gameKind === 'CHESS' ? 2 : 4;
    return (
      <div
        className="card card-soft-mint tabletop-room-bar stack-xs stage-enter"
        dir={isArabic ? 'rtl' : 'ltr'}
        data-testid={`tabletop-room-active-${gameKind.toLowerCase()}`}
      >
        <div className="row-between row-wrap" style={{ gap: 8 }}>
          <div className="row-wrap" style={{ gap: 8, alignItems: 'center' }}>
            <span className="badge-pill tabletop-live-dot" style={{ fontWeight: 800 }}>
              ● {tr('LIVE SYNC', 'مباشر')}
            </span>
            <span className="badge-pill mono" dir="ltr" style={{ fontWeight: 900, letterSpacing: '0.08em' }}>
              PIN: {activeRoom.roomCode}
            </span>
            <span className="xs muted" style={{ fontWeight: 700 }}>
              {tr('Seats', 'المقاعد')}{' '}
              <bdi dir="ltr" className="mono">
                {seats.length}/{maxSeats}
              </bdi>{' '}
              · {tr('Moves', 'حركات')}{' '}
              <bdi dir="ltr" className="mono">
                {activeRoom.moveCount}
              </bdi>
            </span>
          </div>
          <div className="row-wrap" style={{ gap: 6 }}>
            <button type="button" className="btn btn-outline btn-sm" onClick={() => void handleCopyPin()}>
              {copied ? tr('✓ Copied', '✓ تم النسخ') : tr('📋 Copy PIN', '📋 نسخ الرمز')}
            </button>
            <button type="button" className="btn btn-outline btn-sm" disabled={busy} onClick={() => void onLeaveRoom()}>
              {tr('Leave', 'مغادرة')}
            </button>
          </div>
        </div>
        {seats.length > 0 ? (
          <div className="row-wrap" style={{ gap: 6 }}>
            {seats.map((s) => (
              <span key={`${s.uid}-${s.seatIndex}`} className="badge-pill xs">
                {s.side ? (s.side === 'w' ? '♔ ' : '♚ ') : '🪑 '}
                <bdi>{s.name}</bdi>
              </span>
            ))}
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <div
      className="card tabletop-room-bar stack-xs"
      dir={isArabic ? 'rtl' : 'ltr'}
      data-testid={`tabletop-room-bar-${gameKind.toLowerCase()}`}
    >
      <div className="row-between row-wrap" style={{ gap: 8 }}>
        <div className="row-wrap" style={{ gap: 6, alignItems: 'center' }}>
          <strong className="small">
            {tr('🌐 Live Multiplayer Room', '🌐 غرفة لعب جماعي مباشرة')}
          </strong>
          <span className="xs muted">
            {tr('Sync moves with friends via PIN', 'زامن الحركات مع أصدقائك برمز')}
          </span>
        </div>
        <button
          type="button"
          className="btn btn-outline btn-sm"
          aria-expanded={expanded}
          onClick={() => {
            const next = !expanded;
            setExpanded(next);
            if (next && isSignedIn) void handleRefreshRooms();
          }}
        >
          {expanded ? tr('Hide', 'إخفاء') : tr('Host / Join PIN', 'إنشاء / انضمام')}
        </button>
      </div>

      {expanded ? (
        !isSignedIn ? (
          <div className="row-between row-wrap" style={{ gap: 8, paddingTop: 4 }}>
            <span className="xs muted">
              {tr(
                'Sign in with Google to host or join live cross-device rooms. You can still play locally or vs smart bots!',
                'سجّل الدخول بحساب Google لإنشاء أو الانضمام لغرفة مباشرة بين الأجهزة. يمكنك اللعب محلياً أو ضد الحاسوب الآن!'
              )}
            </span>
            {onSignIn ? (
              <button type="button" className="btn btn-primary btn-sm" onClick={onSignIn}>
                {tr('Sign In', 'تسجيل الدخول')}
              </button>
            ) : null}
          </div>
        ) : (
          <div className="stack-xs stage-enter" style={{ paddingTop: 4 }}>
            <div className="row-wrap" style={{ gap: 8 }}>
              <button
                type="button"
                className="btn btn-mint btn-sm"
                disabled={busy}
                onClick={() => void onHostRoom()}
              >
                {tr('✨ Host Live Room', '✨ إنشاء غرفة مباشرة')}
              </button>
              <form
                className="row"
                style={{ gap: 6, flex: '1 1 200px', minWidth: 0 }}
                onSubmit={(e) => {
                  e.preventDefault();
                  const code = pinInput.trim().toUpperCase();
                  if (code.length === 6) void onJoinRoom(code);
                }}
              >
                <input
                  type="text"
                  dir="ltr"
                  maxLength={6}
                  className="field field-compact mono"
                  style={{ flex: 1, minWidth: 100, textTransform: 'uppercase', letterSpacing: '0.1em' }}
                  value={pinInput}
                  onChange={(e) => setPinInput(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6))}
                  placeholder={tr('6-char PIN', 'رمز 6 خانات')}
                />
                <button
                  type="submit"
                  className="btn btn-primary btn-sm"
                  disabled={busy || pinInput.trim().length !== 6}
                >
                  {tr('Join', 'انضم')}
                </button>
              </form>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                disabled={loadingList}
                onClick={() => void handleRefreshRooms()}
              >
                {loadingList ? '…' : tr('↻ Open', '↻ تحديث')}
              </button>
            </div>
            {openRooms.length > 0 ? (
              <div className="row-wrap" style={{ gap: 6 }}>
                {openRooms.map((r) => (
                  <button
                    key={r.roomCode}
                    type="button"
                    className="chip"
                    onClick={() => void onJoinRoom(r.roomCode)}
                  >
                    <bdi dir="ltr" className="mono">{r.roomCode}</bdi> · <bdi>{r.hostName}</bdi> (
                    <bdi dir="ltr" className="mono">{(r.seats || []).length}/{gameKind === 'CHESS' ? 2 : 4}</bdi>)
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        )
      ) : null}
    </div>
  );
};
