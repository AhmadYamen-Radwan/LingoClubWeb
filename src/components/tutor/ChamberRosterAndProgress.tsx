import React, { useMemo, useState } from 'react';
import { Check, ClipboardList, Clock, Copy, History, Search, Shield, Theater, UserMinus, X } from 'lucide-react';
import type {
  TutorChamber,
  TutorEnrollment,
  TutorEnrollmentStatus,
  TutorLesson,
  TutorLiveSession,
  TutorMemberRole,
  TutorQuiz,
  TutorQuizSubmission,
  TutorRoleplay,
  TutorStudentRecord,
} from '../../types/tutor';
import {
  buildStudentRecordSummary,
  canTransitionEnrollmentStatus,
  formatLiveSessionRecapText,
  formatSessionDuration,
  parseBoardSnapshot,
} from '../../utils/tutorChamber';
import { reviewChamberEnrollment } from '../../services/tutorChamberService';
import { LazyWhiteboardCanvas } from './LazyWhiteboardCanvas';
import { getStudentStatusLabel, StudentRecordModal } from './StudentRecordModal';
import { getTutorCopy } from './tutorCopy';

export const ChamberRosterTab: React.FC<{
  chamber: TutorChamber;
  actorRole: TutorMemberRole;
  roster: TutorEnrollment[];
  isArabic: boolean;
  onOpenStudentRecord?: (studentUid: string) => void;
  toast: (msg: string, kind?: 'info' | 'badge' | 'error') => void;
}> = ({ chamber, actorRole, roster, isArabic, onOpenStudentRecord, toast }) => {
  const copy = getTutorCopy(isArabic);
  const [filter, setFilter] = useState<'ALL' | 'PENDING' | 'APPROVED'>('ALL');
  const [search, setSearch] = useState('');
  const [busyUid, setBusyUid] = useState<string | null>(null);

  const pendingCount = roster.filter((r) => r.status === 'PENDING').length;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = roster.filter((r) => {
      if (filter === 'PENDING' && r.status !== 'PENDING') return false;
      if (filter === 'APPROVED' && r.status !== 'APPROVED') return false;
      if (q && !`${r.displayName} ${r.note}`.toLowerCase().includes(q)) return false;
      return true;
    });
    return list.sort((a, b) => {
      if (a.status === 'PENDING' && b.status !== 'PENDING') return -1;
      if (b.status === 'PENDING' && a.status !== 'PENDING') return 1;
      if (a.role === 'TUTOR' && b.role !== 'TUTOR') return -1;
      if (b.role === 'TUTOR' && a.role !== 'TUTOR') return 1;
      return a.displayName.localeCompare(b.displayName);
    });
  }, [filter, roster, search]);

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
      <div className="card stack-sm tutor-section-head">
        <div className="row-between" style={{ flexWrap: 'wrap', gap: 10 }}>
          <div>
            <h3 className="card-title" style={{ margin: 0 }}>{copy.tabs.roster}</h3>
            <span className="xs muted">
              {copy.membersCount(chamber.memberCount)}
              {pendingCount > 0 ? ` · ${copy.pendingBadge(pendingCount)}` : ''}
            </span>
          </div>

          <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
            {(['ALL', 'PENDING', 'APPROVED'] as const).map((tabId) => (
              <button
                key={tabId}
                type="button"
                className={filter === tabId ? 'tutor-tab-pill is-active' : 'tutor-tab-pill'}
                style={{ minHeight: 36, padding: '4px 12px', fontSize: '0.8rem' }}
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

        {roster.length > 0 ? (
          <div style={{ position: 'relative' }}>
            <Search
              size={15}
              style={{
                position: 'absolute',
                top: '50%',
                insetInlineStart: 12,
                transform: 'translateY(-50%)',
                color: 'var(--muted)',
                pointerEvents: 'none',
              }}
            />
            <input
              type="search"
              className="field"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={isArabic ? 'ابحث باسم الطالب...' : 'Search member name...'}
              style={{ paddingInlineStart: 36, minHeight: 40 }}
            />
          </div>
        ) : null}
      </div>

      {filtered.length === 0 ? (
        <div className="card tutor-empty-card" style={{ padding: 26 }}>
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
            const canViewRecord = onOpenStudentRecord && m.status === 'APPROVED' && m.role === 'STUDENT';
            const busy = busyUid === m.memberUid;

            return (
              <div
                key={m.memberUid}
                className="card row-between tutor-roster-row"
              >
                <div className="stack-xs tutor-roster-identity" style={{ gap: 2 }}>
                  <strong dir="auto">{m.displayName}</strong>
                  <span className="xs muted">
                    {copy.roles[m.role]} · {copy.statuses[m.status]}
                  </span>
                  {m.note ? <span className="xs muted" dir="auto">"{m.note}"</span> : null}
                </div>

                <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                  {canViewRecord ? (
                    <button
                      type="button"
                      className="btn btn-outline"
                      style={{ minHeight: 38 }}
                      onClick={() => onOpenStudentRecord(m.memberUid)}
                    >
                      <ClipboardList size={14} />
                      <span>{isArabic ? 'السجل' : 'Record'}</span>
                    </button>
                  ) : null}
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
  chamber: TutorChamber;
  tutorUid: string;
  roster: TutorEnrollment[];
  lessons: TutorLesson[];
  quizzes: TutorQuiz[];
  roleplays?: TutorRoleplay[];
  submissions: TutorQuizSubmission[];
  studentRecords?: TutorStudentRecord[];
  initialSelectedStudentUid?: string | null;
  onClearSelectedStudent?: () => void;
  isArabic: boolean;
  toast: (msg: string, kind?: 'info' | 'badge' | 'error') => void;
}> = ({
  chamber,
  tutorUid,
  roster,
  lessons,
  quizzes,
  roleplays = [],
  submissions,
  studentRecords = [],
  initialSelectedStudentUid = null,
  onClearSelectedStudent,
  isArabic,
  toast,
}) => {
  const copy = getTutorCopy(isArabic);
  const [selectedUid, setSelectedUid] = useState<string | null>(initialSelectedStudentUid);

  const activeUid = selectedUid || initialSelectedStudentUid;

  const recordsByUid = useMemo(
    () => new Map(studentRecords.map((r) => [r.studentUid, r])),
    [studentRecords],
  );

  const summaries = useMemo(() => {
    const approvedStudents = roster
      .filter((m) => m.status === 'APPROVED' && m.role === 'STUDENT')
      .sort((a, b) => a.displayName.localeCompare(b.displayName));
    return approvedStudents.map((student) =>
      buildStudentRecordSummary({
        student,
        lessons,
        quizzes,
        submissions,
        roleplays,
        savedRecord: recordsByUid.get(student.memberUid) || null,
      }),
    );
  }, [roster, lessons, quizzes, submissions, roleplays, recordsByUid]);

  const classAvgAccuracy = useMemo(() => {
    const withAcc = summaries.filter((s) => s.avgQuizAccuracyPct !== null);
    if (withAcc.length === 0) return null;
    return Math.round(withAcc.reduce((sum, s) => sum + (s.avgQuizAccuracyPct || 0), 0) / withAcc.length);
  }, [summaries]);

  const totalAttendance = useMemo(
    () => summaries.reduce((sum, s) => sum + s.attendanceCount, 0),
    [summaries],
  );

  const activeSummary = activeUid ? summaries.find((s) => s.studentUid === activeUid) || null : null;

  return (
    <div className="stack-md" data-testid="chamber-progress-tab">
      <div className="card stack-sm tutor-section-head">
        <div>
          <h3 className="card-title" style={{ margin: 0 }}>
            {isArabic ? 'سجلات المعلم والطلاب' : 'Tutor–Student Records'}
          </h3>
          <span className="xs muted">
            {isArabic
              ? 'اضغط على أي طالب لفتح سجله المحفوظ وتعديل التقييم والملاحظات والحضور ومراجعة أدواره.'
              : 'Click any registered student to open their saved record, notes, attendance, quizzes, and assigned roles.'}
          </span>
        </div>

        <div className="tutor-kpi-grid tutor-kpi-grid--4">
          <div className="tutor-kpi-card">
            <span className="xs muted">{isArabic ? 'الطلاب المقبولون' : 'Registered Students'}</span>
            <strong className="tutor-kpi-value mono tabular-nums">{summaries.length}</strong>
          </div>
          <div className="tutor-kpi-card">
            <span className="xs muted">{isArabic ? 'متوسط دقة الصف' : 'Class Avg Accuracy'}</span>
            <strong className="tutor-kpi-value mono tabular-nums">
              {classAvgAccuracy === null ? '—' : `${classAvgAccuracy}%`}
            </strong>
          </div>
          <div className="tutor-kpi-card">
            <span className="xs muted">{isArabic ? 'إجمالي الحضور' : 'Total Attendance'}</span>
            <strong className="tutor-kpi-value mono tabular-nums">{totalAttendance}</strong>
          </div>
          <div className="tutor-kpi-card">
            <span className="xs muted">{isArabic ? 'السجلات المحفوظة' : 'Saved Notes'}</span>
            <strong className="tutor-kpi-value mono tabular-nums">
              {summaries.filter((s) => s.hasSavedRecord).length}
            </strong>
          </div>
        </div>
      </div>

      {summaries.length === 0 ? (
        <div className="card tutor-empty-card" style={{ padding: 28 }}>
          <p className="small muted" style={{ margin: 0 }}>{copy.noStudentsProgress}</p>
        </div>
      ) : (
        <div className="grid-2" style={{ gap: 12 }}>
          {summaries.map((s) => (
            <button
              key={s.studentUid}
              type="button"
              className="tutor-record-card"
              onClick={() => setSelectedUid(s.studentUid)}
            >
              <div className="row-between" style={{ gap: 8, width: '100%', flexWrap: 'wrap' }}>
                <strong style={{ fontSize: '1rem', overflowWrap: 'anywhere', minWidth: 0, flex: '1 1 120px', textAlign: 'start' }} dir="auto">{s.displayName}</strong>
                <span className={`tutor-status-badge is-${s.statusTag.toLowerCase()}`}>
                  {getStudentStatusLabel(s.statusTag, isArabic)}
                </span>
              </div>

              <div className="stack-xs" style={{ width: '100%', gap: 4 }}>
                <div className="row-between xs muted">
                  <span>{copy.tabs.lessons}</span>
                  <span className="mono tabular-nums">
                    {s.lessonsCompleted}/{s.lessonsTotal} ({s.lessonsPct}%)
                  </span>
                </div>
                <div className="tutor-progress-track">
                  <div className="tutor-progress-fill" style={{ width: `${s.lessonsPct}%` }} />
                </div>
              </div>

              <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                <span className="xs surface-soft" style={{ padding: '2px 8px', borderRadius: 999 }}>
                  {copy.tabs.quizzes}: <strong className="mono tabular-nums">{s.quizzesAttempted}/{s.quizzesTotal}</strong>
                </span>
                <span className="xs surface-soft" style={{ padding: '2px 8px', borderRadius: 999 }}>
                  {isArabic ? 'الدقة:' : 'Avg:'}{' '}
                  <strong className="mono tabular-nums">
                    {s.avgQuizAccuracyPct === null ? '—' : `${s.avgQuizAccuracyPct}%`}
                  </strong>
                </span>
                <span className="xs surface-soft" style={{ padding: '2px 8px', borderRadius: 999 }}>
                  {isArabic ? 'الحضور:' : 'Sessions:'}{' '}
                  <strong className="mono tabular-nums">{s.attendanceCount}</strong>
                </span>
              </div>

              {s.assignedRoleplayRoles.length > 0 ? (
                <div className="row" style={{ gap: 5, flexWrap: 'wrap', alignItems: 'center' }}>
                  <Theater size={13} style={{ color: 'var(--primary)' }} />
                  {s.assignedRoleplayRoles.slice(0, 2).map((entry) => (
                    <span key={`${entry.roleplayId}_${entry.roleId}`} className="xs muted" dir="auto">
                      {entry.roleplayTitle}: <strong>{entry.roleName}</strong>
                    </span>
                  ))}
                  {s.assignedRoleplayRoles.length > 2 ? (
                    <span className="xs muted">+{s.assignedRoleplayRoles.length - 2}</span>
                  ) : null}
                </div>
              ) : null}

              {s.tutorNotes ? (
                <p
                  className="xs muted"
                  dir="auto"
                  style={{
                    margin: 0,
                    overflow: 'hidden',
                    display: '-webkit-box',
                    WebkitLineClamp: 2,
                    WebkitBoxOrient: 'vertical',
                  }}
                >
                  {s.tutorNotes}
                </p>
              ) : null}
            </button>
          ))}
        </div>
      )}

      {activeSummary ? (
        <StudentRecordModal
          chamberId={chamber.id}
          chamberTitle={chamber.title}
          tutorUid={tutorUid}
          summary={activeSummary}
          savedRecord={recordsByUid.get(activeSummary.studentUid) || null}
          lessons={lessons}
          studentSubmissions={submissions.filter((sub) => sub.studentUid === activeSummary.studentUid)}
          isArabic={isArabic}
          onClose={() => {
            setSelectedUid(null);
            onClearSelectedStudent?.();
          }}
          toast={toast}
        />
      ) : null}
    </div>
  );
};

export const ChamberHistoryTab: React.FC<{
  sessions: TutorLiveSession[];
  chamberTitle?: string;
  isManager?: boolean;
  isArabic: boolean;
  onEditHomework?: (session: TutorLiveSession) => void;
  toast?: (msg: string, kind?: 'info' | 'badge' | 'error') => void;
}> = ({ sessions, chamberTitle = 'Classroom', isManager = false, isArabic, onEditHomework, toast }) => {
  const copy = getTutorCopy(isArabic);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const handleCopyRecap = async (ses: TutorLiveSession) => {
    try {
      const text = formatLiveSessionRecapText(
        chamberTitle,
        {
          title: ses.title,
          startedAtMs: ses.startedAtMs || 0,
          endedAtMs: ses.endedAtMs || Date.now(),
          attendeeNames: ses.attendeeNames,
          sharedNotes: ses.sharedNotes,
          updatedStudentCount: 0,
        },
        isArabic,
      );
      await navigator.clipboard.writeText(text);
      toast?.(isArabic ? 'تم نسخ ملخص الجلسة!' : 'Session recap copied!', 'badge');
    } catch {
      toast?.(isArabic ? 'تعذّر النسخ التلقائي.' : 'Could not copy recap.', 'error');
    }
  };

  return (
    <div className="stack-md">
      <div className="card stack-xs tutor-section-head">
        <h3 className="card-title" style={{ margin: 0 }}>{copy.tabs.history}</h3>
        <span className="xs muted">
          {sessions.length}{' '}
          {isArabic ? 'جلسات مسجلة' : sessions.length === 1 ? 'recorded session' : 'recorded sessions'}
        </span>
      </div>
      {sessions.length === 0 ? (
        <div className="card tutor-empty-card" style={{ padding: 26 }}>
          <History size={26} style={{ color: 'var(--muted)' }} />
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
            const durationLabel =
              ses.startedAtMs && ses.endedAtMs
                ? formatSessionDuration(ses.startedAtMs, ses.endedAtMs, isArabic)
                : '';
            return (
              <div key={ses.id} className="card stack-sm">
                <div className="row-between" style={{ gap: 10, flexWrap: 'wrap' }}>
                  <div className="stack-xs" style={{ gap: 4, minWidth: 0, flex: '1 1 180px' }}>
                    <div className="row" style={{ gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                      <strong dir="auto" style={{ overflowWrap: 'anywhere' }}>{ses.title}</strong>
                      {durationLabel ? (
                        <span className="xs surface-soft row" style={{ gap: 4, padding: '2px 8px', borderRadius: 999 }}>
                          <Clock size={11} />
                          <span>{durationLabel}</span>
                        </span>
                      ) : null}
                    </div>
                    <span className="xs muted">
                      {dateStr} · {ses.status === 'ACTIVE' ? copy.liveNow : isArabic ? 'منتهية' : 'Ended'} · {ses.attendeeNames.length} {isArabic ? 'حضور' : 'attendees'}
                    </span>
                  </div>
                  <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                    {isManager && ses.status === 'ENDED' && onEditHomework ? (
                      <button
                        type="button"
                        className="btn btn-outline"
                        data-testid={`history-edit-hw-btn-${ses.id}`}
                        onClick={() => onEditHomework(ses)}
                      >
                        <ClipboardList size={14} />
                        <span>
                          {(ses.homeworkItems?.length || 0) > 0
                            ? isArabic ? `الواجبات (${ses.homeworkItems!.length})` : `Homework (${ses.homeworkItems!.length})`
                            : isArabic ? 'تحديد واجب' : 'Assign Homework'}
                        </span>
                      </button>
                    ) : null}
                    <button
                      type="button"
                      className="btn btn-outline"
                      onClick={() => void handleCopyRecap(ses)}
                    >
                      <Copy size={14} />
                      <span>{isArabic ? 'نسخ' : 'Copy Recap'}</span>
                    </button>
                    <button
                      type="button"
                      className="btn btn-outline"
                      onClick={() => setExpandedId(expanded ? null : ses.id)}
                    >
                      {expanded ? (isArabic ? 'إخفاء' : 'Hide') : (isArabic ? 'عرض الملخص' : 'View Recap')}
                    </button>
                  </div>
                </div>

                {expanded ? (
                  <div className="stack-sm" style={{ paddingTop: 8, borderTop: '1px solid var(--outline-soft)' }}>
                    {ses.attendeeNames.length > 0 ? (
                      <div className="stack-xs" style={{ gap: 4 }}>
                        <span className="xs muted strong">{isArabic ? 'المشاركون' : 'Attendees'}</span>
                        <div className="row-wrap" style={{ gap: 6 }}>
                          {ses.attendeeNames.map((name, idx) => (
                            <span
                              key={`${ses.id}_${name}_${idx}`}
                              dir="auto"
                              className="xs surface-soft"
                              style={{ padding: '2px 9px', borderRadius: 999, fontWeight: 600 }}
                            >
                              {name}
                            </span>
                          ))}
                        </div>
                      </div>
                    ) : null}
                    {ses.afterClassSummary ? (
                      <div className="stack-xs">
                        <span className="xs strong" style={{ color: 'var(--primary)' }}>
                          {isArabic ? 'ملخص ما بعد الحصة' : 'After-Class Recap'}
                        </span>
                        <p className="small surface-soft" style={{ whiteSpace: 'pre-wrap', margin: 0, padding: '8px 10px', borderRadius: 10 }} dir="auto">
                          {ses.afterClassSummary}
                        </p>
                      </div>
                    ) : null}
                    {ses.homeworkItems && ses.homeworkItems.length > 0 ? (
                      <div className="stack-xs">
                        <span className="xs strong" style={{ color: 'var(--primary)' }}>
                          {isArabic ? 'الواجبات المعينة' : 'Assigned Homework'}
                        </span>
                        <div className="stack-xs" style={{ gap: 4 }}>
                          {ses.homeworkItems.map((hw) => (
                            <div key={hw.id} className="xs surface-soft" style={{ padding: '6px 10px', borderRadius: 8 }}>
                              <strong dir="auto">{hw.title}</strong>
                              {hw.dueDateKey ? <span className="muted mono" dir="ltr"> · {hw.dueDateKey}</span> : null}
                              {hw.instructions ? <span className="muted" dir="auto"> — {hw.instructions}</span> : null}
                            </div>
                          ))}
                        </div>
                      </div>
                    ) : null}
                    {ses.sharedNotes ? (
                      <div className="stack-xs">
                        <span className="xs muted strong">{isArabic ? 'الملاحظات المشتركة' : 'Shared Notes'}</span>
                        <p className="small" style={{ whiteSpace: 'pre-wrap', margin: 0 }} dir="auto">{ses.sharedNotes}</p>
                      </div>
                    ) : null}
                    {strokes.length > 0 ? (
                      <LazyWhiteboardCanvas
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
