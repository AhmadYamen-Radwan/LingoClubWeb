import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { CheckCircle2, Copy, Minus, Plus, Save, Theater, X } from 'lucide-react';
import type {
  TutorLesson,
  TutorQuizSubmission,
  TutorStudentRecord,
  TutorStudentRecordStatus,
} from '../../types/tutor';
import {
  formatStudentRecordSummaryText,
  type UnifiedStudentRecordSummary,
} from '../../utils/tutorChamber';
import { upsertTutorStudentRecord } from '../../services/tutorChamberService';
import { getTutorCopy } from './tutorCopy';

export function getStudentStatusLabel(status: TutorStudentRecordStatus, isArabic: boolean): string {
  if (isArabic) {
    switch (status) {
      case 'STAR':
        return 'متميّز ⭐';
      case 'ON_TRACK':
        return 'على المسار';
      case 'NEEDS_SUPPORT':
        return 'يحتاج دعماً';
      default:
        return 'جديد';
    }
  }
  switch (status) {
    case 'STAR':
      return 'Star Learner ⭐';
    case 'ON_TRACK':
      return 'On Track';
    case 'NEEDS_SUPPORT':
      return 'Needs Support';
    default:
      return 'New';
  }
}

export const StudentRecordModal: React.FC<{
  chamberId: string;
  chamberTitle: string;
  tutorUid: string;
  summary: UnifiedStudentRecordSummary;
  savedRecord: TutorStudentRecord | null;
  lessons: TutorLesson[];
  studentSubmissions: TutorQuizSubmission[];
  isArabic: boolean;
  onClose: () => void;
  toast: (msg: string, kind?: 'info' | 'badge' | 'error') => void;
}> = ({
  chamberId,
  chamberTitle,
  tutorUid,
  summary,
  savedRecord,
  lessons,
  studentSubmissions,
  isArabic,
  onClose,
  toast,
}) => {
  const copy = getTutorCopy(isArabic);
  const [statusTag, setStatusTag] = useState<TutorStudentRecordStatus>(summary.statusTag);
  const [attendanceCount, setAttendanceCount] = useState<number>(summary.attendanceCount);
  const [tutorNotes, setTutorNotes] = useState<string>(summary.tutorNotes);
  const [saving, setSaving] = useState(false);

  const publishedLessons = lessons.filter((l) => l.status === 'PUBLISHED');
  const completedSet = new Set(summary.completedLessonIds);

  const handleSave = async () => {
    setSaving(true);
    try {
      await upsertTutorStudentRecord({
        chamberId,
        tutorUid,
        studentUid: summary.studentUid,
        studentName: summary.displayName,
        existing: savedRecord,
        tutorNotes,
        statusTag,
        attendanceCount,
        completedLessonIds: summary.completedLessonIds,
        quizAttemptsCount: summary.quizAttemptsCount,
        avgQuizAccuracyPct: summary.avgQuizAccuracyPct,
        bestQuizAccuracyPct: summary.bestQuizAccuracyPct,
        assignedRoleplayRoles: summary.assignedRoleplayRoles,
        lastSessionAtMs: attendanceCount > summary.attendanceCount ? Date.now() : summary.lastSessionAtMs,
      });
      toast(
        isArabic ? `تم حفظ سجل ${summary.displayName}!` : `Saved record for ${summary.displayName}!`,
        'badge',
      );
      onClose();
    } catch {
      toast(isArabic ? 'تعذّر حفظ السجل.' : 'Could not save student record.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleCopySummary = async () => {
    const text = formatStudentRecordSummaryText(
      chamberTitle,
      {
        ...summary,
        statusTag,
        attendanceCount,
        tutorNotes,
      },
      isArabic,
    );
    try {
      await navigator.clipboard.writeText(text);
      toast(isArabic ? 'تم نسخ ملخص سجل الطالب!' : 'Student record copied!', 'badge');
    } catch {
      toast(isArabic ? 'تعذّر النسخ التلقائي.' : 'Copy unavailable.', 'error');
    }
  };

  return createPortal(
    <div
      className="modal-root"
      role="dialog"
      aria-modal="true"
      aria-labelledby="student-record-title"
      dir={isArabic ? 'rtl' : 'ltr'}
      data-testid="student-record-modal"
    >
      <div className="modal-card tutor-modal-card stack-md" style={{ maxWidth: 680 }}>
        <div className="row-between" style={{ alignItems: 'flex-start', gap: 10, flexWrap: 'wrap' }}>
          <div className="stack-xs" style={{ gap: 4, minWidth: 0, flex: '1 1 180px' }}>
            <h2 id="student-record-title" className="card-title" style={{ margin: 0, overflowWrap: 'anywhere' }} dir="auto">
              {summary.displayName}
            </h2>
            <span className="xs muted">
              {isArabic ? 'سجل المعلم والطالب المحفوظ' : 'Saved Tutor–Student Record'}
              {summary.updatedAtMs
                ? ` · ${new Date(summary.updatedAtMs).toLocaleDateString(isArabic ? 'ar' : 'en')}`
                : ''}
            </span>
          </div>
          <div className="row" style={{ gap: 6, flexShrink: 0, alignItems: 'center' }}>
            <button type="button" className="btn btn-outline" style={{ minHeight: 38 }} onClick={() => void handleCopySummary()}>
              <Copy size={14} />
              <span>{isArabic ? 'نسخ الملخص' : 'Copy'}</span>
            </button>
            <button type="button" className="btn-icon" aria-label={copy.cancel} onClick={onClose}>
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Summary KPIs */}
        <div className="tutor-kpi-grid tutor-kpi-grid--4">
          <div className="tutor-kpi-card">
            <span className="xs muted">{copy.tabs.lessons}</span>
            <strong className="tutor-kpi-value mono tabular-nums">
              {summary.lessonsCompleted}/{summary.lessonsTotal}
            </strong>
          </div>
          <div className="tutor-kpi-card">
            <span className="xs muted">{isArabic ? 'متوسط الاختبارات' : 'Avg Accuracy'}</span>
            <strong className="tutor-kpi-value mono tabular-nums">
              {summary.avgQuizAccuracyPct === null ? '—' : `${summary.avgQuizAccuracyPct}%`}
            </strong>
          </div>
          <div className="tutor-kpi-card">
            <span className="xs muted">{isArabic ? 'الجلسات المحضورة' : 'Attendance'}</span>
            <strong className="tutor-kpi-value mono tabular-nums">{attendanceCount}</strong>
          </div>
          <div className="tutor-kpi-card">
            <span className="xs muted">{isArabic ? 'أدوار التمثيل' : 'Assigned Roles'}</span>
            <strong className="tutor-kpi-value mono tabular-nums">{summary.assignedRoleplayRoles.length}</strong>
          </div>
        </div>

        {/* Editable status, attendance & notes */}
        <div className="surface-soft stack-sm" style={{ padding: 14, borderRadius: 14 }}>
          <div className="row-between" style={{ flexWrap: 'wrap', gap: 10 }}>
            <div className="stack-xs" style={{ flex: '1 1 200px' }}>
              <span className="xs strong muted">{isArabic ? 'تقييم التقدّم' : 'Progress Status'}</span>
              <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                {(['STAR', 'ON_TRACK', 'NEEDS_SUPPORT', 'NEW'] as TutorStudentRecordStatus[]).map((st) => (
                  <button
                    key={st}
                    type="button"
                    className={statusTag === st ? 'btn btn-primary' : 'btn btn-outline'}
                    style={{ minHeight: 36, padding: '4px 10px', fontSize: 12 }}
                    onClick={() => setStatusTag(st)}
                  >
                    {getStudentStatusLabel(st, isArabic)}
                  </button>
                ))}
              </div>
            </div>

            <div className="stack-xs">
              <span className="xs strong muted">{isArabic ? 'تسجيل الحضور' : 'Attendance Sessions'}</span>
              <div className="row" style={{ gap: 6, alignItems: 'center' }}>
                <button
                  type="button"
                  className="btn-icon"
                  aria-label={isArabic ? 'إنقاص الحضور' : 'Decrease attendance'}
                  onClick={() => setAttendanceCount((c) => Math.max(0, c - 1))}
                >
                  <Minus size={15} />
                </button>
                <strong className="mono tabular-nums" style={{ minWidth: 28, textAlign: 'center' }}>
                  {attendanceCount}
                </strong>
                <button
                  type="button"
                  className="btn-icon"
                  aria-label={isArabic ? 'إضافة جلسة حضور' : 'Add attended session'}
                  onClick={() => setAttendanceCount((c) => Math.min(2000, c + 1))}
                >
                  <Plus size={15} />
                </button>
              </div>
            </div>
          </div>

          <label className="stack-xs">
            <span className="xs strong muted">
              {isArabic ? 'ملاحظات المعلم وتوصياته (تُحفظ للطالب)' : 'Tutor Notes & Feedback (saved in record)'}
            </span>
            <textarea
              className="field"
              rows={3}
              dir="auto"
              maxLength={2000}
              value={tutorNotes}
              onChange={(e) => setTutorNotes(e.target.value)}
              placeholder={
                isArabic
                  ? 'اكتب نقاط القوة، ما يحتاج لمراجعة، أو ملاحظات للحصة القادمة...'
                  : 'Write strengths, focus areas, or notes for the next live session...'
              }
            />
          </label>
        </div>

        {/* Assigned roleplay roles */}
        <div className="stack-xs">
          <span className="small strong">
            {isArabic ? 'الأدوار المعيّنة في تمثيل الأدوار' : 'Assigned Roleplay Roles'}
          </span>
          {summary.assignedRoleplayRoles.length === 0 ? (
            <p className="xs muted" style={{ margin: 0 }}>
              {isArabic ? 'لم يُعيّن لهذا الطالب دور في أي مشهد بعد.' : 'No roleplay roles assigned yet.'}
            </p>
          ) : (
            <div className="stack-xs" style={{ gap: 6 }}>
              {summary.assignedRoleplayRoles.map((entry) => (
                <div
                  key={`${entry.roleplayId}_${entry.roleId}`}
                  className="row-between surface-soft"
                  style={{ padding: '8px 12px', borderRadius: 10, gap: 8 }}
                >
                  <div className="row" style={{ gap: 8, alignItems: 'center' }}>
                    <Theater size={15} style={{ color: 'var(--primary)' }} />
                    <strong className="small" dir="auto">{entry.roleplayTitle}</strong>
                  </div>
                  <span className="badge-pill" style={{ background: 'var(--primary-soft)', color: 'var(--primary)' }} dir="auto">
                    {entry.roleName}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Completed lessons checklist */}
        {publishedLessons.length > 0 ? (
          <div className="stack-xs">
            <span className="small strong">{copy.tabs.lessons}</span>
            <div className="grid-2" style={{ gap: 6 }}>
              {publishedLessons.map((lesson) => {
                const done = completedSet.has(lesson.id);
                return (
                  <div
                    key={lesson.id}
                    className="row"
                    style={{
                      padding: '6px 10px',
                      borderRadius: 10,
                      border: '1px solid var(--outline-soft)',
                      gap: 6,
                      alignItems: 'center',
                    }}
                  >
                    <CheckCircle2
                      size={14}
                      style={{ color: done ? 'var(--tertiary)' : 'var(--muted)', flexShrink: 0 }}
                    />
                    <span className="xs" dir="auto" style={{ color: done ? 'var(--ink)' : 'var(--muted)' }}>
                      {lesson.title}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        ) : null}

        {/* Quiz submissions history */}
        <div className="stack-xs">
          <span className="small strong">
            {isArabic ? `سجل محاولات الاختبارات (${studentSubmissions.length})` : `Quiz Attempt History (${studentSubmissions.length})`}
          </span>
          {studentSubmissions.length === 0 ? (
            <p className="xs muted" style={{ margin: 0 }}>
              {isArabic ? 'لم يقدّم الطالب أي اختبار بعد.' : 'No quiz attempts yet.'}
            </p>
          ) : (
            <div className="stack-xs" style={{ gap: 6 }}>
              {studentSubmissions.slice(0, 12).map((sub) => (
                <div
                  key={sub.id}
                  className="row-between surface-soft"
                  style={{ padding: '8px 12px', borderRadius: 10, gap: 8, flexWrap: 'wrap' }}
                >
                  <div className="stack-xs" style={{ gap: 1 }}>
                    <strong className="xs" dir="auto">{sub.quizTitle}</strong>
                    <span className="xs muted">
                      #{sub.attemptNumber} · {new Date(sub.submittedAtMs).toLocaleDateString(isArabic ? 'ar' : 'en')}
                    </span>
                  </div>
                  <span className="badge-pill mono tabular-nums" style={{ background: 'var(--tertiary-soft)', color: 'var(--on-tertiary-soft)' }}>
                    {sub.accuracyPct}% ({sub.correctCount}/{sub.totalQuestions})
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="tutor-modal-footer">
          <button type="button" className="btn btn-outline" onClick={onClose} disabled={saving}>
            {copy.cancel}
          </button>
          <button
            type="button"
            className="btn btn-primary"
            data-testid="save-student-record-btn"
            disabled={saving}
            onClick={() => void handleSave()}
          >
            <Save size={15} />
            <span>{saving ? '...' : isArabic ? 'حفظ سجل الطالب' : 'Save Student Record'}</span>
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
};
