import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { useApp } from '../context/AppContext';
import { getStudioCopy } from '../utils/studioStrings';
import { firebaseClient } from '../services/firebaseClient';

interface AccessRequestRecord {
  id: string;
  roomCode: string;
  requesterName: string;
  message: string;
  createdAtMs: number;
  syncedToCloud?: boolean;
}

const REQUESTS_STORAGE_KEY = 'lingoclub_v1_access_requests';

function readAccessRequests(): AccessRequestRecord[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(REQUESTS_STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(parsed) ? (parsed as AccessRequestRecord[]).slice(0, 8) : [];
  } catch {
    return [];
  }
}

function saveAccessRequest(record: AccessRequestRecord): AccessRequestRecord[] {
  const next = [record, ...readAccessRequests().filter((r) => r.roomCode !== record.roomCode)].slice(0, 6);
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(REQUESTS_STORAGE_KEY, JSON.stringify(next));
    }
  } catch {
    // Ignore storage issues
  }
  return next;
}

export interface RequestAccessModalProps {
  open: boolean;
  initialRoomCode?: string;
  errorDetail?: string;
  onClose: () => void;
}

export const RequestAccessModal: React.FC<RequestAccessModalProps> = ({
  open,
  initialRoomCode = '',
  errorDetail = '',
  onClose,
}) => {
  const { profile, isOfflineMode, user, language, isArabic, sfx, toast } = useApp();
  const copy = useMemo(() => getStudioCopy(language).requestAccess, [language]);

  const [roomCode, setRoomCode] = useState(initialRoomCode.toUpperCase());
  const [name, setName] = useState(profile.displayName || '');
  const [reason, setReason] = useState('');
  const [validationErr, setValidationErr] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submittedRecord, setSubmittedRecord] = useState<AccessRequestRecord | null>(null);
  const [copied, setCopied] = useState(false);
  const [recent, setRecent] = useState<AccessRequestRecord[]>(() => readAccessRequests());

  useEffect(() => {
    if (!open) return;
    setRoomCode(initialRoomCode.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6));
    setName(profile.displayName || '');
    setReason('');
    setValidationErr('');
    setSubmitting(false);
    setSubmittedRecord(null);
    setCopied(false);
    const localRows = readAccessRequests();
    setRecent(localRows);
    if (!isOfflineMode && user?.uid) {
      let active = true;
      void firebaseClient
        .listMyRoomAccessRequests()
        .then((remoteRows) => {
          if (!active || remoteRows.length === 0) return;
          const byCode = new Map<string, AccessRequestRecord>();
          for (const r of remoteRows) {
            byCode.set(r.roomCode, { ...r, syncedToCloud: true });
          }
          for (const l of localRows) {
            if (!byCode.has(l.roomCode)) byCode.set(l.roomCode, l);
          }
          setRecent(Array.from(byCode.values()).slice(0, 6));
        })
        .catch(() => {
          // Keep local history seamlessly
        });
      return () => {
        active = false;
      };
    }
  }, [initialRoomCode, isOfflineMode, open, profile.displayName, user?.uid]);

  useEffect(() => {
    if (!open) return;
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, open]);

  if (!open) return null;

  const buildShareText = (rec: AccessRequestRecord) => {
    if (isArabic) {
      return `طلب صلاحية الدخول لغرفة الاختبار ${rec.roomCode} من ${rec.requesterName}.${
        rec.message ? `\nالرسالة: ${rec.message}` : ''
      }`;
    }
    return `Hi! Requesting access to LingoClub Quiz Room ${rec.roomCode} for ${rec.requesterName}.${
      rec.message ? `\nNote: ${rec.message}` : ''
    }`;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    const cleanCode = roomCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    const cleanName = name.trim();
    if (cleanCode.length !== 6) {
      setValidationErr(copy.pinError);
      return;
    }
    if (!cleanName) {
      setValidationErr(copy.nameError);
      return;
    }
    setSubmitting(true);
    let cloudId: string | null = null;
    if (!isOfflineMode && user?.uid) {
      try {
        cloudId = await firebaseClient.submitRoomAccessRequest({
          roomCode: cleanCode,
          requesterName: cleanName,
          message: reason.trim(),
        });
      } catch {
        cloudId = null;
      }
    }
    const record: AccessRequestRecord = {
      id: cloudId || `req_${Date.now()}`,
      roomCode: cleanCode,
      requesterName: cleanName,
      message: reason.trim(),
      createdAtMs: Date.now(),
      syncedToCloud: Boolean(cloudId),
    };
    const updated = saveAccessRequest(record);
    setRecent(updated);
    setSubmittedRecord(record);
    setValidationErr('');
    setSubmitting(false);
    sfx.playSuccess();
    toast(copy.successTitle, 'info');
  };

  const handleCopy = async () => {
    if (!submittedRecord) return;
    try {
      await navigator.clipboard.writeText(buildShareText(submittedRecord));
      setCopied(true);
      sfx.playClick();
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      toast(buildShareText(submittedRecord), 'info');
    }
  };

  const modalNode = (
    <div
      className="popover-root"
      role="dialog"
      aria-modal="true"
      aria-label={copy.modalTitle}
      data-testid="request-access-modal"
      onClick={onClose}
    >
      <div
        className="modal-card stack-sm"
        dir={isArabic ? 'rtl' : 'ltr'}
        onClick={(e) => e.stopPropagation()}
        style={{ maxWidth: 460, width: '100%' }}
      >
        <div className="row-between">
          <div className="stack-xs" style={{ gap: 2 }}>
            <h2 className={`section-title ${isArabic ? 'arabic-text' : ''}`} style={{ margin: 0 }}>
              {copy.modalTitle}
            </h2>
            <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`}>
              {copy.modalSubtitle}
            </span>
          </div>
          <button
            type="button"
            className="btn-icon"
            aria-label={copy.closeAria}
            onClick={onClose}
          >
            ✕
          </button>
        </div>

        {errorDetail ? (
          <div className="card card-soft-coral" style={{ padding: 10 }}>
            <span className="xs" style={{ fontWeight: 600 }}>
              {errorDetail}
            </span>
          </div>
        ) : null}

        {submittedRecord ? (
          <div className="stack-sm">
            <div className="card card-soft-mint stack-xs" style={{ padding: 12 }}>
              <strong className={`small ${isArabic ? 'arabic-text' : ''}`}>
                {copy.successTitle}
              </strong>
              <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`}>
                {submittedRecord.syncedToCloud
                  ? isArabic
                    ? 'تم حفظ الطلب في السحابة — شارك النص مع المضيف للموافقة السريعة.'
                    : 'Saved to cloud — share this note with the host for quick approval.'
                  : copy.successHint}
              </span>
              <pre
                style={{
                  margin: '6px 0 0',
                  padding: 10,
                  borderRadius: 8,
                  background: 'var(--surface)',
                  whiteSpace: 'pre-wrap',
                  fontSize: '0.8rem',
                  fontFamily: 'inherit',
                }}
              >
                {buildShareText(submittedRecord)}
              </pre>
            </div>
            <div className="row-between row-wrap">
              <button
                type="button"
                className={`btn btn-primary btn-sm ${isArabic ? 'arabic-text' : ''}`}
                onClick={() => void handleCopy()}
              >
                {copied ? copy.copiedBtn : copy.copyBtn}
              </button>
              <button
                type="button"
                className={`btn btn-outline btn-sm ${isArabic ? 'arabic-text' : ''}`}
                onClick={onClose}
              >
                {copy.doneBtn}
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="stack-sm">
            <div className="grid-2">
              <div className="stack-xs">
                <label htmlFor="req-access-pin" className={`field-label ${isArabic ? 'arabic-text' : ''}`}>
                  {copy.pinLabel}
                </label>
                <input
                  id="req-access-pin"
                  type="text"
                  dir="ltr"
                  className="field mono"
                  value={roomCode}
                  onChange={(e) =>
                    setRoomCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6))
                  }
                  placeholder="GYR46C"
                  maxLength={6}
                  required
                />
              </div>
              <div className="stack-xs">
                <label htmlFor="req-access-name" className={`field-label ${isArabic ? 'arabic-text' : ''}`}>
                  {copy.nameLabel}
                </label>
                <input
                  id="req-access-name"
                  type="text"
                  dir="auto"
                  className="field"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  maxLength={40}
                  required
                />
              </div>
            </div>

            <div className="stack-xs">
              <label htmlFor="req-access-reason" className={`field-label ${isArabic ? 'arabic-text' : ''}`}>
                {copy.reasonLabel}
              </label>
              <textarea
                id="req-access-reason"
                dir="auto"
                className="field"
                rows={3}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder={copy.reasonPlaceholder}
                maxLength={240}
              />
            </div>

            {validationErr ? (
              <span className={`xs ${isArabic ? 'arabic-text' : ''}`} style={{ color: 'var(--secondary)', fontWeight: 700 }}>
                {validationErr}
              </span>
            ) : null}

            <div className="row-between row-wrap">
              <button
                type="button"
                className={`btn btn-outline btn-sm ${isArabic ? 'arabic-text' : ''}`}
                onClick={onClose}
              >
                {copy.cancelBtn}
              </button>
              <button
                type="submit"
                disabled={submitting}
                data-testid="submit-access-request"
                className={`btn btn-primary btn-sm ${isArabic ? 'arabic-text' : ''}`}
              >
                {submitting ? '...' : copy.submitBtn}
              </button>
            </div>
          </form>
        )}

        {recent.length > 0 && !submittedRecord ? (
          <div className="stack-xs" style={{ borderTop: '1px solid var(--outline-soft)', paddingTop: 10 }}>
            <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`} style={{ fontWeight: 700 }}>
              {copy.recentTitle}
            </span>
            <div className="row-wrap" style={{ gap: 6 }}>
              {recent.slice(0, 4).map((r) => (
                <button
                  key={r.id}
                  type="button"
                  className="chip mono"
                  onClick={() => setRoomCode(r.roomCode)}
                >
                  {r.roomCode}
                </button>
              ))}
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );

  if (typeof document === 'undefined') return modalNode;
  return createPortal(modalNode, document.body);
};
