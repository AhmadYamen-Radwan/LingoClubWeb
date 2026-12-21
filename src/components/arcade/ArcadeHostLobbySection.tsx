import React from 'react';
import type { HostArcadeRoom } from '../../types';
import { ArcadeTeamProgress } from '../ArcadeTeamProgress';
import { HostRoomControlDrawer } from '../HostRoomControlDrawer';
import { formatRoomErrorMessage } from '../../utils/roomAccess';

export interface ArcadeCardSummary {
  id: string;
  icon: string;
  title: string;
  titleAr?: string;
}

export interface ArcadeHostLobbySectionProps {
  hostArcadeRoom: HostArcadeRoom | null;
  hostArcadeMode: 'LOCAL' | 'CLOUD' | null;
  isHostOfRoom: boolean;
  currentUid: string;
  isOfflineMode: boolean;
  isArabic: boolean;
  pinCopied: boolean;
  bridgingCloud: boolean;
  signingInCloud: boolean;
  hostActionBusy: boolean;
  multiplayerPanel: 'NONE' | 'HOST' | 'JOIN';
  hostSetupRoomMode: 'LOCAL' | 'CLOUD';
  hostSetupMode: string;
  hostSetupTeams: number;
  hostSetupTasks: number;
  joinPinInput: string;
  joinNickInput: string;
  defaultDisplayName: string;
  cloudPromptAction: 'HOST' | 'JOIN' | 'BRIDGE' | null;
  myRoomTeamId: string;
  cards: ArcadeCardSummary[];
  renderHostRoomChatCard: () => React.ReactNode;
  onSetPinCopied: (v: boolean) => void;
  onSetBridgingCloud: (v: boolean) => void;
  onSetSigningInCloud: (v: boolean) => void;
  onSetHostActionBusy: (v: boolean) => void;
  onSetMultiplayerPanel: (next: 'NONE' | 'HOST' | 'JOIN' | ((prev: 'NONE' | 'HOST' | 'JOIN') => 'NONE' | 'HOST' | 'JOIN')) => void;
  onSetHostSetupRoomMode: (mode: 'LOCAL' | 'CLOUD') => void;
  onSetHostSetupMode: (mode: string) => void;
  onSetHostSetupTeams: (teams: number) => void;
  onSetHostSetupTasks: (tasks: number) => void;
  onSetJoinPinInput: (val: string) => void;
  onSetJoinNickInput: (val: string) => void;
  onSetCloudPromptAction: (action: 'HOST' | 'JOIN' | 'BRIDGE' | null) => void;
  onPlayClick: () => void;
  onPlayTransition: () => void;
  onToastError: (msg: string) => void;
  onConnectLocalToCloud: () => Promise<unknown>;
  onStartHostArcadeRoom: (args: {
    gameMode: string;
    gameTitle: string;
    nextStatus?: 'LOBBY' | 'PLAYING';
  }) => void;
  onCreateHostArcadeRoom: (args: {
    gameMode: string;
    gameTitle: string;
    teamCount: number;
    targetTasks: number;
    mode: 'LOCAL' | 'CLOUD';
  }) => Promise<unknown>;
  onJoinHostArcadeRoom: (args: {
    roomCode: string;
    nickname: string;
    preferredMode?: 'LOCAL' | 'CLOUD';
  }) => Promise<unknown>;
  onLeaveHostArcadeRoom: () => void;
  onStartMode: (modeId: string) => void;
  onSwitchTeam: (teamId: string) => void;
  onSyncNow: () => Promise<unknown>;
  onToggleLock: () => Promise<unknown>;
  onKickPlayer: (uid: string, nickname: string) => Promise<unknown>;
  onSignInWithGoogle: (stayOnPage: boolean) => Promise<unknown>;
}

