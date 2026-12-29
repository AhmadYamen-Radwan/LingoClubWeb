import React, { useMemo, useState } from 'react';
import { Check, History, Shield, UserMinus, X } from 'lucide-react';
import type {
  TutorChamber,
  TutorEnrollment,
  TutorEnrollmentStatus,
  TutorLesson,
  TutorLiveSession,
  TutorMemberRole,
  TutorQuiz,
  TutorQuizSubmission,
} from '../../types/tutor';
import {
  buildClassProgressRows,
  canTransitionEnrollmentStatus,
  parseBoardSnapshot,
} from '../../utils/tutorChamber';
import { reviewChamberEnrollment } from '../../services/tutorChamberService';
import { WhiteboardCanvas } from './WhiteboardCanvas';
import { getTutorCopy } from './tutorCopy';

export const ChamberRosterTab: React.FC<{
  chamber: TutorChamber;
  actorRole: TutorMemberRole;
  roster: TutorEnrollment[];
  isArabic: boolean;
  toast: (msg: string, kind?: 'info' | 'badge' | 'error') => void;
}> = ({ chamber, actorRole, roster, isArabic, toast }) => {
  const copy = getTutorCopy(isArabic);
  const [filter, setFilter] = useState<'ALL' | 'PENDING' | 'APPROVED'>('ALL');
  const [busyUid, setBusyUid] = useState<string | null>(null);

  const pendingCount = roster.filter((r) => r.status === 'PENDING').length;

  const filtered = useMemo(() => {
    const list = roster.filter((r) => {
      if (filter === 'PENDING') return r.status === 'PENDING';
      if (filter === 'APPROVED') return r.status === 'APPROVED';
      return true;
    });
    return list.sort((a, b) => {
      if (a.status === 'PENDING' && b.status !== 'PENDING') return -1;
      if (b.status === 'PENDING' && a.status !== 'PENDING') return 1;
      if (a.role === 'TUTOR' && b.role !== 'TUTOR') return -1;
      if (b.role === 'TUTOR' && a.role !== 'TUTOR') return 1;
      return a.displayName.localeCompare(b.displayName);
    });
  }, [filter, roster]);

  const act = async (member: TutorEnrollment, nextStatus: TutorEnrollmentStatus, nextRole: TutorMemberRole) => {
    setBusyUid(member.memberUid);
    try {
      await reviewChamberEnrollment({ chamber, member, nextStatus, nextRole });
      toast(
        nextStatus === 'APPROVED'
          ? isArabic ? `تم قبول ${member.displayName}` : `Approved ${member.displayName}`
          : nextStatus === 'DECLINED'
          ? isArabic ? `تم رفض طلب ${member.displayName}` : `Declined ${member.displayName}`
          : isArabic ? `تم تحديث حالة ${member.displayName}` : `Updated ${member.displayName}`,
        nextStatus === 'APPROVED' ? 'badge' : 'info',
      );
    } finally {
      setBusyUid(null);
    }
  };

  return (
    <div className="stack-md">
      <div className="row-between" style={{ flexWrap: 'wrap', gap: 10 }}>
        <div>
          <h3 className="card-title" style={{ margin: 0 }}>{copy.tabs.roster}</h3>
          <span className="xs muted">
            {copy.membersCount(chamber.memberCount)}
            {pendingCount > 0 ? ` · ${copy.pendingBadge(pendingCount)}` : ''}
          </span>
        </div>

        <div className="row" style={{ gap: 6 }}>
          {(['ALL', 'PENDING', 'APPROVED'] as const).map((tabId) => (
            <button
              key={tabId}
              type="button"
              className={filter === tabId ? 'btn btn-primary' : 'btn btn-outline'}
              onClick={() => setFilter(tabId)}
            >
              {tabId === 'ALL'
                ? isArabic ? 'الكل' : 'All'
                : tabId === 'PENDING'
                ? `${copy.statuses.PENDING} (${pendingCount})`
                : copy.statuses.APPROVED}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="card" style={{ textAlign: 'center', padding: 24 }}>
          <p className="small muted" style={{ margin: 0 }}>
            {filter === 'PENDING' ? copy.noPending : isArabic ? 'لا يوجد أعضاء في هذا التصنيف.' : 'No members in this filter yet.'}
          </p>
        </div>
      ) : (
        <div className="stack-xs">
          {filtered.map((m) => {
            const canApprove = canTransitionEnrollmentStatus(actorRole, m.role, m.status, 'APPROVED');
            const canDecline = m.status === 'PENDING' && canTransitionEnrollmentStatus(actorRole, m.role, m.status, 'DECLINED');
            const canRemove = m.status === 'APPROVED' && canTransitionEnrollmentStatus(actorRole, m.role, m.status, 'REMOVED');
            const canToggleCoHost = actorRole === 'TUTOR' && m.status === 'APPROVED' && m.role !== 'TUTOR';
            const busy = busyUid === m.memberUid;

            return (
              <div
                key={m.memberUid}
                className="card row-between"
                style={{ gap: 10, flexWrap: 'wrap', padding: '12px 14px' }}
              >
                <div className="stack-xs" style={{ gap: 2 }}>
                  <strong dir="auto">{m.displayName}</strong>
                  <span className="xs muted">
                    {copy.roles[m.role]} · {copy.statuses[m.status]}
                  </span>
                  {m.note ? <span className="xs muted" dir="auto">"{m.note}"</span> : null}
                </div>

                <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                  {m.status === 'PENDING' && canApprove ? (
                    <button
                      type="button"
                      className="btn btn-primary"
                      disabled={busy}
                      onClick={() => void act(m, 'APPROVED', 'STUDENT')}
                    >
                      <Check size={15} />
                      <span>{copy.approve}</span>
                    </button>
                  ) : null}
                  {canDecline ? (
                    <button
                      type="button"
                      className="btn btn-outline"
                      disabled={busy}
                      onClick={() => void act(m, 'DECLINED', 'STUDENT')}
                    >
                      <X size={15} />
                      <span>{copy.decline}</span>
                    </button>
                  ) : null}
                  {canToggleCoHost ? (
                    <button
                      type="button"
                      className="btn btn-outline"
                      disabled={busy}
                      onClick={() => void act(m, 'APPROVED', m.role === 'CO_HOST' ? 'STUDENT' : 'CO_HOST')}
                    >
                      <Shield size={15} />
                      <span>{m.role === 'CO_HOST' ? copy.demoteStudent : copy.promoteCoHost}</span>
                    </button>
                  ) : null}
                  {canRemove ? (
                    <button
                      type="button"
                      className="btn-icon"
                      aria-label={`${copy.remove} ${m.displayName}`}
                      style={{ color: 'var(--secondary)' }}
                      disabled={busy}
                      onClick={() => void act(m, 'REMOVED', 'STUDENT')}
                    >
                      <UserMinus size={16} />
                    </button>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export const ChamberProgressTab: React.FC<{
  roster: TutorEnrollment[];
  lessons: TutorLesson[];
  quizzes: TutorQuiz[];
  submissions: TutorQuizSubmission[];
  isArabic: boolean;
}> = ({ roster, lessons, quizzes, submissions, isArabic }) => {
  const copy = getTutorCopy(isArabic);
  const rows = useMemo(
    () => buildClassProgressRows(roster, lessons, quizzes, submissions),
    [roster, lessons, quizzes, submissions],
  );

  return (
    <div className="stack-md">
      <h3 className="card-title" style={{ margin: 0 }}>{copy.tabs.progress}</h3>
      {rows.length === 0 ? (
        <div className="card" style={{ textAlign: 'center', padding: 24 }}>
          <p className="small muted" style={{ margin: 0 }}>{copy.noStudentsProgress}</p>
        </div>
      ) : (
        <div className="card" style={{ overflowX: 'auto', padding: 0 }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 480 }}>
            <thead>
              <tr style={{ borderBottom: '1px solid var(--outline)', textAlign: 'start' }}>
                <th style={{ padding: '12px 14px', fontSize: 12, color: 'var(--muted)' }}>{isArabic ? 'الطالب' : 'Student'}</th>
                <th style={{ padding: '12px 14px', fontSize: 12, color: 'var(--muted)' }}>{copy.tabs.lessons}</th>
                <th style={{ padding: '12px 14px', fontSize: 12, color: 'var(--muted)' }}>{copy.tabs.quizzes}</th>
                <th style={{ padding: '12px 14px', fontSize: 12, color: 'var(--muted)' }}>{isArabic ? 'الدقة' : 'Avg Accuracy'}</th>
                <th style={{ padding: '12px 14px', fontSize: 12, color: 'var(--muted)' }}>{isArabic ? 'النقاط' : 'Points'}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.memberUid} style={{ borderBottom: '1px solid var(--outline-soft)' }}>
                  <td style={{ padding: '12px 14px', fontWeight: 700 }} dir="auto">{r.displayName}</td>
                  <td style={{ padding: '12px 14px' }} className="mono tabular-nums small">
                    {r.lessonsCompleted}/{r.lessonsTotal} ({r.lessonsPct}%)
                  </td>
                  <td style={{ padding: '12px 14px' }} className="mono tabular-nums small">
                    {r.quizzesAttempted}/{r.quizzesTotal}
                  </td>
                  <td style={{ padding: '12px 14px', fontWeight: 700 }} className="mono tabular-nums small">
                    {r.avgAccuracyPct === null ? '—' : `${r.avgAccuracyPct}%`}
                  </td>
                  <td style={{ padding: '12px 14px' }} className="mono tabular-nums small">
                    {r.totalPoints.toLocaleString()}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

export const ChamberHistoryTab: React.FC<{
  sessions: TutorLiveSession[];
  isArabic: boolean;
}> = ({ sessions, isArabic }) => {
  const copy = getTutorCopy(isArabic);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  return (
    <div className="stack-md">
      <h3 className="card-title" style={{ margin: 0 }}>{copy.tabs.history}</h3>
      {sessions.length === 0 ? (
        <div className="card stack-xs" style={{ textAlign: 'center', padding: 24 }}>
          <History size={26} style={{ margin: '0 auto', color: 'var(--muted)' }} />
          <p className="small muted" style={{ margin: 0 }}>{copy.noSessions}</p>
        </div>
      ) : (
        <div className="stack-sm">
          {sessions.map((ses) => {
            const expanded = expandedId === ses.id;
            const strokes = parseBoardSnapshot(ses.boardSnapshotJson);
            const dateStr = ses.startedAtMs
              ? new Date(ses.startedAtMs).toLocaleDateString(isArabic ? 'ar' : 'en', {
                  month: 'short',
                  day: 'numeric',
                  hour: '2-digit',
                  minute: '2-digit',
                })
              : '';
            return (
              <div key={ses.id} className="card stack-sm">
                <div className="row-between" style={{ gap: 10, flexWrap: 'wrap' }}>
                  <div className="stack-xs" style={{ gap: 2 }}>
                    <strong dir="auto">{ses.title}</strong>
                    <span className="xs muted">
                      {dateStr} · {ses.status === 'ACTIVE' ? copy.liveNow : isArabic ? 'منتهية' : 'Ended'} · {ses.attendeeNames.length} {isArabic ? 'حضور' : 'attendees'}
                    </span>
                  </div>
                  <button
                    type="button"
                    className="btn btn-outline"
                    onClick={() => setExpandedId(expanded ? null : ses.id)}
                  >
                    {expanded ? (isArabic ? 'إخفاء' : 'Hide') : (isArabic ? 'عرض الملخص' : 'View Recap')}
                  </button>
                </div>

                {expanded ? (
                  <div className="stack-sm" style={{ paddingTop: 8, borderTop: '1px solid var(--outline-soft)' }}>
                    {ses.sharedNotes ? (
                      <div className="stack-xs">
                        <span className="xs muted strong">{isArabic ? 'الملاحظات المشتركة' : 'Shared Notes'}</span>
                        <p className="small" style={{ whiteSpace: 'pre-wrap', margin: 0 }} dir="auto">{ses.sharedNotes}</p>
                      </div>
                    ) : null}
                    {strokes.length > 0 ? (
                      <WhiteboardCanvas
                        strokes={strokes}
                        canWrite={false}
                        canClear={false}
                        isArabic={isArabic}
                        authorUid=""
                        authorName=""
                        onCommitStroke={() => {}}
                        onUndo={() => {}}
                        onRedo={() => {}}
                        canUndo={false}
                        canRedo={false}
                        onClear={() => {}}
                        readOnly
                        compact
                      />
                    ) : null}
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
