import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, Search, Radio, Trash2 } from 'lucide-react';
import type {
  ClassroomPlaylistItem,
  TutorJoinCodePreview,
  TutorLanguageMode,
  TutorLesson,
  TutorPlaylistPreset,
} from '../../types/tutor';
import { CEFR_LEVELS } from '../../utils/constants';
import { formatTutorChamberError, isValidJoinCode, normalizeJoinCode } from '../../utils/tutorChamber';
import { mergePlaylistPresets } from '../../utils/lessonPlaylistLinks';
import { lookupJoinCode } from '../../services/tutorChamberService';
import { getTutorCopy } from './tutorCopy';

export const CreateChamberModal: React.FC<{
  isArabic: boolean;
  defaultCefr: string;
  onClose: () => void;
  onCreate: (input: {
    title: string;
    description: string;
    cefrLevel: string;
    languageMode: TutorLanguageMode;
    scheduleNote: string;
    studentWriteDefault: boolean;
  }) => Promise<void>;
}> = ({ isArabic, defaultCefr, onClose, onCreate }) => {
  const copy = getTutorCopy(isArabic);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [cefrLevel, setCefrLevel] = useState(
    CEFR_LEVELS.includes(defaultCefr as (typeof CEFR_LEVELS)[number]) ? defaultCefr : 'B1',
  );
  const [languageMode, setLanguageMode] = useState<TutorLanguageMode>('BILINGUAL');
  const [scheduleNote, setScheduleNote] = useState('');
  const [studentWriteDefault, setStudentWriteDefault] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (title.trim().length < 2) {
      setError(isArabic ? 'اكتب اسماً للقاعة (حرفين على الأقل).' : 'Enter a chamber title (at least 2 characters).');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await onCreate({
        title: title.trim(),
        description: description.trim(),
        cefrLevel,
        languageMode,
        scheduleNote: scheduleNote.trim(),
        studentWriteDefault,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create chamber.');
    } finally {
      setBusy(false);
    }
  };

  return createPortal(
    <div className="modal-root" role="dialog" aria-modal="true" aria-labelledby="create-chamber-title" dir={isArabic ? 'rtl' : 'ltr'}>
      <div className="modal-card tutor-modal-card stack-md" style={{ maxWidth: 520 }}>
        <div className="row-between">
          <h2 id="create-chamber-title" className={`card-title ${isArabic ? 'arabic-text' : ''}`} style={{ margin: 0 }}>
            {copy.createChamber}
          </h2>
          <button type="button" className="btn-icon" aria-label={copy.cancel} onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="stack-sm">
          <label className="stack-xs">
            <span className="small strong">{isArabic ? 'اسم القاعة' : 'Chamber Title'}</span>
            <input
              type="text"
              className="field"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={80}
              required
              placeholder={isArabic ? 'مثال: نادي المحادثة المسائي B1' : 'e.g. Evening B1 Speaking Club'}
            />
          </label>

          <div className={languageMode === 'AR' ? 'stack-xs' : 'grid-2'} style={{ gap: 10 }}>
            <label className="stack-xs">
              <span className="small strong">{isArabic ? 'لغة الشرح' : 'Language Focus'}</span>
              <select
                className="field"
                value={languageMode}
                onChange={(e) => setLanguageMode(e.target.value as TutorLanguageMode)}
              >
                <option value="BILINGUAL">{copy.langModes.BILINGUAL}</option>
                <option value="EN">{copy.langModes.EN}</option>
                <option value="AR">{copy.langModes.AR}</option>
              </select>
            </label>

            {languageMode !== 'AR' ? (
              <label className="stack-xs">
                <span className="small strong">{isArabic ? 'المستوى' : 'CEFR Level'}</span>
                <select className="field" value={cefrLevel} onChange={(e) => setCefrLevel(e.target.value)}>
                  {CEFR_LEVELS.map((lvl) => (
                    <option key={lvl} value={lvl}>{lvl}</option>
                  ))}
                </select>
              </label>
            ) : null}
          </div>

          <label className="stack-xs">
            <span className="small strong">{isArabic ? 'وصف مختصر (اختياري)' : 'Description (optional)'}</span>
            <textarea
              className="field"
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              maxLength={400}
              placeholder={isArabic ? 'ماذا سيتعلّم الطلاب في هذه القاعة؟' : 'What will students practice in this chamber?'}
            />
          </label>

          <label className="stack-xs">
            <span className="small strong">{isArabic ? 'موعد الجلسات (اختياري)' : 'Schedule Note (optional)'}</span>
            <input
              type="text"
              className="field"
              value={scheduleNote}
              onChange={(e) => setScheduleNote(e.target.value)}
              maxLength={120}
              placeholder={isArabic ? 'الإثنين والأربعاء · 7 مساءً' : 'Mon & Wed · 7:00 PM UTC'}
            />
          </label>

          <label className="row" style={{ gap: 10, cursor: 'pointer', minHeight: 44 }}>
            <input
              type="checkbox"
              checked={studentWriteDefault}
              onChange={(e) => setStudentWriteDefault(e.target.checked)}
            />
            <span className="small">{isArabic ? 'السماح للطلاب بالكتابة والرسم تلقائياً في الجلسات' : 'Allow students to write & draw by default in live sessions'}</span>
          </label>

          {error ? (
            <p className="small" style={{ color: 'var(--secondary)', margin: 0 }} role="alert">{error}</p>
          ) : null}

          <div className="tutor-modal-footer">
            <button type="button" className="btn btn-outline" onClick={onClose} disabled={busy}>
              {copy.cancel}
            </button>
            <button type="submit" className="btn btn-primary" disabled={busy}>
              {busy ? (isArabic ? 'جارٍ الإنشاء...' : 'Creating...') : copy.createChamber}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body,
  );
};

export const JoinChamberModal: React.FC<{
  isArabic: boolean;
  initialCode?: string;
  onClose: () => void;
  onRequestJoin: (preview: TutorJoinCodePreview, note: string) => Promise<void>;
}> = ({ isArabic, initialCode = '', onClose, onRequestJoin }) => {
  const copy = getTutorCopy(isArabic);
  const [code, setCode] = useState(normalizeJoinCode(initialCode));
  const [note, setNote] = useState('');
  const [preview, setPreview] = useState<TutorJoinCodePreview | null>(null);
  const [lookingUp, setLookingUp] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const runLookup = async (raw: string) => {
    const clean = normalizeJoinCode(raw);
    if (!isValidJoinCode(clean)) {
      setError(isArabic ? 'أدخل رمزاً مكوّناً من 6 أحرف أو أرقام.' : 'Enter a valid 6-character join code.');
      setPreview(null);
      return;
    }
    setLookingUp(true);
    setError('');
    try {
      const found = await lookupJoinCode(clean);
      if (!found) {
        setPreview(null);
        setError(isArabic ? 'لم نجد قاعة بهذا الرمز. تأكد من صحة الأحرف.' : 'No chamber found for that code.');
      } else {
        setPreview(found);
      }
    } catch (err) {
      setError(
        formatTutorChamberError(
          err,
          isArabic,
          isArabic ? 'تعذّر التحقق من الرمز الآن.' : 'Could not verify that code right now.',
          { context: 'JOIN_LOOKUP' },
        ),
      );
    } finally {
      setLookingUp(false);
    }
  };

  useEffect(() => {
    const clean = normalizeJoinCode(initialCode);
    if (clean) {
      setCode(clean);
    }
    if (isValidJoinCode(clean)) {
      void runLookup(clean);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialCode]);

  const handleConfirmJoin = async () => {
    if (!preview) return;
    setSubmitting(true);
    setError('');
    try {
      await onRequestJoin(preview, note.trim());
      onClose();
    } catch (err) {
      setError(
        formatTutorChamberError(
          err,
          isArabic,
          isArabic ? 'تعذّر إرسال طلب الانضمام.' : 'Unable to send join request.',
          { context: 'JOIN_REQUEST' },
        ),
      );
    } finally {
      setSubmitting(false);
    }
  };

  return createPortal(
    <div className="modal-root" role="dialog" aria-modal="true" aria-labelledby="join-chamber-title" dir={isArabic ? 'rtl' : 'ltr'}>
      <div className="modal-card tutor-modal-card stack-md" style={{ maxWidth: 460 }}>
        <div className="row-between">
          <h2 id="join-chamber-title" className={`card-title ${isArabic ? 'arabic-text' : ''}`} style={{ margin: 0 }}>
            {copy.joinWithCode}
          </h2>
          <button type="button" className="btn-icon" aria-label={copy.cancel} onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          <input
            type="text"
            dir="ltr"
            aria-label={isArabic ? 'رمز القاعة من 6 أحرف' : '6-character chamber join code'}
            className="field mono tabular-nums"
            value={code}
            onChange={(e) => {
              setCode(normalizeJoinCode(e.target.value));
              setPreview(null);
              setError('');
            }}
            placeholder="AB12CD"
            style={{ fontSize: '1.15rem', letterSpacing: '0.18em', fontWeight: 800, textAlign: 'center', flex: '1 1 160px', minWidth: 0 }}
            maxLength={6}
          />
          <button
            type="button"
            className="btn btn-outline"
            style={{ minHeight: 44 }}
            disabled={lookingUp || code.length !== 6}
            onClick={() => void runLookup(code)}
          >
            <Search size={16} />
            <span>{lookingUp ? '...' : isArabic ? 'بحث' : 'Find'}</span>
          </button>
        </div>

        {preview ? (
          <div className="surface-soft stack-sm" style={{ padding: 14, borderRadius: 14, border: '1px solid var(--outline)' }}>
            <div className="stack-xs" style={{ gap: 3 }}>
              <strong dir="auto">{preview.title}</strong>
              <span className="xs muted">
                {preview.tutorName}
                {preview.languageMode !== 'AR' ? (
                  <>
                    {' · '}
                    <bdi dir="ltr">{preview.cefrLevel}</bdi>
                  </>
                ) : null}
                {' · '}
                {copy.langModes[preview.languageMode]}
              </span>
            </div>

            <label className="stack-xs">
              <span className="xs strong">{isArabic ? 'رسالة قصيرة للمعلم (اختياري)' : 'Short note for the tutor (optional)'}</span>
              <input
                type="text"
                className="field"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                maxLength={200}
                placeholder={isArabic ? 'مرحباً، أرغب بالانضمام للحصة' : 'Hi, I am from the Monday cohort!'}
              />
            </label>

            <button
              type="button"
              className="btn btn-primary"
              disabled={submitting}
              onClick={() => void handleConfirmJoin()}
            >
              {submitting
                ? isArabic ? 'جارٍ الإرسال...' : 'Sending...'
                : isArabic ? 'إرسال طلب الانضمام' : 'Request to Join'}
            </button>
          </div>
        ) : null}

        {error ? (
          <p className="small" style={{ color: 'var(--secondary)', margin: 0 }} role="alert">{error}</p>
        ) : null}
      </div>
    </div>,
    document.body,
  );
};

export const StartSessionModal: React.FC<{
  isArabic: boolean;
  defaultTitle: string;
  defaultStudentWrite: boolean;
  presets?: TutorPlaylistPreset[];
  lessons?: TutorLesson[];
  onClose: () => void;
  onStart: (
    title: string,
    studentCanWrite: boolean,
    presetItems?: ClassroomPlaylistItem[],
  ) => Promise<void>;
}> = ({ isArabic, defaultTitle, defaultStudentWrite, presets, lessons = [], onClose, onStart }) => {
  const copy = getTutorCopy(isArabic);
  const [title, setTitle] = useState(defaultTitle);
  const [studentCanWrite, setStudentCanWrite] = useState(defaultStudentWrite);
  const [selectedPresetIds, setSelectedPresetIds] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  const lessonById = new Map(lessons.map((l) => [l.id, l]));
  const selectedPresets = (selectedPresetIds || [])
    .map((id) => presets?.find((p) => p.id === id))
    .filter((p): p is TutorPlaylistPreset => Boolean(p));
  const totalSelectedSteps = selectedPresets.reduce((sum, p) => sum + p.items.length, 0);

  const togglePreset = (id: string) => {
    setSelectedPresetIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const mergedItems =
        selectedPresets.length > 0 ? mergePlaylistPresets(selectedPresets) : undefined;
      await onStart(title.trim() || defaultTitle, studentCanWrite, mergedItems);
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return createPortal(
    <div className="modal-root" role="dialog" aria-modal="true" aria-labelledby="start-ses-title" dir={isArabic ? 'rtl' : 'ltr'}>
      <div className="modal-card tutor-modal-card stack-md" style={{ maxWidth: 480, maxHeight: '90vh', overflowY: 'auto' }}>
        <div className="row-between">
          <h2 id="start-ses-title" className="card-title" style={{ margin: 0 }}>
            {copy.startLiveSession}
          </h2>
          <button type="button" className="btn-icon" aria-label={copy.cancel} onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <form onSubmit={submit} className="stack-sm">
          <label className="stack-xs">
            <span className="small strong">{isArabic ? 'عنوان الجلسة' : 'Session Title'}</span>
            <input
              type="text"
              className="field"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={80}
              required
            />
          </label>

          <label className="row" style={{ gap: 10, cursor: 'pointer', minHeight: 44 }}>
            <input
              type="checkbox"
              checked={studentCanWrite}
              onChange={(e) => setStudentCanWrite(e.target.checked)}
            />
            <span className="small">{copy.allowStudentsWrite}</span>
          </label>

          {presets && presets.length > 0 ? (
            <div className="stack-xs" data-testid="start-session-preset-checklist">
              <div className="row-between" style={{ gap: 6, flexWrap: 'wrap' }}>
                <span className="small strong">
                  {isArabic ? 'ادمج قوائم التشغيل في الجلسة (اختياري)' : 'Combine Playlists (optional)'}
                </span>
                <div className="row" style={{ gap: 8 }}>
                  {selectedPresetIds.length < presets.length ? (
                    <button
                      type="button"
                      className="xs strong"
                      style={{ background: 'none', border: 'none', color: 'var(--primary)', cursor: 'pointer', padding: 0 }}
                      onClick={() => setSelectedPresetIds(presets.map((p) => p.id))}
                    >
                      {isArabic ? 'تحديد الكل' : 'Select all'}
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="xs strong"
                      style={{ background: 'none', border: 'none', color: 'var(--on-surface-muted)', cursor: 'pointer', padding: 0 }}
                      onClick={() => setSelectedPresetIds([])}
                    >
                      {isArabic ? 'مسح' : 'Clear'}
                    </button>
                  )}
                </div>
              </div>
              <div
                className="stack-xs"
                style={{
                  maxHeight: 200,
                  overflowY: 'auto',
                  padding: 8,
                  borderRadius: 12,
                  border: '1px solid var(--outline-soft)',
                  background: 'var(--surface-soft)',
                  gap: 6,
                }}
              >
                {presets.map((p) => {
                  const checked = selectedPresetIds.includes(p.id);
                  const orderNo = selectedPresetIds.indexOf(p.id);
                  const lsn = p.linkedLessonId ? lessonById.get(p.linkedLessonId) : undefined;
                  return (
                    <label
                      key={p.id}
                      className="row-between"
                      style={{
                        gap: 8,
                        padding: '8px 10px',
                        borderRadius: 10,
                        border: `1px solid ${checked ? 'var(--primary)' : 'var(--outline-soft)'}`,
                        background: checked ? 'var(--primary-soft)' : 'var(--surface)',
                        cursor: 'pointer',
                      }}
                    >
                      <div className="row" style={{ gap: 8, alignItems: 'center', minWidth: 0 }}>
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => togglePreset(p.id)}
                          data-testid={`start-session-preset-${p.id}`}
                        />
                        <div className="stack-xs" style={{ gap: 1, minWidth: 0 }}>
                          <strong className="xs" dir="auto" style={{ overflowWrap: 'anywhere' }}>{p.title}</strong>
                          <span className="xs muted">
                            {p.items.length} {isArabic ? 'خطوة' : p.items.length === 1 ? 'step' : 'steps'}
                            {lsn ? ` · ${lsn.title}` : ''}
                          </span>
                        </div>
                      </div>
                      {checked ? (
                        <span className="badge-pill" style={{ background: 'var(--primary)', color: '#fff', flexShrink: 0 }}>
                          #{orderNo + 1}
                        </span>
                      ) : null}
                    </label>
                  );
                })}
              </div>
              <span className="xs muted">
                {selectedPresets.length > 0
                  ? (isArabic
                      ? `سيتم دمج ${selectedPresets.length} قائمة (${Math.min(40, totalSelectedSteps)} خطوة) دون حذف القوائم المحفوظة.`
                      : `Bringing together ${selectedPresets.length} playlist${selectedPresets.length === 1 ? '' : 's'} (${Math.min(40, totalSelectedSteps)} steps). Saved playlists stay intact.`)
                  : (isArabic
                      ? 'اتركها فارغة لبدء جلسة بدون قائمة تشغيل.'
                      : 'Leave unchecked to start with an empty playlist.')}
              </span>
            </div>
          ) : null}

          <p className="xs muted" style={{ margin: 0 }}>
            {isArabic
              ? 'ينضم الطلاب مكتومي الصوت افتراضياً مع إمكانية رفع اليد للتحدث لمنع الصدى في المجموعات الكبيرة (10+).'
              : 'Students join muted by default and raise hands to speak so 10+ participant calls stay echo-free.'}
          </p>

          <div className="tutor-modal-footer">
            <button type="button" className="btn btn-outline" onClick={onClose} disabled={busy}>
              {copy.cancel}
            </button>
            <button type="submit" className="btn btn-primary" disabled={busy}>
              <Radio size={16} />
              <span>{busy ? '...' : copy.startLiveSession}</span>
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body,
  );
};

export const ConfirmDeleteModal: React.FC<{
  isArabic: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  busy?: boolean;
  testId?: string;
  onCancel: () => void;
  onConfirm: () => void | Promise<void>;
}> = ({
  isArabic,
  title,
  description,
  confirmLabel,
  busy = false,
  testId = 'confirm-delete-modal',
  onCancel,
  onConfirm,
}) => {
  const copy = getTutorCopy(isArabic);
  return createPortal(
    <div
      className="modal-root"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-delete-title"
      dir={isArabic ? 'rtl' : 'ltr'}
      data-testid={testId}
    >
      <div className="modal-card tutor-modal-card stack-md" style={{ maxWidth: 440 }}>
        <div className="row-between">
          <div className="row" style={{ gap: 10, alignItems: 'center' }}>
            <div
              style={{
                width: 40,
                height: 40,
                borderRadius: 12,
                background: 'var(--secondary-soft)',
                color: 'var(--secondary)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <Trash2 size={18} />
            </div>
            <h2 id="confirm-delete-title" className={`card-title ${isArabic ? 'arabic-text' : ''}`} style={{ margin: 0 }}>
              {title}
            </h2>
          </div>
          <button type="button" className="btn-icon" aria-label={copy.cancel} disabled={busy} onClick={onCancel}>
            <X size={18} />
          </button>
        </div>

        <p className="small muted" style={{ margin: 0, lineHeight: 1.6 }} dir="auto">
          {description}
        </p>

        <div className="tutor-modal-footer">
          <button type="button" className="btn btn-outline" disabled={busy} onClick={onCancel}>
            {copy.cancel}
          </button>
          <button
            type="button"
            className="btn"
            data-testid={`${testId}-confirm-btn`}
            disabled={busy}
            style={{
              background: 'var(--secondary)',
              color: '#FFFFFF',
              borderColor: 'var(--secondary)',
            }}
            onClick={() => void onConfirm()}
          >
            <Trash2 size={15} />
            <span>{busy ? (isArabic ? 'جارٍ الحذف...' : 'Removing...') : confirmLabel || copy.delete}</span>
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
};
