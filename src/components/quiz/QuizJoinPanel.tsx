import React from 'react';
import { QuizRoom, RoomStatus } from '../../types';
import { AVATAR_COLOR_HEX } from '../../utils/constants';
import {
  filterActiveCloudRooms,
  formatRoomErrorMessage,
} from '../../utils/roomAccess';
import {
  extractRoomCodeFromError,
  isPermissionDeniedError,
} from '../../utils/studyChallenges';
import { getStudioCopy } from '../../utils/studioStrings';
import { UiStrings } from '../../utils/i18n';

export interface QuizJoinPanelProps {
  joinPin: string;
  setJoinPin: (pin: string) => void;
  joinNick: string;
  setJoinNick: (nick: string) => void;
  joinColor: string;
  setJoinColor: (color: string) => void;
  joining: boolean;
  setJoining: (val: boolean) => void;
  isArabic: boolean;
  uiStrings: UiStrings;
  cloudQuizRooms: QuizRoom[];
  permissionError: { roomCode: string; message: string } | null;
  setPermissionError: (err: { roomCode: string; message: string } | null) => void;
  onSubmit: (e: React.FormEvent) => void;
  onOpenRequestAccess: () => void;
  onJoinOpenRoom: (params: {
    roomCode: string;
    nickname: string;
    avatarColor: string;
    preferredMode: 'CLOUD';
  }) => Promise<void>;
  onClearCloudPrompt: () => void;
  onPlaySuccess: () => void;
  onToast: (msg: string, kind?: 'info' | 'error') => void;
}

export const QuizJoinPanel: React.FC<QuizJoinPanelProps> = ({
  joinPin,
  setJoinPin,
  joinNick,
  setJoinNick,
  joinColor,
  setJoinColor,
  joining,
  setJoining,
  isArabic,
  uiStrings,
  cloudQuizRooms,
  permissionError,
  setPermissionError,
  onSubmit,
  onOpenRequestAccess,
  onJoinOpenRoom,
  onClearCloudPrompt,
  onPlaySuccess,
  onToast,
}) => {
  const requestAccessCopy = getStudioCopy(isArabic ? 'ar' : 'en').requestAccess;
  const discoverableQuiz = filterActiveCloudRooms(cloudQuizRooms, [
    RoomStatus.PODIUM,
    'PODIUM',
    'FINISHED',
  ]);

  return (
    <form onSubmit={onSubmit} className="card stack-sm">
      <h2 className={`card-title ${isArabic ? 'arabic-text' : ''}`} style={{ margin: 0 }}>
        {uiStrings.views.quizJoinByPinTitle}
      </h2>
      <div className="grid-2">
        <div className="stack-xs">
          <label htmlFor="quiz-join-pin" className={`field-label ${isArabic ? 'arabic-text' : ''}`}>
            {uiStrings.views.quizRoomPinLabel}
          </label>
          <input
            id="quiz-join-pin"
            type="text"
            dir="ltr"
            className="field mono"
            value={joinPin}
            onChange={(e) =>
              setJoinPin(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6))
            }
            placeholder="ABC123"
            maxLength={6}
            style={{ textTransform: 'uppercase', letterSpacing: '0.1em', fontWeight: 800 }}
          />
        </div>
        <div className="stack-xs">
          <label htmlFor="quiz-join-nick" className={`field-label ${isArabic ? 'arabic-text' : ''}`}>
            {uiStrings.views.quizNicknameLabel}
          </label>
          <input
            id="quiz-join-nick"
            type="text"
            dir="auto"
            className="field"
            value={joinNick}
            onChange={(e) => setJoinNick(e.target.value)}
            maxLength={24}
          />
        </div>
      </div>

      <div className="row-between row-wrap">
        <div className="row" style={{ gap: 6 }}>
          {Object.keys(AVATAR_COLOR_HEX).map((tag) => (
            <button
              key={tag}
              type="button"
              aria-label={`Select ${tag} avatar color`}
              onClick={() => setJoinColor(tag)}
              style={{
                width: 28,
                height: 28,
                borderRadius: '50%',
                border: joinColor === tag ? '3px solid var(--ink)' : '2px solid transparent',
                background: AVATAR_COLOR_HEX[tag],
                cursor: 'pointer',
              }}
            />
          ))}
        </div>
        <button
          type="submit"
          className={`btn btn-primary btn-sm ${isArabic ? 'arabic-text' : ''}`}
          disabled={joining}
        >
          {joining ? '...' : uiStrings.views.quizJoinRoomBtn}
        </button>
      </div>

      {permissionError ? (
        <div
          className="card card-soft-coral stack-xs"
          role="alert"
          data-testid="permission-error-banner"
          style={{ padding: 12 }}
        >
          <strong className={`small ${isArabic ? 'arabic-text' : ''}`}>
            {requestAccessCopy.bannerTitle}
          </strong>
          <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`}>
            {requestAccessCopy.bannerHint(permissionError.roomCode || undefined)}
          </span>
          <div className="row-wrap" style={{ gap: 8 }}>
            <button
              type="button"
              data-testid="request-access-btn"
              className={`btn btn-primary btn-sm ${isArabic ? 'arabic-text' : ''}`}
              onClick={onOpenRequestAccess}
            >
              {requestAccessCopy.requestBtn}
            </button>
            <button
              type="button"
              className={`btn btn-outline btn-sm ${isArabic ? 'arabic-text' : ''}`}
              onClick={() => setPermissionError(null)}
            >
              {requestAccessCopy.dismissBtn}
            </button>
          </div>
        </div>
      ) : null}

      {discoverableQuiz.length > 0 ? (
        <div className="stack-xs" data-testid="quiz-open-rooms-list" style={{ marginTop: 4 }}>
          <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`} style={{ fontWeight: 700 }}>
            {isArabic
              ? `🟢 غرف سحابية مفتوحة (${discoverableQuiz.length}):`
              : `🟢 Open Cloud Quiz Rooms (${discoverableQuiz.length}):`}
          </span>
          <div className="row-wrap" style={{ gap: 6 }}>
            {discoverableQuiz.slice(0, 6).map((rm) => (
              <button
                key={rm.roomCode}
                type="button"
                className="chip"
                disabled={joining}
                onClick={async () => {
                  setJoining(true);
                  try {
                    await onJoinOpenRoom({
                      roomCode: rm.roomCode,
                      nickname: joinNick,
                      avatarColor: joinColor,
                      preferredMode: 'CLOUD',
                    });
                    onClearCloudPrompt();
                    setPermissionError(null);
                    onPlaySuccess();
                  } catch (err) {
                    const msg = formatRoomErrorMessage(err, 'Could not join room.');
                    if (isPermissionDeniedError(err)) {
                      setPermissionError({
                        roomCode: extractRoomCodeFromError(err) || rm.roomCode,
                        message: msg,
                      });
                    }
                    onToast(msg, 'error');
                  } finally {
                    setJoining(false);
                  }
                }}
              >
                ⚡ <span className="mono">{rm.roomCode}</span> · {rm.quizTitle} ({rm.hostName})
              </button>
            ))}
          </div>
        </div>
      ) : null}
    </form>
  );
};
