import React from 'react';
import { QuizRoom, RoomPlayer } from '../../types';
import { avatarColorForTag } from '../../utils/constants';
import { hasArabicChars, resolveTextDirection } from '../../utils/gameLogic';

interface QuizRoomBannerProps {
  room: QuizRoom;
  players: RoomPlayer[];
  mode: 'LOCAL' | 'CLOUD';
  isHost: boolean;
  isArabic: boolean;
  currentUid: string;
  syncingRoom: boolean;
  bridgingCloud: boolean;
  copiedPin: boolean;
  hostManageOpen: boolean;
  confirmKickUid: string | null;
  onSyncNow: () => void;
  onToggleRoomLock: () => void;
  onToggleManageOpen: () => void;
  onCloseManage: () => void;
  onConnectToCloud: () => void;
  onCopyPin: () => void;
  onLeaveRoom: () => void;
  onSetConfirmKickUid: (uid: string | null) => void;
  onKickPlayer: (uid: string, nickname: string) => void;
}

export const QuizRoomBanner: React.FC<QuizRoomBannerProps> = ({
  room,
  players,
  mode,
  isHost,
  isArabic,
  currentUid,
  syncingRoom,
  bridgingCloud,
  copiedPin,
  hostManageOpen,
  confirmKickUid,
  onSyncNow,
  onToggleRoomLock,
  onToggleManageOpen,
  onCloseManage,
  onConnectToCloud,
  onCopyPin,
  onLeaveRoom,
  onSetConfirmKickUid,
  onKickPlayer,
}) => {
  const kickablePlayers = players.filter((p) => {
    const pUid = p.playerUid || p.uid;
    return pUid !== room.hostUid && pUid !== currentUid;
  });

  return (
    <div
      dir={isArabic ? 'rtl' : 'ltr'}
      className="host-pin-hero stage-enter"
      data-testid="quiz-host-banner"
    >
      <div className="host-pin-hero-top">
        <div className="stack-xs" style={{ gap: 4, minWidth: 0, flex: 1 }}>
          <div className="row-wrap">
            <span className="badge-pill" style={{ background: 'rgba(255,255,255,0.2)', color: '#FFFFFF' }}>
              {isHost
                ? isArabic ? '🎙️ منصة المضيف' : '🎙️ HOST STAGE'
                : isArabic ? '🙋 منصة اللاعب' : '🙋 PLAYER STAGE'}
            </span>
            <span className="badge-pill" style={{ background: 'rgba(255,255,255,0.2)', color: '#FFFFFF' }}>
              {hasArabicChars(room.quizTitle) ? mode : `${room.cefrLevel} · ${mode}`}
            </span>
            {room.isStoryline ? (
              <span className="badge-pill" style={{ background: 'rgba(251,191,36,0.28)', color: '#FFFFFF' }}>
                {isArabic ? '📖 قصة تفاعلية' : '📖 STORYLINE'}
              </span>
            ) : null}
            <span className="badge-pill" style={{ background: 'rgba(255,255,255,0.2)', color: '#FFFFFF' }}>
              {isArabic ? `👥 ${players.length} منضمين` : `👥 ${players.length} joined`}
            </span>
            {room.locked ? (
              <span
                className="badge-pill"
                data-testid="room-locked-badge"
                style={{
                  background: 'rgba(255, 214, 102, 0.94)',
                  color: '#3A2500',
                  fontWeight: 800,
                }}
              >
                {isArabic ? '🔒 مقفلة' : '🔒 Locked'}
              </span>
            ) : null}
          </div>
          <h1
            dir={resolveTextDirection(room.quizTitle)}
            className={`section-title ${hasArabicChars(room.quizTitle) ? 'arabic-text' : 'bidi-auto'}`}
            style={{ margin: 0, color: '#FFFFFF' }}
          >
            {room.quizTitle}
          </h1>
        </div>

        <div className="row-wrap" style={{ alignItems: 'center' }}>
          <div className="host-pin-code" data-testid="live-room-pin">
            {room.roomCode}
          </div>
          <button
            type="button"
            className="btn btn-sm host-banner-ghost-btn"
            data-testid="host-banner-sync-btn"
            disabled={syncingRoom}
            onClick={onSyncNow}
          >
            {syncingRoom
              ? isArabic
                ? '↻ جارٍ التحديث…'
                : '↻ Syncing…'
              : isArabic
                ? '↻ مزامنة'
                : '↻ Sync'}
          </button>
          {isHost ? (
            <>
              <button
                type="button"
                className={`btn btn-sm ${room.locked ? 'btn-amber' : 'host-banner-ghost-btn'}`}
                data-testid="host-banner-lock-toggle-btn"
                aria-pressed={Boolean(room.locked)}
                onClick={onToggleRoomLock}
              >
                {room.locked
                  ? isArabic
                    ? '🔒 فتح الغرفة'
                    : '🔒 Unlock Room'
                  : isArabic
                    ? '🔓 قفل الغرفة'
                    : '🔓 Lock Room'}
              </button>
              <button
                type="button"
                className={`btn btn-sm ${hostManageOpen ? 'btn-amber' : 'host-banner-ghost-btn'}`}
                data-testid="host-banner-kick-menu-btn"
                aria-expanded={hostManageOpen}
                onClick={onToggleManageOpen}
              >
                {isArabic ? `🚫 إزالة (${kickablePlayers.length})` : `🚫 Kick (${kickablePlayers.length})`}
              </button>
            </>
          ) : null}
          {mode === 'LOCAL' && isHost ? (
            <button
              type="button"
              className="btn btn-mint btn-sm"
              disabled={bridgingCloud}
              onClick={onConnectToCloud}
              data-testid="quiz-connect-cloud-btn"
            >
              {bridgingCloud
                ? isArabic ? 'جارٍ الربط…' : 'Connecting…'
                : isArabic ? '☁️ ربط بالسحابة' : '☁️ Connect Cloud'}
            </button>
          ) : null}
          <button
            type="button"
            className="btn btn-sm host-banner-ghost-btn"
            onClick={onCopyPin}
          >
            {copiedPin
              ? isArabic ? '✓ تم النسخ!' : '✓ Copied!'
              : isArabic ? '📋 نسخ الرمز' : '📋 Copy PIN'}
          </button>
          <button
            type="button"
            className="btn btn-danger-soft btn-sm"
            onClick={onLeaveRoom}
          >
            {isHost
              ? isArabic ? 'إغلاق الغرفة' : 'Close Room'
              : isArabic ? 'مغادرة' : 'Leave Room'}
          </button>
        </div>
      </div>

      {isHost && hostManageOpen ? (
        <div className="host-banner-kick-drawer stage-enter" data-testid="host-banner-kick-drawer">
          <div className="row-between row-wrap" style={{ gap: 8 }}>
            <span className="xs" style={{ fontWeight: 800, color: 'rgba(255,255,255,0.94)' }}>
              {kickablePlayers.length === 0
                ? isArabic ? 'لا يوجد لاعبون لإزالتهم.' : 'No players to remove yet.'
                : isArabic
                  ? `اللاعبون (${kickablePlayers.length}) — اضغط مرتين للتأكيد:`
                  : `Players (${kickablePlayers.length}) — tap twice to remove:`}
            </span>
            <div className="row" style={{ gap: 6 }}>
              <button
                type="button"
                className={`btn btn-sm ${room.locked ? 'btn-mint' : 'btn-amber'}`}
                onClick={onToggleRoomLock}
              >
                {room.locked
                  ? isArabic ? '🔓 فتح الغرفة' : '🔓 Open Room'
                  : isArabic ? '🔒 قفل الآن' : '🔒 Lock Now'}
              </button>
              <button
                type="button"
                className="btn btn-sm host-banner-ghost-btn"
                onClick={onCloseManage}
              >
                {isArabic ? 'تم' : 'Done'}
              </button>
            </div>
          </div>
          {kickablePlayers.length > 0 ? (
            <div className="row-wrap" style={{ gap: 8 }}>
              {kickablePlayers.map((p) => {
                const pUid = p.playerUid || p.uid;
                const isConfirming = confirmKickUid === pUid;
                return (
                  <div key={pUid} className="host-banner-player-chip">
                    <span
                      style={{
                        width: 9,
                        height: 9,
                        borderRadius: '50%',
                        background: avatarColorForTag(p.avatarColor),
                        display: 'inline-block',
                        flexShrink: 0,
                      }}
                    />
                    <span
                      dir={resolveTextDirection(p.nickname)}
                      className="xs bidi-auto"
                      style={{ fontWeight: 700, color: '#FFFFFF' }}
                    >
                      {p.nickname}
                    </span>
                    <button
                      type="button"
                      className={`btn btn-sm lb-kick-btn ${isConfirming ? 'btn-danger-soft' : 'host-banner-ghost-btn'}`}
                      data-testid={`host-banner-kick-${pUid}`}
                      aria-label={isConfirming ? `Confirm kicking ${p.nickname}` : `Kick ${p.nickname}`}
                      onClick={() => {
                        if (isConfirming) {
                          onSetConfirmKickUid(null);
                          onKickPlayer(pUid, p.nickname);
                        } else {
                          onSetConfirmKickUid(pUid);
                        }
                      }}
                    >
                      {isConfirming
                        ? isArabic ? 'تأكيد؟' : 'Confirm?'
                        : isArabic ? 'إزالة' : 'Kick'}
                    </button>
                  </div>
                );
              })}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
};
