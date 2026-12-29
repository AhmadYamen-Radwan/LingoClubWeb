import React from 'react';
import { CheckCircle2, ClipboardList, Clock, Copy, History, Users, X } from 'lucide-react';
import type { LiveSessionRecapPayload } from '../../types/tutor';
import { formatLiveSessionRecapText, formatSessionDuration } from '../../utils/tutorChamber';

export const LiveSessionRecapModal: React.FC<{
  chamberTitle: string;
  recap: LiveSessionRecapPayload;
  isArabic: boolean;
  onClose: () => void;
  onOpenStudentRecords: () => void;
  onOpenHistory: () => void;
  toast: (msg: string, kind?: 'info' | 'badge' | 'error') => void;
}> = ({
  chamberTitle,
  recap,
  isArabic,
  onClose,
  onOpenStudentRecords,
  onOpenHistory,
  toast,
}) => {
  const durationLabel = formatSessionDuration(recap.startedAtMs, recap.endedAtMs, isArabic);

  const handleCopy = async () => {
    try {
      const text = formatLiveSessionRecapText(chamberTitle, recap, isArabic);
      await navigator.clipboard.writeText(text);
      toast(isArabic ? 'تم نسخ ملخص الجلسة!' : 'Session recap copied!', 'badge');
    } catch {
      toast(isArabic ? 'تعذّر النسخ التلقائي.' : 'Could not copy recap.', 'error');
    }
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="session-recap-modal-title"
      data-testid="live-session-recap-modal"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-card stack-md" dir={isArabic ? 'rtl' : 'ltr'} style={{ maxWidth: 500, width: '100%' }}>
        <div className="row-between" style={{ gap: 8 }}>
          <div className="row" style={{ gap: 8, alignItems: 'center' }}>
            <CheckCircle2 size={20} style={{ color: 'var(--tertiary)' }} />
            <h2 id="session-recap-modal-title" className="card-title" style={{ margin: 0 }}>
              {isArabic ? 'ملخص الجلسة المباشرة' : 'Live Session Recap'}
            </h2>
          </div>
          <button
            type="button"
            className="btn-icon"
            aria-label={isArabic ? 'إغلاق' : 'Close'}
            onClick={onClose}
          >
            <X size={16} />
          </button>
        </div>

        <div className="stack-xs" style={{ gap: 4 }}>
          <strong dir="auto">{recap.title}</strong>
          <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
            <span className="xs surface-soft row" style={{ gap: 4, padding: '3px 9px', borderRadius: 999 }}>
              <Clock size={12} />
              <span>{durationLabel}</span>
            </span>
            <span className="xs surface-soft row" style={{ gap: 4, padding: '3px 9px', borderRadius: 999 }}>
              <Users size={12} />
              <span>
                {recap.attendeeNames.length} {isArabic ? 'حضور' : 'attendees'}
              </span>
            </span>
            {recap.boardStrokeCount > 0 ? (
              <span className="xs surface-soft" style={{ padding: '3px 9px', borderRadius: 999 }}>
                {recap.boardStrokeCount} {isArabic ? 'رسمة سبورة' : 'board strokes'}
              </span>
            ) : null}
          </div>
        </div>

        {recap.updatedStudentCount > 0 ? (
          <div
            className="surface-soft row"
            style={{ gap: 8, padding: '10px 12px', borderRadius: 12, alignItems: 'center' }}
          >
            <ClipboardList size={16} style={{ color: 'var(--primary)', flexShrink: 0 }} />
            <span className="xs strong">
              {isArabic
                ? `تم تحديث عدّاد الحضور تلقائياً لـ ${recap.updatedStudentCount} طالب في سجلات الطلاب.`
                : `Auto-incremented attendance for ${recap.updatedStudentCount} ${recap.updatedStudentCount === 1 ? 'student' : 'students'} in Student Records.`}
            </span>
          </div>
        ) : null}

        {recap.attendeeNames.length > 0 ? (
          <div className="stack-xs" style={{ gap: 6 }}>
            <span className="xs muted strong">{isArabic ? 'المشاركون' : 'Attendees'}</span>
            <div className="row-wrap" style={{ gap: 6 }}>
              {recap.attendeeNames.map((name, idx) => (
                <span
                  key={`${name}_${idx}`}
                  dir="auto"
                  className="xs surface-soft"
                  style={{ padding: '3px 10px', borderRadius: 999, fontWeight: 600 }}
                >
                  {name}
                </span>
              ))}
            </div>
          </div>
        ) : null}

        {recap.sharedNotes.trim() ? (
          <div className="stack-xs" style={{ gap: 4 }}>
            <span className="xs muted strong">{isArabic ? 'الملاحظات المشتركة' : 'Shared Notes'}</span>
            <p
              dir="auto"
              className="xs surface-soft"
              style={{
                margin: 0,
                padding: '10px 12px',
                borderRadius: 12,
                whiteSpace: 'pre-wrap',
                maxHeight: 140,
                overflowY: 'auto',
                lineHeight: 1.55,
              }}
            >
              {recap.sharedNotes.trim()}
            </p>
          </div>
        ) : null}

        <div className="row-wrap" style={{ gap: 8, justifyContent: 'flex-end' }}>
          <button type="button" className="btn btn-outline" onClick={() => void handleCopy()}>
            <Copy size={14} />
            <span>{isArabic ? 'نسخ الملخص' : 'Copy Recap'}</span>
          </button>
          <button
            type="button"
            className="btn btn-outline"
            onClick={() => {
              onOpenStudentRecords();
              onClose();
            }}
          >
            <ClipboardList size={14} />
            <span>{isArabic ? 'سجلات الطلاب' : 'Student Records'}</span>
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              onOpenHistory();
              onClose();
            }}
          >
            <History size={14} />
            <span>{isArabic ? 'السجل' : 'History'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
