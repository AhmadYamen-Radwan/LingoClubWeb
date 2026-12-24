import React, { useEffect, useRef, useState } from 'react';
import { useApp } from '../context/AppContext';
import { formatRelTimeLocalized } from '../utils/i18n';

const SyncSpinnerIcon: React.FC = () => (
  <svg
    className="cloud-sync-spinner"
    width="13"
    height="13"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2.6"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="M21 12a9 9 0 1 1-6.219-8.56" />
  </svg>
);

export const CloudSyncIndicator: React.FC = () => {
  const {
    cloudSyncState,
    pendingSyncCount,
    flushPendingSyncQueue,
    uiStrings,
    language,
    isArabic,
    isOfflineMode,
    recheckCloudConnection,
    connectLocalQuizRoomToCloud,
    connectLocalArcadeToCloud,
    signInWithGoogle,
    toast,
    navigate,
    sfx,
  } = useApp();

  const [open, setOpen] = useState(false);
  const [busyAction, setBusyAction] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (ev: MouseEvent | TouchEvent) => {
      const target = ev.target as Node | null;
      if (containerRef.current && target && !containerRef.current.contains(target)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const s = uiStrings.sync;
  const statusLabel =
    cloudSyncState.status === 'SYNCING'
      ? s.syncingLabel
      : cloudSyncState.status === 'ONLINE'
        ? s.onlineLabel
        : s.offlineLabel;

  const statusClass =
    cloudSyncState.status === 'SYNCING'
      ? 'is-syncing'
      : cloudSyncState.status === 'ONLINE'
        ? 'is-online'
        : 'is-offline';

  const canBridgeQuiz =
    cloudSyncState.roomKind === 'QUIZ' &&
    cloudSyncState.roomMode === 'LOCAL' &&
    !cloudSyncState.bridgedCloudPin &&
    cloudSyncState.isHost &&
    !isOfflineMode &&
    cloudSyncState.browserOnline;

  const canBridgeArcade =
    cloudSyncState.roomKind === 'ARCADE' &&
    cloudSyncState.roomMode === 'LOCAL' &&
    !cloudSyncState.bridgedCloudPin &&
    cloudSyncState.isHost &&
    !isOfflineMode &&
    cloudSyncState.browserOnline;

  const showSpeakingBridgeHint =
    cloudSyncState.roomKind === 'SPEAKING' &&
    cloudSyncState.roomMode === 'LOCAL' &&
    !cloudSyncState.bridgedCloudPin;

  const handleBridgeQuiz = async () => {
    setBusyAction(true);
    try {
      await connectLocalQuizRoomToCloud();
    } catch (err) {
      toast(err instanceof Error ? err.message : s.bridgeFailedFallback, 'error');
    } finally {
      setBusyAction(false);
    }
  };

  const handleBridgeArcade = async () => {
    setBusyAction(true);
    try {
      await connectLocalArcadeToCloud();
    } catch (err) {
      toast(err instanceof Error ? err.message : s.bridgeFailedFallback, 'error');
    } finally {
      setBusyAction(false);
    }
  };

  const handleRecheck = async () => {
    sfx.playClick();
    setBusyAction(true);
    try {
      const ok = await recheckCloudConnection();
      if (ok && pendingSyncCount > 0 && !isOfflineMode) {
        await flushPendingSyncQueue();
      }
      toast(ok ? s.firestoreReachable : s.firestoreUnreachable, ok ? 'info' : 'error');
    } finally {
      setBusyAction(false);
    }
  };

  const handleFlushQueue = async () => {
    sfx.playClick();
    setBusyAction(true);
    try {
      await flushPendingSyncQueue();
    } finally {
      setBusyAction(false);
    }
  };

  const handleSignIn = async () => {
    sfx.playClick();
    setBusyAction(true);
    try {
      await signInWithGoogle(true);
    } catch (err) {
      const msg = err instanceof Error ? err.message : s.signInRequiredFallback;
      toast(msg, 'error');
      setOpen(false);
      navigate('auth');
    } finally {
      setBusyAction(false);
    }
  };

  const activeRoomLine =
    cloudSyncState.roomKind !== 'NONE' && cloudSyncState.roomCode
      ? s.activeRoomSummary(
          s.roomKindLabels[cloudSyncState.roomKind],
          cloudSyncState.roomCode,
          cloudSyncState.roomMode === 'CLOUD' ? s.roomModeCloud : s.roomModeLocal
        )
      : s.noActiveRoom;

  const lastSyncRel = cloudSyncState.lastSyncedAtMs
    ? formatRelTimeLocalized(cloudSyncState.lastSyncedAtMs, language)
    : null;

  return (
    <div ref={containerRef} className="cloud-sync-anchor">
      <button
        type="button"
        className={`cloud-sync-pill ${statusClass}`}
        data-testid="cloud-sync-indicator"
        data-sync-status={cloudSyncState.status}
        data-sync-reason={cloudSyncState.reason}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={s.buildPillAria(statusLabel)}
        title={s.reasonDescriptions[cloudSyncState.reason]}
        onClick={() => {
          sfx.playClick();
          setOpen((v) => !v);
        }}
      >
        {cloudSyncState.status === 'SYNCING' ? (
          <SyncSpinnerIcon />
        ) : (
          <span className="cloud-sync-dot" aria-hidden="true" />
        )}
        <span className={`cloud-sync-text ${isArabic ? 'arabic-text' : ''}`}>{statusLabel}</span>
      </button>

      {open ? (
        <div
          dir={isArabic ? 'rtl' : 'ltr'}
          className={`cloud-sync-popover card stack-sm ${isArabic ? 'arabic-text' : ''}`}
          role="dialog"
          aria-label={s.popoverTitle}
          data-testid="cloud-sync-popover"
        >
          <div className="row-between" style={{ gap: 8 }}>
            <div className="row" style={{ gap: 8, minWidth: 0 }}>
              <span className={`cloud-sync-badge ${statusClass}`}>
                {cloudSyncState.status === 'SYNCING' ? (
                  <SyncSpinnerIcon />
                ) : (
                  <span className="cloud-sync-dot" aria-hidden="true" />
                )}
                <span>{statusLabel}</span>
              </span>
              <strong className="small" style={{ overflowWrap: 'anywhere' }}>
                {s.popoverTitle}
              </strong>
            </div>
            <button
              type="button"
              className="btn-icon"
              aria-label={s.closeBtnAria}
              onClick={() => setOpen(false)}
            >
              <span aria-hidden="true" style={{ fontSize: '0.9rem' }}>✕</span>
            </button>
          </div>

          <p className="xs muted" style={{ margin: 0 }}>
            {s.reasonDescriptions[cloudSyncState.reason]}
          </p>

          <div className="card card-soft-primary stack-xs" style={{ padding: 10 }}>
            <span className="xs muted" style={{ fontWeight: 800 }}>
              {s.roomStatusHeading}
            </span>
            <strong className="xs" style={{ overflowWrap: 'anywhere' }}>
              {cloudSyncState.roomKind !== 'NONE' && cloudSyncState.roomCode ? (
                <>
                  {s.roomKindLabels[cloudSyncState.roomKind]} ·{' '}
                  <bdi dir="ltr" className="mono">{cloudSyncState.roomCode}</bdi> ·{' '}
                  {cloudSyncState.roomMode === 'CLOUD' ? s.roomModeCloud : s.roomModeLocal}
                </>
              ) : (
                activeRoomLine
              )}
            </strong>
            {cloudSyncState.bridgedCloudPin ? (
              <span className="xs" style={{ color: 'var(--tertiary)', fontWeight: 700 }}>
                {s.bridgedBadge(cloudSyncState.bridgedCloudPin).replace(cloudSyncState.bridgedCloudPin, '')}
                <bdi dir="ltr" className="mono">{cloudSyncState.bridgedCloudPin}</bdi>
              </span>
            ) : null}
            {cloudSyncState.activeSyncOps > 0 ? (
              <span className="xs" style={{ color: 'var(--on-accent-soft)', fontWeight: 700 }}>
                {s.activeSyncOpsBadge(cloudSyncState.activeSyncOps)}
              </span>
            ) : null}
            {lastSyncRel ? (
              <span className="xs muted">{s.lastSyncedLabel(lastSyncRel)}</span>
            ) : null}
          </div>

          <div className="stack-xs" style={{ gap: 6 }}>
            <span className="xs muted" style={{ fontWeight: 800 }}>
              {s.cloudHealthHeading}
            </span>
            <div className="row-wrap" style={{ gap: 6 }}>
              <span className={`badge-pill ${cloudSyncState.browserOnline ? 'card-soft-mint' : 'card-soft-secondary'}`}>
                {cloudSyncState.browserOnline ? s.networkOnline : s.networkOffline}
              </span>
              <span className={`badge-pill ${cloudSyncState.firestoreConnected ? 'card-soft-mint' : 'card-soft-amber'}`}>
                {cloudSyncState.firestoreConnected ? s.firestoreReachable : s.firestoreUnreachable}
              </span>
              <span className={`badge-pill ${!isOfflineMode ? 'card-soft-primary' : ''}`}>
                {!isOfflineMode ? s.accountSignedIn : s.accountGuest}
              </span>
            </div>
          </div>

          <div className="stack-xs" style={{ gap: 6 }}>
            <span className="xs muted" style={{ fontWeight: 800 }}>
              {s.offlineCacheHeading}
            </span>
            <div className="row-wrap" style={{ gap: 6 }}>
              <span
                className={`badge-pill ${cloudSyncState.indexedDbReady ? 'card-soft-mint' : 'card-soft-amber'}`}
                data-testid="cloud-sync-idb-status"
              >
                {cloudSyncState.indexedDbReady ? s.idbReadyLabel : s.idbUnavailableLabel}
              </span>
              <span
                className={`badge-pill ${cloudSyncState.serviceWorkerReady || cloudSyncState.cacheStoragePopulated ? 'card-soft-mint' : ''}`}
                data-testid="cloud-sync-sw-status"
              >
                {cloudSyncState.serviceWorkerReady || cloudSyncState.cacheStoragePopulated
                  ? s.swReadyLabel
                  : s.swWarmingLabel}
              </span>
              {pendingSyncCount > 0 ? (
                <span className="badge-pill card-soft-amber" data-testid="cloud-sync-queue-count">
                  {s.pendingQueueBadge(pendingSyncCount)}
                </span>
              ) : null}
            </div>
          </div>

          <div className="stack-xs" style={{ gap: 6 }}>
            {!isOfflineMode &&
            pendingSyncCount > 0 &&
            cloudSyncState.browserOnline &&
            cloudSyncState.firestoreConnected ? (
              <button
                type="button"
                className="btn btn-mint btn-sm btn-full"
                disabled={busyAction}
                onClick={() => void handleFlushQueue()}
              >
                {s.syncQueueNowBtn}
              </button>
            ) : null}
            {canBridgeQuiz ? (
              <button
                type="button"
                className="btn btn-mint btn-sm btn-full"
                disabled={busyAction}
                onClick={() => void handleBridgeQuiz()}
              >
                {s.connectQuizToCloudBtn}
              </button>
            ) : null}
            {canBridgeArcade ? (
              <button
                type="button"
                className="btn btn-mint btn-sm btn-full"
                disabled={busyAction}
                onClick={() => void handleBridgeArcade()}
              >
                {s.connectArcadeToCloudBtn}
              </button>
            ) : null}
            {showSpeakingBridgeHint ? (
              <span className="xs muted">{s.openSpeakingBridgeHint}</span>
            ) : null}
            {isOfflineMode ? (
              <button
                type="button"
                className="btn btn-primary btn-sm btn-full"
                disabled={busyAction}
                onClick={() => void handleSignIn()}
              >
                {s.signInForCloudBtn}
              </button>
            ) : null}
            <button
              type="button"
              className="btn btn-outline btn-sm btn-full"
              disabled={busyAction}
              onClick={() => void handleRecheck()}
            >
              {s.recheckConnectionBtn}
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
};
