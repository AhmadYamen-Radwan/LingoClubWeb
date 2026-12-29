import React from 'react';
import { ActiveRoomBookmark, AppRoute, HostArcadeRoom } from '../../types';
import type { LocalSpeakingRoom } from '../../services/nearbySync';
import { resolveTextDirection } from '../../utils/gameLogic';
import { SPEAKING_COMPETITION_CHALLENGES } from '../../utils/speakingCompetition';

const AR_ROOM_STATUS_LABELS: Record<string, string> = {
  LOBBY: 'صالة الانتظار',
  WAITING: 'بانتظار اللاعبين',
  QUESTION: 'سؤال نشط',
  ACTIVE: 'جولة نشطة',
  PLAYING: 'قيد اللعب',
  REVEAL: 'عرض الإجابة',
  INTERMISSION: 'استراحة',
  RESULTS: 'النتائج',
  LEADERBOARD: 'لوحة المتصدرين',
  PODIUM: 'منصة التتويج',
  FINISHED: 'انتهت',
};

function localizeRoomStatus(status: string, isArabic: boolean): string {
  if (!isArabic) return status;
  return AR_ROOM_STATUS_LABELS[String(status || '').trim().toUpperCase()] || status;
}

interface HomeRoomBannersProps {
  isArabic: boolean;
  isSiteOwner: boolean;
  dailyDigestPending: boolean;
  dailyNoticeDismissed: boolean;
  showBookmarkBanner: boolean;
  activeRoomBookmark: ActiveRoomBookmark | null;
  roomSessionCode?: string;
  roomSessionTitle?: string;
  roomSessionStatus?: string;
  roomSessionPlayersCount?: number;
  hostArcadeRoom: HostArcadeRoom | null;
  speakingRoom: LocalSpeakingRoom | null;
  cloudRoomBadge: string;
  localRoomBadge: string;
  rejoinRoomBtn: string;
  dismissBookmarkAria: string;
  returnToRoomBtn: string;
  returnToArcadeBtn: string;
  liveQuizBannerSub: (status: string, count: number) => string;
  hostArcadeBannerSub: (status: string, count: number) => string;
  onRejoinBookmark: () => void;
  onDismissBookmark: () => void;
  onDismissDailyNotice: () => void;
  onNavigate: (route: AppRoute) => void;
}

