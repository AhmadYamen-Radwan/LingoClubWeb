import React from 'react';
import { PenTool, SendHorizontal, VolumeX } from 'lucide-react';
import type { ClassroomChatEntry, ClassroomPresenceUser } from '../../types/tutor';
import { isChamberManagerRole } from '../../utils/tutorChamber';
import { getTutorCopy } from './tutorCopy';

export const ClassroomPeoplePane: React.FC<{
  presence: ClassroomPresenceUser[];
  raisedQueue: ClassroomPresenceUser[];
  currentUid: string;
  isManager: boolean;
  isArabic: boolean;
  studentCanWrite: boolean;
  openMic: boolean;
  allowedWriters: string[];
  onToggleStudentWrite: (enabled: boolean) => void;
  onToggleOpenMic: (enabled: boolean) => void;
  sendWs: (payload: Record<string, unknown>) => void;
}> = ({
  presence,
  raisedQueue,
  currentUid,
  isManager,
  isArabic,
  studentCanWrite,
  openMic,
  allowedWriters,
  onToggleStudentWrite,
  onToggleOpenMic,
  sendWs,
}) => {
  const copy = getTutorCopy(isArabic);

  return (
    <div className="stack-xs">
      <div className="row-between">
        <span className="small strong">
          {copy.peopleView} · <bdi dir="ltr" className="mono tabular-nums">{Math.max(1, presence.length)}</bdi>
        </span>
        {isManager ? (
          <button
            type="button"
            className="btn btn-outline"
            style={{ minHeight: 36, padding: '4px 10px', fontSize: 12 }}
            onClick={() => sendWs({ type: 'mute:all' })}
          >
            <VolumeX size={14} />
            <span>{copy.muteAll}</span>
          </button>
        ) : null}
      </div>

      {isManager ? (
        <div className="stack-xs" style={{ padding: '8px 10px', borderRadius: 12, background: 'var(--surface-variant)' }}>
          <label className="row small" style={{ gap: 8, cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={studentCanWrite}
              onChange={(e) => onToggleStudentWrite(e.target.checked)}
            />
            <span>{copy.allowStudentsWrite}</span>
          </label>
          <label className="row small" style={{ gap: 8, cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={openMic}
              onChange={(e) => onToggleOpenMic(e.target.checked)}
            />
            <span>{copy.openMicMode}</span>
          </label>
        </div>
      ) : null}

      {raisedQueue.length > 0 ? (
        <div
          className="stack-xs"
          data-testid="speaking-queue-card"
          style={{
            padding: '8px 10px',
            borderRadius: 12,
            border: '1px solid var(--accent)',
            background: 'rgba(245, 158, 11, 0.08)',
          }}
        >
          <div className="row-between" style={{ gap: 6 }}>
            <span className="xs strong" style={{ color: 'var(--accent)' }}>
              ✋ {copy.speakingQueue} · <bdi dir="ltr" className="mono tabular-nums">{raisedQueue.length}</bdi>
            </span>
            {isManager ? (
              <button
                type="button"
                className="btn btn-primary"
                style={{ minHeight: 32, padding: '2px 10px', fontSize: 11 }}
                onClick={() => sendWs({ type: 'speaker:promote', targetUid: raisedQueue[0].uid })}
              >
                {copy.callNext}
              </button>
            ) : null}
          </div>
          <div className="stack-xs" style={{ gap: 4 }}>
            {raisedQueue.slice(0, 5).map((q, idx) => (
              <div key={q.uid} className="row-between" style={{ gap: 6 }}>
                <span
                  className="xs strong"
                  style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}
                  dir="auto"
                >
                  <bdi dir="ltr" className="mono tabular-nums muted">{idx + 1}.</bdi> {q.displayName}
                </span>
                {isManager ? (
                  <button
                    type="button"
                    className="btn btn-outline"
                    style={{ minHeight: 30, padding: '2px 8px', fontSize: 11 }}
                    onClick={() => sendWs({ type: 'speaker:promote', targetUid: q.uid })}
                  >
                    {isArabic ? 'مايك' : 'Allow Mic'}
                  </button>
                ) : null}
              </div>
            ))}
          </div>
        </div>
      ) : null}

      <div className="stack-xs" style={{ maxHeight: 240, overflowY: 'auto' }}>
        {presence.map((u) => {
          const uIsMgr = isChamberManagerRole(u.role);
          const uIndividuallyAllowedWrite = allowedWriters.includes(u.uid);
          const uCanWrite = Boolean(u.canWrite ?? (uIsMgr || studentCanWrite || uIndividuallyAllowedWrite));
          return (
            <div
              key={u.uid}
              className="row-between"
              style={{
                padding: '8px 10px',
                borderRadius: 10,
                border: u.speaking ? '1px solid var(--tertiary)' : '1px solid var(--outline-soft)',
                gap: 6,
                flexWrap: 'wrap',
              }}
            >
              <div className="stack-xs" style={{ gap: 1, minWidth: 0, flex: '1 1 120px' }}>
                <span
                  className="small strong"
                  style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}
                  dir="auto"
                >
                  {u.displayName} {u.uid === currentUid ? (isArabic ? '(أنت)' : '(You)') : ''}
                </span>
                <span className="xs muted">
                  {copy.roles[u.role]}
                  {u.handRaised ? ` · ${isArabic ? 'يد مرفوعة' : 'Hand raised'}` : ''}
                  {u.speaking ? ` · ${isArabic ? 'يتحدث' : 'Speaking'}` : u.muted ? ` · ${isArabic ? 'مكتوم' : 'Muted'}` : ''}
                  {!uIsMgr && !studentCanWrite && uCanWrite ? ` · ${copy.canWriteLabel}` : ''}
                </span>
              </div>

              {isManager && !uIsMgr ? (
                <div className="row" style={{ gap: 4, flexWrap: 'wrap' }}>
                  {u.handRaised || !u.canSpeak ? (
                    <button
                      type="button"
                      className="btn btn-outline"
                      style={{ minHeight: 32, padding: '2px 8px', fontSize: 11 }}
                      onClick={() => sendWs({ type: 'speaker:promote', targetUid: u.uid })}
                    >
                      {isArabic ? 'سماح بالكلام' : 'Allow Mic'}
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-outline"
                      style={{ minHeight: 32, padding: '2px 8px', fontSize: 11 }}
                      onClick={() => sendWs({ type: 'speaker:demote', targetUid: u.uid })}
                    >
                      {isArabic ? 'كتم' : 'Off Stage'}
                    </button>
                  )}

                  <button
                    type="button"
                    className={uIndividuallyAllowedWrite && !studentCanWrite ? 'btn btn-primary' : 'btn btn-outline'}
                    style={{ minHeight: 32, padding: '2px 8px', fontSize: 11 }}
                    disabled={studentCanWrite}
                    title={
                      studentCanWrite
                        ? isArabic
                          ? 'الكتابة مفعّلة للجميع حالياً'
                          : 'Global student drawing is currently enabled'
                        : uIndividuallyAllowedWrite
                        ? copy.lockWrite
                        : copy.allowWrite
                    }
                    onClick={() =>
                      sendWs({
                        type: uIndividuallyAllowedWrite ? 'writer:revoke' : 'writer:allow',
                        targetUid: u.uid,
                      })
                    }
                  >
                    <PenTool size={12} />
                    <span>
                      {studentCanWrite
                        ? copy.canWriteLabel
                        : uIndividuallyAllowedWrite
                        ? copy.lockWrite
                        : copy.allowWrite}
                    </span>
                  </button>
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
    </div>
  );
};

export const ClassroomChatPane: React.FC<{
  chat: ClassroomChatEntry[];
  chatDraft: string;
  isArabic: boolean;
  onDraftChange: (value: string) => void;
  onSend: (e: React.FormEvent) => void;
}> = ({ chat, chatDraft, isArabic, onDraftChange, onSend }) => {
  const copy = getTutorCopy(isArabic);

  return (
    <div className="stack-xs" style={{ height: '100%' }}>
      <span className="small strong">{copy.chatView}</span>
      <div
        className="stack-xs"
        style={{
          flex: 1,
          minHeight: 150,
          maxHeight: 240,
          overflowY: 'auto',
          padding: 8,
          borderRadius: 12,
          border: '1px solid var(--outline-soft)',
          background: 'var(--bg)',
        }}
      >
        {chat.length === 0 ? (
          <span className="xs muted">{isArabic ? 'ابدأ المحادثة مع الصف...' : 'Say hello to the classroom...'}</span>
        ) : (
          chat.map((m) => (
            <div key={m.id} className="stack-xs" style={{ gap: 1 }}>
              <span className="xs muted strong" dir="auto">
                {m.senderName} · {copy.roles[m.senderRole]}
              </span>
              <span className="small" dir="auto">{m.text}</span>
            </div>
          ))
        )}
      </div>
      <form onSubmit={onSend} className="row" style={{ gap: 6 }}>
        <input
          className="field"
          dir="auto"
          value={chatDraft}
          onChange={(e) => onDraftChange(e.target.value)}
          maxLength={400}
          placeholder={isArabic ? 'اكتب رسالة...' : 'Message class...'}
          style={{ flex: 1, minHeight: 40 }}
        />
        <button
          type="submit"
          className="btn-icon"
          aria-label={isArabic ? 'إرسال' : 'Send'}
          style={{ background: 'var(--primary)', color: '#fff', minWidth: 40, minHeight: 40 }}
        >
          <SendHorizontal size={16} />
        </button>
      </form>
    </div>
  );
};
