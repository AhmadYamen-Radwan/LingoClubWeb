import React, { useEffect, useState } from 'react';

export interface HostKickablePlayer {
  uid: string;
  nickname: string;
  subtitle?: string;
}

export interface HostRoomControlDrawerProps {
  locked: boolean;
  isArabic: boolean;
  players: HostKickablePlayer[];
  onSyncNow?: () => void;
  onToggleLock: () => void;
  onKickPlayer: (uid: string) => void;
  showProjectorButton?: boolean;
  projectorMode?: boolean;
  onToggleProjector?: () => void;
  testIdPrefix?: string;
}

export const HostRoomControlDrawer: React.FC<HostRoomControlDrawerProps> = ({
  locked,
  isArabic,
  players,
  onSyncNow,
  onToggleLock,
  onKickPlayer,
  showProjectorButton = false,
  projectorMode = false,
  onToggleProjector,
  testIdPrefix = 'host-banner',
}) => {
  const [kickDrawerOpen, setKickDrawerOpen] = useState(false);
  const [pendingKickUid, setPendingKickUid] = useState<string | null>(null);

  useEffect(() => {
    if (!pendingKickUid) return;
    const t = window.setTimeout(() => setPendingKickUid(null), 4000);
    return () => window.clearTimeout(t);
  }, [pendingKickUid]);

  useEffect(() => {
    if (players.length === 0 && kickDrawerOpen) {
      setKickDrawerOpen(false);
    }
  }, [players.length, kickDrawerOpen]);

  return (
    <>
      <div className="host-pin-hero-controls">
        {onSyncNow ? (
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            data-testid={`${testIdPrefix}-sync-btn`}
            onClick={onSyncNow}
          >
            {isArabic ? '↻ مزامنة' : '↻ Sync'}
          </button>
        ) : null}
        {showProjectorButton && onToggleProjector ? (
          <button
            type="button"
            className={`btn btn-sm ${projectorMode ? 'btn-primary' : 'btn-outline'}`}
            data-testid={`${testIdPrefix}-projector-btn`}
            onClick={onToggleProjector}
          >
            {projectorMode
              ? isArabic
                ? '✕ خروج العرض'
                : '✕ Exit Projector'
              : isArabic
              ? '🖥️ وضع العرض'
              : '🖥️ Projector'}
          </button>
        ) : null}
        <button
          type="button"
          className={`btn btn-sm ${locked ? 'btn-amber' : 'btn-outline'}`}
          data-testid={`${testIdPrefix}-lock-btn`}
          aria-pressed={locked}
          onClick={onToggleLock}
        >
          {locked
            ? isArabic
              ? '🔓 فتح الغرفة'
              : '🔓 Unlock Room'
            : isArabic
            ? '🔒 قفل الغرفة'
            : '🔒 Lock Room'}
        </button>
        <button
          type="button"
          className={`btn btn-sm ${kickDrawerOpen ? 'btn-danger-outline' : 'btn-outline'}`}
          data-testid={`${testIdPrefix}-kick-toggle-btn`}
          aria-expanded={kickDrawerOpen}
          disabled={players.length === 0}
          onClick={() => setKickDrawerOpen((v) => !v)}
        >
          {isArabic ? `إزالة (${players.length})` : `Kick (${players.length})`}
        </button>
      </div>

      {kickDrawerOpen && players.length > 0 ? (
        <div
          className="host-banner-kick-drawer"
          data-testid={`${testIdPrefix}-kick-drawer`}
          dir={isArabic ? 'rtl' : 'ltr'}
        >
          <div className="row-between" style={{ gap: 8 }}>
            <span className="xs" style={{ fontWeight: 700 }}>
              {isArabic ? 'اختر لاعباً لإزالته من الغرفة' : 'Remove a player from this room'}
            </span>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              style={{ minHeight: 32, padding: '2px 8px' }}
              onClick={() => {
                setKickDrawerOpen(false);
                setPendingKickUid(null);
              }}
            >
              {isArabic ? 'إغلاق' : 'Close'}
            </button>
          </div>
          <div className="host-banner-kick-list">
            {players.map((p) => {
              const isArmed = pendingKickUid === p.uid;
              return (
                <button
                  key={p.uid}
                  type="button"
                  className={`btn btn-sm ${isArmed ? 'btn-danger-solid' : 'btn-danger-outline'}`}
                  data-testid={`${testIdPrefix}-kick-player-${p.uid}`}
                  onClick={() => {
                    if (isArmed) {
                      onKickPlayer(p.uid);
                      setPendingKickUid(null);
                    } else {
                      setPendingKickUid(p.uid);
                    }
                  }}
                >
                  {isArmed
                    ? isArabic
                      ? `تأكيد إزالة ${p.nickname}`
                      : `Confirm kick ${p.nickname}`
                    : p.subtitle
                    ? `${p.nickname} (${p.subtitle}) ✕`
                    : `${p.nickname} ✕`}
                </button>
              );
            })}
          </div>
        </div>
      ) : null}
    </>
  );
};