export const HomeRoomBanners: React.FC<HomeRoomBannersProps> = ({
  isArabic,
  isSiteOwner,
  dailyDigestPending,
  dailyNoticeDismissed,
  showBookmarkBanner,
  activeRoomBookmark,
  roomSessionCode,
  roomSessionTitle,
  roomSessionStatus,
  roomSessionPlayersCount = 0,
  hostArcadeRoom,
  speakingRoom,
  cloudRoomBadge,
  localRoomBadge,
  rejoinRoomBtn,
  dismissBookmarkAria,
  returnToRoomBtn,
  returnToArcadeBtn,
  liveQuizBannerSub,
  hostArcadeBannerSub,
  onRejoinBookmark,
  onDismissBookmark,
  onDismissDailyNotice,
  onNavigate,
}) => (
  <>
    {showBookmarkBanner && activeRoomBookmark ? (
      <div className="rejoin-banner stage-enter" data-testid="rejoin-room-banner">
        <div className="stack-xs" style={{ gap: 2 }}>
          <div className="row-wrap" style={{ gap: 6 }}>
            <span dir="ltr" className="badge-pill card-soft-primary mono">
              {activeRoomBookmark.kind} · {activeRoomBookmark.roomCode}
            </span>
            <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`}>
              {activeRoomBookmark.mode === 'CLOUD' ? cloudRoomBadge : localRoomBadge}
            </span>
          </div>
          <strong className={isArabic ? 'arabic-text' : ''}>
            {isArabic ? 'العودة إلى غرفة: ' : 'Rejoin: '}
            <bdi dir={resolveTextDirection(activeRoomBookmark.title)}>
              {activeRoomBookmark.title}
            </bdi>
          </strong>
        </div>
        <div className="row" style={{ gap: 8 }}>
          <button
            type="button"
            className={`btn btn-primary btn-sm ${isArabic ? 'arabic-text' : ''}`}
            onClick={onRejoinBookmark}
          >
            {rejoinRoomBtn}
          </button>
          <button
            type="button"
            className="btn-icon"
            aria-label={dismissBookmarkAria}
            onClick={onDismissBookmark}
          >
            ✕
          </button>
        </div>
      </div>
    ) : null}

    {isSiteOwner && dailyDigestPending && !dailyNoticeDismissed ? (
      <div
        className="card card-soft-mint row-between row-wrap"
        data-testid="owner-daily-digest-banner"
      >
        <div className="stack-xs" style={{ gap: 2 }}>
          <strong className={isArabic ? 'arabic-text' : ''}>
            {isArabic
              ? 'ملخص زوار اليوم جاهز للمراجعة والإرسال'
              : 'Daily Visitor Summary Ready for Review'}
          </strong>
          <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`}>
            {isArabic
              ? 'اضغط لمراجعة زوار اليوم وتأكيد إرسال التقرير بالبريد.'
              : 'Open the private summary view to review today’s visitors and confirm sending your daily email report.'}
          </span>
        </div>
        <div className="row" style={{ gap: 8 }}>
          <button
            type="button"
            className={`btn btn-mint btn-sm ${isArabic ? 'arabic-text' : ''}`}
            onClick={() => onNavigate('owner_visits')}
          >
            {isArabic ? 'مراجعة وإرسال التقرير' : 'Review & Send Digest'}
          </button>
          <button
            type="button"
            className="btn-icon"
            aria-label={isArabic ? 'إخفاء التذكير' : 'Dismiss reminder'}
            onClick={onDismissDailyNotice}
          >
            ✕
          </button>
        </div>
      </div>
    ) : null}

    {roomSessionCode && roomSessionTitle && roomSessionStatus ? (
      <div className="card card-soft-primary row-between row-wrap stage-enter">
        <div>
          <strong className={isArabic ? 'arabic-text' : ''}>
            ⚡ <bdi dir="ltr" className="mono">{roomSessionCode}</bdi> ·{' '}
            <bdi dir={resolveTextDirection(roomSessionTitle)}>
              {roomSessionTitle}
            </bdi>
          </strong>
          <div className={`xs muted ${isArabic ? 'arabic-text' : ''}`}>
            {liveQuizBannerSub(localizeRoomStatus(roomSessionStatus, isArabic), roomSessionPlayersCount)}
          </div>
        </div>
        <button
          type="button"
          className={`btn btn-primary btn-sm ${isArabic ? 'arabic-text' : ''}`}
          onClick={() => onNavigate('quiz')}
        >
          {returnToRoomBtn}
        </button>
      </div>
    ) : null}

    {hostArcadeRoom ? (
      <div className="card card-soft-mint row-between row-wrap stage-enter">
        <div>
          <strong className={isArabic ? 'arabic-text' : ''}>
            🎮 <bdi dir="ltr" className="mono">{hostArcadeRoom.roomCode}</bdi> ·{' '}
            <bdi dir={resolveTextDirection(hostArcadeRoom.gameTitle)}>
              {hostArcadeRoom.gameTitle}
            </bdi>
          </strong>
          <div className={`xs muted ${isArabic ? 'arabic-text' : ''}`}>
            {hostArcadeBannerSub(
              localizeRoomStatus(hostArcadeRoom.status, isArabic),
              Object.keys(hostArcadeRoom.players || {}).length
            )}
          </div>
        </div>
        <button
          type="button"
          className={`btn btn-mint btn-sm ${isArabic ? 'arabic-text' : ''}`}
          onClick={() => onNavigate('arcade')}
        >
          {returnToArcadeBtn}
        </button>
      </div>
    ) : null}

    {speakingRoom ? (
      <div className="card card-soft-amber row-between row-wrap stage-enter">
        <div>
          <strong className={isArabic ? 'arabic-text' : ''}>
            🎙️ <bdi dir="ltr" className="mono">{speakingRoom.roomCode}</bdi> ·{' '}
            <bdi
              dir={resolveTextDirection(
                SPEAKING_COMPETITION_CHALLENGES.find((c) => c.id === speakingRoom.challengeId)?.title || ''
              )}
            >
              {SPEAKING_COMPETITION_CHALLENGES.find((c) => c.id === speakingRoom.challengeId)?.title ||
                (isArabic ? 'غرفة التحدث' : 'Speaking Room')}
            </bdi>
          </strong>
          <div className={`xs muted ${isArabic ? 'arabic-text' : ''}`}>
            {isArabic ? (
              <>
                الجولة <bdi dir="ltr" className="mono tabular-nums">{speakingRoom.roundNumber}/{speakingRoom.totalRounds}</bdi> ·{' '}
                {Object.keys(speakingRoom.players || {}).length} لاعب
              </>
            ) : (
              `Round ${speakingRoom.roundNumber}/${speakingRoom.totalRounds} · ${Object.keys(speakingRoom.players || {}).length} player(s)`
            )}
          </div>
        </div>
        <button
          type="button"
          className={`btn btn-primary btn-sm ${isArabic ? 'arabic-text' : ''}`}
          onClick={() => onNavigate('speaking')}
        >
          {returnToRoomBtn}
        </button>
      </div>
    ) : null}
  </>
);