export const ArcadeHostLobbySection: React.FC<ArcadeHostLobbySectionProps> = ({
  hostArcadeRoom,
  hostArcadeMode,
  isHostOfRoom,
  currentUid,
  isOfflineMode,
  isArabic,
  pinCopied,
  bridgingCloud,
  signingInCloud,
  hostActionBusy,
  multiplayerPanel,
  hostSetupRoomMode,
  hostSetupMode,
  hostSetupTeams,
  hostSetupTasks,
  joinPinInput,
  joinNickInput,
  defaultDisplayName,
  cloudPromptAction,
  myRoomTeamId,
  cards,
  renderHostRoomChatCard,
  onSetPinCopied,
  onSetBridgingCloud,
  onSetSigningInCloud,
  onSetHostActionBusy,
  onSetMultiplayerPanel,
  onSetHostSetupRoomMode,
  onSetHostSetupMode,
  onSetHostSetupTeams,
  onSetHostSetupTasks,
  onSetJoinPinInput,
  onSetJoinNickInput,
  onSetCloudPromptAction,
  onPlayClick,
  onPlayTransition,
  onToastError,
  onConnectLocalToCloud,
  onStartHostArcadeRoom,
  onCreateHostArcadeRoom,
  onJoinHostArcadeRoom,
  onLeaveHostArcadeRoom,
  onStartMode,
  onSwitchTeam,
  onSyncNow,
  onToggleLock,
  onKickPlayer,
  onSignInWithGoogle,
}) => {
  const tr = (en: string, ar: string) => (isArabic ? ar : en);
  const cardTitle = (c: ArcadeCardSummary) => (isArabic && c.titleAr ? c.titleAr : c.title);

  return (
    <>
      {hostArcadeRoom ? (
        <section
          className="card stack-md"
          style={{ border: '2px solid var(--primary)' }}
          data-testid="host-arcade-lobby"
          dir={isArabic ? 'rtl' : 'ltr'}
        >
          <div className="host-pin-hero">
            <div className="row-between row-wrap">
              <div className="stack-xs" style={{ gap: 4 }}>
                <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`} style={{ fontWeight: 800, textTransform: 'uppercase' }}>
                  {isHostOfRoom
                    ? tr('👑 Host Multiplayer Lobby', '👑 غرفة استضافة جماعية')
                    : tr(`📡 Joined ${hostArcadeRoom.hostName}'s Lobby`, `📡 منضم لغرفة ${hostArcadeRoom.hostName}`)}
                </span>
                <div className="row-wrap" style={{ alignItems: 'center' }}>
                  <span className="host-pin-code mono" dir="ltr">
                    {hostArcadeRoom.roomCode}
                  </span>
                  <span className={`badge-pill card-soft-primary ${isArabic ? 'arabic-text' : ''}`}>
                    {hostArcadeMode === 'CLOUD'
                      ? tr('☁️ Cloud Cross-Device', '☁️ سحابية بين الأجهزة')
                      : tr('📡 Local Cross-Tab', '📡 محلية بين النوافذ')}
                  </span>
                  <button
                    type="button"
                    className={`btn btn-soft btn-sm ${isArabic ? 'arabic-text' : ''}`}
                    onClick={() => {
                      navigator.clipboard?.writeText(hostArcadeRoom.roomCode).catch(() => undefined);
                      onSetPinCopied(true);
                      onPlayClick();
                      window.setTimeout(() => onSetPinCopied(false), 1800);
                    }}
                  >
                    {pinCopied ? tr('✓ Copied PIN', '✓ تم نسخ الرمز') : tr('📋 Copy PIN', '📋 نسخ الرمز')}
                  </button>
                  <span className={`badge-pill card-soft-mint ${isArabic ? 'arabic-text' : ''}`}>
                    {isArabic
                      ? `${Object.keys(hostArcadeRoom.players).length} لاعب منضم`
                      : `${Object.keys(hostArcadeRoom.players).length} ${Object.keys(hostArcadeRoom.players).length === 1 ? 'player' : 'players'} joined`}
                  </span>
                  {hostArcadeRoom.locked ? (
                    <span
                      className={`badge-pill ${isArabic ? 'arabic-text' : ''}`}
                      data-testid="arcade-room-locked-badge"
                      style={{
                        background: 'rgba(255, 214, 102, 0.94)',
                        color: '#3A2500',
                        fontWeight: 800,
                      }}
                    >
                      {tr('🔒 Locked', '🔒 مغلقة')}
                    </span>
                  ) : null}
                </div>
                <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`}>
                  {tr('Active Game:', 'اللعبة النشطة:')} <strong>{hostArcadeRoom.gameTitle}</strong> ·{' '}
                  {tr('Target:', 'الهدف:')} {hostArcadeRoom.targetTasks} {tr('tasks/team', 'مهمة/فريق')}
                </span>
              </div>

              <div className="row-wrap">
                {isHostOfRoom ? (
                  <>
                    {hostArcadeMode === 'LOCAL' ? (
                      <button
                        type="button"
                        className={`btn btn-mint btn-sm ${isArabic ? 'arabic-text' : ''}`}
                        disabled={bridgingCloud}
                        onClick={async () => {
                          if (isOfflineMode) {
                            onSetCloudPromptAction('BRIDGE');
                            return;
                          }
                          onSetBridgingCloud(true);
                          try {
                            await onConnectLocalToCloud();
                          } catch (err) {
                            if (err instanceof Error && err.message === 'CLOUD_SIGN_IN_REQUIRED') {
                              onSetCloudPromptAction('BRIDGE');
                            } else {
                              onToastError(formatRoomErrorMessage(err, tr('Unable to connect to Cloud.', 'تعذّر الاتصال بالسحابة.')));
                            }
                          } finally {
                            onSetBridgingCloud(false);
                          }
                        }}
                        data-testid="arcade-connect-cloud-btn"
                      >
                        {bridgingCloud ? tr('Connecting...', 'جارٍ الاتصال...') : tr('☁️ Connect to Cloud', '☁️ تحويل لسحابية')}
                      </button>
                    ) : null}
                    <button
                      type="button"
                      className={`btn btn-primary btn-sm ${isArabic ? 'arabic-text' : ''}`}
                      onClick={() => {
                        onPlayTransition();
                        onStartHostArcadeRoom({
                          gameMode: hostArcadeRoom.gameMode,
                          gameTitle: hostArcadeRoom.gameTitle,
                        });
                        onStartMode(hostArcadeRoom.gameMode);
                      }}
                    >
                      ▶{' '}
                      {hostArcadeRoom.status === 'PLAYING'
                        ? tr('Re-enter Match', 'العودة للمباراة')
                        : tr('Start Match for Room', 'بدء المباراة للغرفة')}
                    </button>
                    <button
                      type="button"
                      className={`btn btn-danger-soft btn-sm ${isArabic ? 'arabic-text' : ''}`}
                      onClick={onLeaveHostArcadeRoom}
                    >
                      {tr('Close Room', 'إغلاق الغرفة')}
                    </button>
                  </>
                ) : (
                  <>
                    {hostArcadeRoom.status === 'PLAYING' ? (
                      <button
                        type="button"
                        className={`btn btn-primary btn-sm ${isArabic ? 'arabic-text' : ''}`}
                        onClick={() => onStartMode(hostArcadeRoom.gameMode)}
                      >
                        {tr('▶ Enter Live Game', '▶ دخول اللعبة المباشرة')}
                      </button>
                    ) : null}
                    <button
                      type="button"
                      className={`btn btn-danger-soft btn-sm ${isArabic ? 'arabic-text' : ''}`}
                      onClick={onLeaveHostArcadeRoom}
                    >
                      {tr('Leave Room', 'مغادرة الغرفة')}
                    </button>
                  </>
                )}
              </div>
            </div>
            {isHostOfRoom ? (
              <HostRoomControlDrawer
                locked={Boolean(hostArcadeRoom.locked)}
                isArabic={isArabic}
                players={Object.values(hostArcadeRoom.players || {})
                  .filter((p) => p.playerUid !== hostArcadeRoom.hostUid && p.playerUid !== currentUid)
                  .map((p) => ({
                    uid: p.playerUid,
                    nickname: p.nickname,
                    subtitle: `${p.points} ${tr('pts', 'نقطة')}`,
                  }))}
                onSyncNow={() => void onSyncNow()}
                onToggleLock={() => void onToggleLock()}
                onKickPlayer={(uid) => {
                  const target = hostArcadeRoom.players?.[uid];
                  void onKickPlayer(uid, target?.nickname || tr('Player', 'لاعب'));
                }}
                testIdPrefix="arcade-host-banner"
              />
            ) : (
              <div className="host-pin-hero-controls">
                <button
                  type="button"
                  className={`btn btn-ghost btn-sm ${isArabic ? 'arabic-text' : ''}`}
                  data-testid="arcade-player-sync-btn"
                  onClick={() => void onSyncNow()}
                >
                  {tr('↻ Sync', '↻ مزامنة')}
                </button>
              </div>
            )}
          </div>

          {hostArcadeMode === 'LOCAL' && !isHostOfRoom && hostArcadeRoom.bridgedCloudPin ? (
            <div className="cloud-bridge-banner">
              <span className={`small ${isArabic ? 'arabic-text' : ''}`} style={{ fontWeight: 700 }}>
                {isArabic ? (
                  <>
                    ☁️ قام المضيف بترقية الغرفة إلى سحابية (<span className="mono" dir="ltr">{hostArcadeRoom.bridgedCloudPin}</span>)!
                  </>
                ) : (
                  <>
                    ☁️ Host upgraded this lobby to Cloud (<span className="mono" dir="ltr">{hostArcadeRoom.bridgedCloudPin}</span>)!
                  </>
                )}
              </span>
              <button
                type="button"
                className={`btn btn-primary btn-sm ${isArabic ? 'arabic-text' : ''}`}
                onClick={async () => {
                  try {
                    await onJoinHostArcadeRoom({
                      roomCode: hostArcadeRoom.bridgedCloudPin || hostArcadeRoom.roomCode,
                      nickname: joinNickInput || defaultDisplayName,
                      preferredMode: 'CLOUD',
                    });
                  } catch (err) {
                    onToastError(formatRoomErrorMessage(err, tr('Unable to switch to Cloud room.', 'تعذّر الانتقال للغرفة السحابية.')));
                  }
                }}
              >
                {tr('Switch to Cloud Room →', 'انتقل للغرفة السحابية ←')}
              </button>
            </div>
          ) : null}

          {isHostOfRoom ? (
            <div className="select-row">
              <label
                className={`xs muted ${isArabic ? 'arabic-text' : ''}`}
                htmlFor="host-lobby-game-select"
                style={{ fontWeight: 700 }}
              >
                {tr('Switch Lobby Game:', 'تغيير لعبة الغرفة:')}
              </label>
              <select
                id="host-lobby-game-select"
                className="field field-compact"
                style={{ minWidth: 210 }}
                value={hostArcadeRoom.gameMode}
                onChange={(e) => {
                  const found = cards.find((c) => c.id === e.target.value);
                  if (found) {
                    onPlayClick();
                    onStartHostArcadeRoom({
                      gameMode: found.id,
                      gameTitle: found.title,
                      nextStatus: hostArcadeRoom.status === 'LOBBY' ? 'LOBBY' : 'PLAYING',
                    });
                  }
                }}
              >
                {cards.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.icon} {cardTitle(c)}
                  </option>
                ))}
              </select>
            </div>
          ) : null}

          <div className="host-stage-grid">
            <ArcadeTeamProgress
              title={tr('Arcade Team Progress (Live Lobby Dash)', 'تقدّم فرق الآركيد (بث مباشر)')}
              subtitle={
                isArabic
                  ? `شارك الرمز ${hostArcadeRoom.roomCode} مع الأصدقاء · اختر فريقك أدناه`
                  : `Share PIN ${hostArcadeRoom.roomCode} across tabs or devices · Pick your team below`
              }
              roomCode={hostArcadeRoom.roomCode}
              hostName={hostArcadeRoom.hostName}
              status={hostArcadeRoom.status}
              teams={hostArcadeRoom.teams}
              teamMetrics={hostArcadeRoom.teamMetrics}
              myTeamId={myRoomTeamId}
              isArabic={isArabic}
              onSelectTeam={(teamId) => {
                onPlayClick();
                onSwitchTeam(teamId);
              }}
            />
            {renderHostRoomChatCard()}
          </div>
        </section>
      ) : null}

      <div className="row-between row-wrap">
        <div className="row-wrap" dir={isArabic ? 'rtl' : 'ltr'}>
          <button
            type="button"
            className={`chip ${multiplayerPanel === 'NONE' && !hostArcadeRoom ? 'selected' : ''} ${isArabic ? 'arabic-text' : ''}`}
            onClick={() => {
              onPlayClick();
              onSetMultiplayerPanel('NONE');
            }}
          >
            {tr('🧑 Solo Play', '🧑 لعب فردي')}
          </button>
          <button
            type="button"
            className={`chip ${multiplayerPanel === 'HOST' ? 'selected' : ''} ${isArabic ? 'arabic-text' : ''}`}
            onClick={() => {
              onPlayClick();
              onSetMultiplayerPanel((p) => (p === 'HOST' ? 'NONE' : 'HOST'));
            }}
          >
            {tr('📡 Host Multiplayer', '📡 استضافة غرفة')}
          </button>
          <button
            type="button"
            className={`chip ${multiplayerPanel === 'JOIN' ? 'selected' : ''} ${isArabic ? 'arabic-text' : ''}`}
            onClick={() => {
              onPlayClick();
              onSetMultiplayerPanel((p) => (p === 'JOIN' ? 'NONE' : 'JOIN'));
            }}
          >
            {tr('🔑 Join Host PIN', '🔑 انضمام برمز PIN')}
          </button>
        </div>
      </div>

      {multiplayerPanel === 'HOST' ? (
        <div className="card card-soft-primary stack-sm" data-testid="host-arcade-setup" dir={isArabic ? 'rtl' : 'ltr'}>
          <div className="row-between row-wrap">
            <div className={`card-title ${isArabic ? 'arabic-text' : ''}`} style={{ margin: 0 }}>
              {tr('Host Multiplayer Room Setup', 'إعداد غرفة اللعب الجماعي')}
            </div>
            <div className="row-wrap" style={{ gap: 6 }}>
              <button
                type="button"
                className={`chip ${hostSetupRoomMode === 'LOCAL' ? 'selected' : ''} ${isArabic ? 'arabic-text' : ''}`}
                onClick={() => onSetHostSetupRoomMode('LOCAL')}
              >
                {tr('📡 Local Cross-Tab', '📡 محلية بين النوافذ')}
              </button>
              <button
                type="button"
                className={`chip ${hostSetupRoomMode === 'CLOUD' ? 'selected' : ''} ${isArabic ? 'arabic-text' : ''}`}
                onClick={() => onSetHostSetupRoomMode('CLOUD')}
              >
                {tr('☁️ Cloud Cross-Device', '☁️ سحابية بين الأجهزة')}
              </button>
            </div>
          </div>
          <div className="grid-2">
            <div className="stack-xs">
              <label className={`field-label ${isArabic ? 'arabic-text' : ''}`} htmlFor="host-setup-game">
                {tr('Choose Arcade or Roblox Game', 'اختر لعبة آركيد أو تحدي فرق')}
              </label>
              <select
                id="host-setup-game"
                className="field"
                value={hostSetupMode}
                onChange={(e) => onSetHostSetupMode(e.target.value)}
              >
                {cards.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.icon} {cardTitle(c)}
                  </option>
                ))}
              </select>
            </div>
            <div className="stack-xs">
              <label className={`field-label ${isArabic ? 'arabic-text' : ''}`}>
                {tr('Teams & Target Tasks', 'الفرق وعدد المهام')}
              </label>
              <div className="row-wrap">
                {[2, 3, 4].map((cnt) => (
                  <button
                    key={cnt}
                    type="button"
                    className={`chip ${hostSetupTeams === cnt ? 'selected' : ''} ${isArabic ? 'arabic-text' : ''}`}
                    onClick={() => onSetHostSetupTeams(cnt)}
                  >
                    {isArabic ? `${cnt} فرق` : `${cnt} Teams`}
                  </button>
                ))}
                {[6, 8, 12].map((tasks) => (
                  <button
                    key={tasks}
                    type="button"
                    className={`chip ${hostSetupTasks === tasks ? 'selected' : ''} ${isArabic ? 'arabic-text' : ''}`}
                    onClick={() => onSetHostSetupTasks(tasks)}
                  >
                    {isArabic ? `${tasks} مهام` : `${tasks} Tasks`}
                  </button>
                ))}
              </div>
            </div>
          </div>
          <button
            type="button"
            className={`btn btn-primary ${isArabic ? 'arabic-text' : ''}`}
            disabled={hostActionBusy}
            onClick={async () => {
              const chosen = cards.find((c) => c.id === hostSetupMode) || cards[0];
              onSetHostActionBusy(true);
              try {
                await onCreateHostArcadeRoom({
                  gameMode: chosen.id,
                  gameTitle: chosen.title,
                  teamCount: hostSetupTeams,
                  targetTasks: hostSetupTasks,
                  mode: hostSetupRoomMode,
                });
                onSetMultiplayerPanel('NONE');
                onSetCloudPromptAction(null);
              } catch (err) {
                if (err instanceof Error && err.message === 'CLOUD_SIGN_IN_REQUIRED') {
                  onSetCloudPromptAction('HOST');
                } else {
                  onToastError(formatRoomErrorMessage(err, tr('Could not open host lobby.', 'تعذّر فتح غرفة الاستضافة.')));
                }
              } finally {
                onSetHostActionBusy(false);
              }
            }}
          >
            {hostActionBusy
              ? tr('Opening Lobby...', 'جارٍ فتح الغرفة...')
              : hostSetupRoomMode === 'CLOUD'
              ? tr('☁️ Open Cloud PIN Lobby', '☁️ فتح غرفة سحابية')
              : tr('📡 Open Local PIN Lobby', '📡 فتح غرفة محلية')}
          </button>
        </div>
      ) : null}

      {multiplayerPanel === 'JOIN' ? (
        <form
          className="card card-soft-primary stack-sm"
          dir={isArabic ? 'rtl' : 'ltr'}
          onSubmit={async (e) => {
            e.preventDefault();
            onSetHostActionBusy(true);
            try {
              await onJoinHostArcadeRoom({
                roomCode: joinPinInput,
                nickname: joinNickInput,
              });
              onSetMultiplayerPanel('NONE');
              onSetJoinPinInput('');
              onSetCloudPromptAction(null);
            } catch (err) {
              if (err instanceof Error && err.message === 'CLOUD_SIGN_IN_REQUIRED') {
                onSetCloudPromptAction('JOIN');
              } else {
                onToastError(formatRoomErrorMessage(err, tr('Unable to join room PIN.', 'تعذّر الانضمام برمز الغرفة.')));
              }
            } finally {
              onSetHostActionBusy(false);
            }
          }}
        >
          <div className={`card-title ${isArabic ? 'arabic-text' : ''}`} style={{ margin: 0 }}>
            {tr('Join Host Arcade Room', 'الانضمام لغرفة آركيد')}
          </div>
          <div className="grid-2">
            <input
              type="text"
              dir="ltr"
              className="field mono"
              value={joinPinInput}
              onChange={(e) => onSetJoinPinInput(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6))}
              placeholder={tr('ENTER 6-CHAR PIN', 'أدخل الرمز (6 أحرف)')}
              maxLength={6}
              style={{ textTransform: 'uppercase', letterSpacing: '0.12em', fontWeight: 800 }}
              aria-label={tr('Host room PIN', 'رمز غرفة المضيف')}
            />
            <input
              type="text"
              dir="auto"
              className="field"
              value={joinNickInput}
              onChange={(e) => onSetJoinNickInput(e.target.value)}
              placeholder={tr('Your nickname', 'اسمك المستعار')}
              aria-label={tr('Player nickname', 'اسم اللاعب')}
              maxLength={32}
            />
          </div>
          <button
            type="submit"
            className={`btn btn-primary ${isArabic ? 'arabic-text' : ''}`}
            disabled={hostActionBusy}
          >
            {hostActionBusy ? tr('Joining...', 'جارٍ الانضمام...') : tr('🔑 Join Multiplayer Lobby', '🔑 انضم إلى الغرفة')}
          </button>
        </form>
      ) : null}

      {cloudPromptAction ? (
        <div className="cloud-bridge-banner" data-testid="arcade-cloud-signin-banner" dir={isArabic ? 'rtl' : 'ltr'}>
          <span className={`small ${isArabic ? 'arabic-text' : ''}`} style={{ fontWeight: 700 }}>
            {tr(
              '☁️ Google Sign-In enables Cloud cross-device hosting and bridging local rooms.',
              '☁️ يتيح تسجيل الدخول بحساب Google استضافة الغرف السحابية وترقية الغرف المحلية.'
            )}
          </span>
          <div className="row-wrap">
            <button
              type="button"
              className={`btn btn-primary btn-sm ${isArabic ? 'arabic-text' : ''}`}
              disabled={signingInCloud}
              onClick={async () => {
                onSetSigningInCloud(true);
                try {
                  await onSignInWithGoogle(true);
                  if (cloudPromptAction === 'BRIDGE' && hostArcadeRoom) {
                    await onConnectLocalToCloud();
                  } else if (cloudPromptAction === 'HOST') {
                    const chosen = cards.find((c) => c.id === hostSetupMode) || cards[0];
                    await onCreateHostArcadeRoom({
                      gameMode: chosen.id,
                      gameTitle: chosen.title,
                      teamCount: hostSetupTeams,
                      targetTasks: hostSetupTasks,
                      mode: 'CLOUD',
                    });
                    onSetMultiplayerPanel('NONE');
                  } else if (cloudPromptAction === 'JOIN' && joinPinInput.trim().length === 6) {
                    await onJoinHostArcadeRoom({
                      roomCode: joinPinInput,
                      nickname: joinNickInput,
                      preferredMode: 'CLOUD',
                    });
                    onSetMultiplayerPanel('NONE');
                    onSetJoinPinInput('');
                  }
                  onSetCloudPromptAction(null);
                } catch (err) {
                  onToastError(formatRoomErrorMessage(err, tr('Google Sign-In did not complete.', 'لم يكتمل تسجيل الدخول بحساب Google.')));
                } finally {
                  onSetSigningInCloud(false);
                }
              }}
            >
              {signingInCloud ? tr('Signing in...', 'جارٍ تسجيل الدخول...') : tr('Sign in with Google & Continue', 'سجّل الدخول بحساب Google')}
            </button>
            <button
              type="button"
              className={`btn btn-outline btn-sm ${isArabic ? 'arabic-text' : ''}`}
              onClick={() => onSetCloudPromptAction(null)}
            >
              {tr('Dismiss', 'إغلاق')}
            </button>
          </div>
        </div>
      ) : null}
    </>
  );
};
