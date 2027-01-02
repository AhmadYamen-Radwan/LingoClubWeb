import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Hand, Mic, MicOff, PenTool, Search, SendHorizontal, VolumeX, X } from 'lucide-react';
import type { ClassroomChatEntry, ClassroomPresenceUser } from '../../types/tutor';
import { isChamberManagerRole } from '../../utils/tutorChamber';
import {
  filterClassroomPresence,
  getInitials,
  sortClassroomPresence,
} from '../../utils/liveAudio';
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
  const [searchQuery, setSearchQuery] = useState('');

  const sortedPresence = useMemo(
    () => sortClassroomPresence(presence, currentUid),
    [presence, currentUid],
  );
  const visiblePresence = useMemo(
    () => filterClassroomPresence(sortedPresence, searchQuery),
    [sortedPresence, searchQuery],
  );
  const showSearch = presence.length > 6;

  return (
    <div className="stack-xs">
      <div className="row-between" style={{ gap: 8 }}>
        <span className="small strong">
          {copy.peopleView} · <bdi dir="ltr" className="mono tabular-nums">{Math.max(1, presence.length)}</bdi>
        </span>
        {isManager ? (
          <button
            type="button"
            className="btn btn-outline"
            style={{ minHeight: 34, padding: '4px 10px', fontSize: 12 }}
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
            <span className="xs strong row" style={{ color: 'var(--accent)', gap: 5, alignItems: 'center' }}>
              <Hand size={14} className="lc-hand-icon-bounce" aria-hidden="true" />
              <span>
                {copy.speakingQueue} · <bdi dir="ltr" className="mono tabular-nums">{raisedQueue.length}</bdi>
              </span>
            </span>
            {isManager ? (
              <button
                type="button"
                className="btn btn-primary"
                style={{ minHeight: 36, padding: '2px 10px', fontSize: 12 }}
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
                    style={{ minHeight: 28, padding: '2px 8px', fontSize: 11 }}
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

      {showSearch ? (
        <div className="lc-people-search">
          <Search size={14} className="muted" aria-hidden="true" />
          <input
            type="search"
            dir="auto"
            className="lc-people-search-input"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={isArabic ? 'ابحث عن مشارك...' : 'Find participant...'}
            aria-label={isArabic ? 'بحث في المشاركين' : 'Filter participants'}
          />
          {searchQuery ? (
            <button
              type="button"
              className="btn-icon"
              style={{ width: 24, height: 24, minHeight: 24, padding: 0 }}
              aria-label={isArabic ? 'مسح البحث' : 'Clear search'}
              onClick={() => setSearchQuery('')}
            >
              <X size={12} />
            </button>
          ) : null}
        </div>
      ) : null}

      <div className="stack-xs lc-people-list">
        {visiblePresence.length === 0 ? (
          <span className="xs muted" style={{ padding: '8px 4px' }}>
            {isArabic ? 'لا يوجد مشاركون مطابقون.' : 'No matching participants.'}
          </span>
        ) : (
          visiblePresence.map((u) => {
            const uIsMgr = isChamberManagerRole(u.role);
            const uIndividuallyAllowedWrite = allowedWriters.includes(u.uid);
            const uCanWrite = Boolean(u.canWrite ?? (uIsMgr || studentCanWrite || uIndividuallyAllowedWrite));
            const isSpeaking = Boolean(u.speaking && !u.muted);
            return (
              <div
                key={u.uid}
                className={`lc-presence-row ${isSpeaking ? 'is-speaking' : u.handRaised ? 'is-hand' : ''}`}
              >
                <div className="row" style={{ gap: 8, minWidth: 0, flex: '1 1 130px', alignItems: 'center' }}>
                  <span
                    className={`lc-avatar-badge ${uIsMgr ? 'is-tutor' : isSpeaking ? 'is-speaking' : ''}`}
                    aria-hidden="true"
                  >
                    {getInitials(u.displayName)}
                  </span>
                  <div className="stack-xs" style={{ gap: 1, minWidth: 0, flex: 1 }}>
                    <span
                      className="small strong row"
                      style={{ gap: 6, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}
                      dir="auto"
                    >
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {u.displayName} {u.uid === currentUid ? (isArabic ? '(أنت)' : '(You)') : ''}
                      </span>
                      {isSpeaking ? (
                        <span className="lc-eq-bars" aria-hidden="true">
                          <span />
                          <span />
                          <span />
                        </span>
                      ) : null}
                    </span>
                    <span className="xs muted row" style={{ gap: 4, flexWrap: 'wrap' }}>
                      <span>{copy.roles[u.role]}</span>
                      {u.handRaised ? (
                        <span className="row" style={{ color: 'var(--accent)', fontWeight: 700, gap: 3, alignItems: 'center' }}>
                          · <Hand size={11} className="lc-hand-icon-bounce" aria-hidden="true" /> {isArabic ? 'يد مرفوعة' : 'Hand up'}
                        </span>
                      ) : null}
                      {isSpeaking ? (
                        <span style={{ color: 'var(--tertiary)', fontWeight: 700 }}>
                          · {isArabic ? 'يتحدث' : 'Speaking'}
                        </span>
                      ) : u.muted ? (
                        <span className="row" style={{ gap: 2 }}>
                          · <MicOff size={11} aria-hidden="true" /> {isArabic ? 'مكتوم' : 'Muted'}
                        </span>
                      ) : (
                        <span className="row" style={{ gap: 2, color: 'var(--tertiary)' }}>
                          · <Mic size={11} aria-hidden="true" /> {isArabic ? 'مايك مفتوح' : 'Mic live'}
                        </span>
                      )}
                      {!uIsMgr && !studentCanWrite && uCanWrite ? ` · ${copy.canWriteLabel}` : ''}
                    </span>
                  </div>
                </div>

                {isManager && !uIsMgr ? (
                  <div className="row" style={{ gap: 4, flexWrap: 'wrap' }}>
                    {u.handRaised || !u.canSpeak ? (
                      <button
                        type="button"
                        className="btn btn-outline"
                        style={{ minHeight: 30, padding: '2px 8px', fontSize: 11 }}
                        onClick={() => sendWs({ type: 'speaker:promote', targetUid: u.uid })}
                      >
                        {isArabic ? 'سماح بالكلام' : 'Allow Mic'}
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="btn btn-outline"
                        style={{ minHeight: 30, padding: '2px 8px', fontSize: 11 }}
                        onClick={() => sendWs({ type: 'speaker:demote', targetUid: u.uid })}
                      >
                        {isArabic ? 'كتم' : 'Off Stage'}
                      </button>
                    )}

                    <button
                      type="button"
                      className={uIndividuallyAllowedWrite && !studentCanWrite ? 'btn btn-primary' : 'btn btn-outline'}
                      style={{ minHeight: 30, padding: '2px 8px', fontSize: 11 }}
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
          })
        )}
      </div>
    </div>
  );
};

export const ClassroomChatPane: React.FC<{
  chat: ClassroomChatEntry[];
  chatDraft: string;
  isArabic: boolean;
  raisedQueue?: ClassroomPresenceUser[];
  isManager?: boolean;
  onAllowMic?: (uid: string) => void;
  onDraftChange: (value: string) => void;
  onSend: (e: React.FormEvent) => void;
}> = ({
  chat,
  chatDraft,
  isArabic,
  raisedQueue = [],
  isManager = false,
  onAllowMic,
  onDraftChange,
  onSend,
}) => {
  const copy = getTutorCopy(isArabic);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
  }, [chat.length]);

  return (
    <div className="stack-xs" style={{ height: '100%' }}>
      <div className="row-between">
        <span className="small strong">{copy.chatView}</span>
        {chat.length > 0 ? (
          <span className="xs muted mono tabular-nums" dir="ltr">{chat.length}</span>
        ) : null}
      </div>

      {raisedQueue.length > 0 ? (
        <div
          className="lc-chat-hand-strip"
          role="status"
          aria-live="polite"
          data-testid="chat-raised-hand-strip"
        >
          <Hand size={16} className="lc-hand-icon-bounce" aria-hidden="true" style={{ flexShrink: 0 }} />
          <span className="xs strong" dir="auto" style={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>
            {raisedQueue.length === 1
              ? isArabic
                ? `${raisedQueue[0].displayName} رفع يده`
                : `${raisedQueue[0].displayName} raised their hand`
              : isArabic
                ? `${raisedQueue.length} طلاب يرفعون أيديهم: ${raisedQueue.slice(0, 2).map((u) => u.displayName).join('، ')}`
                : `${raisedQueue.length} hands raised: ${raisedQueue.slice(0, 2).map((u) => u.displayName).join(', ')}`}
          </span>
          {isManager && onAllowMic ? (
            <button
              type="button"
              className="btn btn-primary"
              style={{ minHeight: 36, padding: '2px 10px', fontSize: 12, flexShrink: 0 }}
              onClick={() => onAllowMic(raisedQueue[0].uid)}
            >
              {isArabic ? 'سماح بالمايك' : 'Allow Mic'}
            </button>
          ) : null}
        </div>
      ) : null}

      <div
        ref={scrollRef}
        className="stack-xs"
        role="log"
        aria-live="polite"
        aria-relevant="additions text"
        aria-label={isArabic ? 'رسائل غرفة الدردشة' : 'Live classroom chat messages'}
        style={{
          flex: 1,
          minHeight: 150,
          maxHeight: 260,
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
          chat.map((m) => {
            const mIsMgr = isChamberManagerRole(m.senderRole);
            return (
              <div key={m.id} className="stack-xs lc-chat-msg" style={{ gap: 1 }}>
                <span className="xs muted strong" dir="auto" style={mIsMgr ? { color: 'var(--primary)' } : undefined}>
                  {m.senderName} · {copy.roles[m.senderRole]}
                </span>
                <span className="small" dir="auto" style={{ wordBreak: 'break-word' }}>{m.text}</span>
              </div>
            );
          })
        )}
      </div>
      <form onSubmit={onSend} className="row" style={{ gap: 6 }}>
        <input
          className="field"
          dir="auto"
          value={chatDraft}
          onChange={(e) => onDraftChange(e.target.value)}
          maxLength={400}
          aria-label={isArabic ? 'كتابة رسالة إلى الصف' : 'Type a message to the class'}
          placeholder={isArabic ? 'اكتب رسالة...' : 'Message class...'}
          style={{ flex: 1, minHeight: 44 }}
        />
        <button
          type="submit"
          className="btn-icon"
          aria-label={isArabic ? 'إرسال' : 'Send'}
          disabled={!chatDraft.trim()}
          style={{ background: 'var(--primary)', color: '#fff', minWidth: 44, minHeight: 44 }}
        >
          <SendHorizontal size={16} />
        </button>
      </form>
    </div>
  );
};
