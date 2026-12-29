import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { BookOpen, CheckCircle2, ExternalLink, Pencil, Plus, Trash2, Volume2, X } from 'lucide-react';
import type { TutorContentStatus, TutorLesson, TutorVocabItem } from '../../types/tutor';
import { parseBoardSnapshot, sanitizeLessonResourceUrl } from '../../utils/tutorChamber';
import {
  deleteChamberLesson,
  saveChamberLesson,
  toggleLessonCompleted,
} from '../../services/tutorChamberService';
import { WhiteboardCanvas } from './WhiteboardCanvas';
import { getTutorCopy } from './tutorCopy';

function speakWord(text: string): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = /[\u0600-\u06FF]/.test(text) ? 'ar-SA' : 'en-US';
    utter.rate = 0.92;
    window.speechSynthesis.speak(utter);
  } catch {
    // ignore speech synthesis failures
  }
}

export const ChamberLessonsTab: React.FC<{
  chamberId: string;
  currentUid: string;
  displayName: string;
  isManager: boolean;
  isArabic: boolean;
  lessons: TutorLesson[];
  completedLessonIds: string[];
  toast: (msg: string, kind?: 'info' | 'badge' | 'error') => void;
}> = ({ chamberId, currentUid, displayName, isManager, isArabic, lessons, completedLessonIds, toast }) => {
  const copy = getTutorCopy(isArabic);
  const [selectedLesson, setSelectedLesson] = useState<TutorLesson | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingLesson, setEditingLesson] = useState<TutorLesson | null>(null);

  const openNew = () => {
    setEditingLesson(null);
    setEditorOpen(true);
  };

  const openEdit = (lesson: TutorLesson) => {
    setEditingLesson(lesson);
    setEditorOpen(true);
  };

  const handleDelete = async (lesson: TutorLesson) => {
    await deleteChamberLesson(chamberId, lesson.id);
    if (selectedLesson?.id === lesson.id) setSelectedLesson(null);
    toast(isArabic ? 'تم حذف الدرس.' : 'Lesson removed.', 'info');
  };

  const handleToggleComplete = async (lesson: TutorLesson) => {
    const next = await toggleLessonCompleted({
      chamberId,
      memberUid: currentUid,
      displayName,
      currentCompletedIds: completedLessonIds,
      lessonId: lesson.id,
    });
    const marked = next.includes(lesson.id);
    toast(
      marked
        ? isArabic ? 'تم تسجيل إكمال الدرس!' : 'Marked lesson as completed!'
        : isArabic ? 'تم إلغاء علامة الإكمال.' : 'Removed completed mark.',
      'badge',
    );
  };

  return (
    <div className="stack-md">
      <div className="row-between" style={{ flexWrap: 'wrap', gap: 10 }}>
        <div>
          <h3 className="card-title" style={{ margin: 0 }}>{copy.tabs.lessons}</h3>
          <span className="xs muted">
            {lessons.length} {isArabic ? 'دروس' : lessons.length === 1 ? 'lesson' : 'lessons'}
          </span>
        </div>
        {isManager ? (
          <button type="button" className="btn btn-primary" onClick={openNew}>
            <Plus size={16} />
            <span>{copy.addLesson}</span>
          </button>
        ) : null}
      </div>

      {lessons.length === 0 ? (
        <div className="card stack-sm" style={{ textAlign: 'center', padding: 28 }}>
          <BookOpen size={28} style={{ margin: '0 auto', color: 'var(--muted)' }} />
          <p className="small muted" style={{ margin: 0 }}>{copy.noLessons}</p>
        </div>
      ) : (
        <div className="stack-sm">
          {lessons.map((lesson, idx) => {
            const isDone = completedLessonIds.includes(lesson.id);
            const hasBoard = parseBoardSnapshot(lesson.boardSnapshotJson).length > 0;
            return (
              <div
                key={lesson.id}
                className="card row-between"
                style={{ gap: 12, flexWrap: 'wrap', alignItems: 'center' }}
              >
                <div className="stack-xs" style={{ flex: 1, minWidth: 200, gap: 3 }}>
                  <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
                    <span className="xs muted mono tabular-nums">#{idx + 1}</span>
                    <button
                      type="button"
                      className="btn-link"
                      style={{ fontWeight: 800, fontSize: '1rem', textAlign: 'start', background: 'none', border: 'none', padding: 0, cursor: 'pointer', color: 'var(--ink)' }}
                      onClick={() => setSelectedLesson(lesson)}
                    >
                      <bdi dir="auto">{lesson.title}</bdi>
                    </button>
                  </div>
                  <span className="xs muted">
                    {lesson.status === 'DRAFT' ? copy.draft : copy.published}
                    {lesson.vocab.length > 0 ? ` · ${lesson.vocab.length} ${isArabic ? 'مفردات' : 'vocab'}` : ''}
                    {hasBoard ? ` · ${isArabic ? 'مع لقطة سبورة' : 'Board attached'}` : ''}
                    {isDone ? ` · ${copy.completed}` : ''}
                  </span>
                  {lesson.summary ? (
                    <p className="small muted" style={{ margin: '2px 0 0' }} dir="auto">{lesson.summary}</p>
                  ) : null}
                </div>

                <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                  <button type="button" className="btn btn-outline" onClick={() => setSelectedLesson(lesson)}>
                    {isArabic ? 'فتح' : 'Read'}
                  </button>
                  {!isManager ? (
                    <button
                      type="button"
                      className={isDone ? 'btn btn-outline' : 'btn btn-primary'}
                      onClick={() => void handleToggleComplete(lesson)}
                    >
                      <CheckCircle2 size={15} />
                      <span>{isDone ? copy.completed : copy.markComplete}</span>
                    </button>
                  ) : (
                    <>
                      <button type="button" className="btn-icon" aria-label={copy.edit} onClick={() => openEdit(lesson)}>
                        <Pencil size={16} />
                      </button>
                      <button
                        type="button"
                        className="btn-icon"
                        aria-label={copy.delete}
                        style={{ color: 'var(--secondary)' }}
                        onClick={() => void handleDelete(lesson)}
                      >
                        <Trash2 size={16} />
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {selectedLesson ? (
        <LessonReaderModal
          lesson={selectedLesson}
          isArabic={isArabic}
          isDone={completedLessonIds.includes(selectedLesson.id)}
          isManager={isManager}
          onClose={() => setSelectedLesson(null)}
          onToggleComplete={() => void handleToggleComplete(selectedLesson)}
        />
      ) : null}

      {editorOpen ? (
        <LessonEditorModal
          chamberId={chamberId}
          authorUid={currentUid}
          initialLesson={editingLesson}
          nextOrderIndex={lessons.length}
          isArabic={isArabic}
          onClose={() => setEditorOpen(false)}
          onSaved={() => {
            setEditorOpen(false);
            toast(isArabic ? 'تم حفظ الدرس بنجاح!' : 'Lesson saved!', 'badge');
          }}
        />
      ) : null}
    </div>
  );
};

const LessonReaderModal: React.FC<{
  lesson: TutorLesson;
  isArabic: boolean;
  isDone: boolean;
  isManager: boolean;
  onClose: () => void;
  onToggleComplete: () => void;
}> = ({ lesson, isArabic, isDone, isManager, onClose, onToggleComplete }) => {
  const copy = getTutorCopy(isArabic);
  const safeUrl = sanitizeLessonResourceUrl(lesson.resourceUrl);
  const boardStrokes = parseBoardSnapshot(lesson.boardSnapshotJson);

  return createPortal(
    <div className="modal-root" role="dialog" aria-modal="true" aria-labelledby="lesson-reader-title" dir={isArabic ? 'rtl' : 'ltr'}>
      <div className="modal-card stack-md" style={{ maxWidth: 740, width: '100%', maxHeight: '88vh', overflowY: 'auto' }}>
        <div className="row-between">
          <div className="stack-xs" style={{ gap: 2 }}>
            <h2 id="lesson-reader-title" className="card-title" style={{ margin: 0 }} dir="auto">{lesson.title}</h2>
            <span className="xs muted">{lesson.status === 'DRAFT' ? copy.draft : copy.published}</span>
          </div>
          <button type="button" className="btn-icon" aria-label={copy.cancel} onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        {lesson.bodyEn ? (
          <div className="stack-xs" dir="ltr">
            <span className="xs muted strong">English Notes</span>
            <p className="small" style={{ whiteSpace: 'pre-wrap', margin: 0, lineHeight: 1.65 }}>{lesson.bodyEn}</p>
          </div>
        ) : null}

        {lesson.bodyAr ? (
          <div className="stack-xs arabic-text" dir="rtl">
            <span className="xs muted strong">الشرح بالعربية</span>
            <p className="small" style={{ whiteSpace: 'pre-wrap', margin: 0, lineHeight: 1.75 }}>{lesson.bodyAr}</p>
          </div>
        ) : null}

        {lesson.vocab.length > 0 ? (
          <div className="stack-xs">
            <span className="small strong">{isArabic ? 'المفردات الأساسية' : 'Key Vocabulary'}</span>
            <div className="stack-xs">
              {lesson.vocab.map((v, i) => (
                <div
                  key={`${v.term}_${i}`}
                  className="row-between"
                  style={{ padding: '8px 12px', borderRadius: 12, border: '1px solid var(--outline)', gap: 8 }}
                >
                  <div className="stack-xs" style={{ gap: 2 }}>
                    <strong dir="ltr">{v.term}</strong>
                    {v.meaningAr ? <span className="xs muted arabic-text" dir="rtl">{v.meaningAr}</span> : null}
                    {v.example ? <span className="xs muted" dir="auto">{v.example}</span> : null}
                  </div>
                  <button
                    type="button"
                    className="btn-icon"
                    aria-label={`${isArabic ? 'نطق' : 'Pronounce'} ${v.term}`}
                    onClick={() => speakWord(v.term)}
                  >
                    <Volume2 size={16} />
                  </button>
                </div>
              ))}
            </div>
          </div>
        ) : null}

        {boardStrokes.length > 0 ? (
          <div className="stack-xs">
            <span className="small strong">{isArabic ? 'لقطة السبورة المحفوظة' : 'Saved Whiteboard Snapshot'}</span>
            <WhiteboardCanvas
              strokes={boardStrokes}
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
          </div>
        ) : null}

        {safeUrl ? (
          <a
            href={safeUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="btn btn-outline"
            style={{ alignSelf: 'flex-start' }}
          >
            <ExternalLink size={15} />
            <span>{isArabic ? 'فتح المصدر الخارجي' : 'Open External Resource'}</span>
          </a>
        ) : null}

        <div className="row-end" style={{ gap: 8 }}>
          {!isManager ? (
            <button type="button" className={isDone ? 'btn btn-outline' : 'btn btn-primary'} onClick={onToggleComplete}>
              <CheckCircle2 size={16} />
              <span>{isDone ? copy.completed : copy.markComplete}</span>
            </button>
          ) : null}
          <button type="button" className="btn btn-outline" onClick={onClose}>
            {isArabic ? 'إغلاق' : 'Close'}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
};

const LessonEditorModal: React.FC<{
  chamberId: string;
  authorUid: string;
  initialLesson: TutorLesson | null;
  nextOrderIndex: number;
  isArabic: boolean;
  onClose: () => void;
  onSaved: () => void;
}> = ({ chamberId, authorUid, initialLesson, nextOrderIndex, isArabic, onClose, onSaved }) => {
  const copy = getTutorCopy(isArabic);
  const [title, setTitle] = useState(initialLesson?.title || '');
  const [summary, setSummary] = useState(initialLesson?.summary || '');
  const [bodyEn, setBodyEn] = useState(initialLesson?.bodyEn || '');
  const [bodyAr, setBodyAr] = useState(initialLesson?.bodyAr || '');
  const [resourceUrl, setResourceUrl] = useState(initialLesson?.resourceUrl || '');
  const [status, setStatus] = useState<TutorContentStatus>(initialLesson?.status || 'PUBLISHED');
  const [vocab, setVocab] = useState<TutorVocabItem[]>(initialLesson?.vocab || []);
  const [saving, setSaving] = useState(false);

  const addVocabRow = () => {
    if (vocab.length >= 40) return;
    setVocab((prev) => [...prev, { term: '', meaningAr: '', example: '' }]);
  };

  const updateVocab = (idx: number, patch: Partial<TutorVocabItem>) => {
    setVocab((prev) => prev.map((row, i) => (i === idx ? { ...row, ...patch } : row)));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setSaving(true);
    try {
      await saveChamberLesson({
        chamberId,
        authorUid,
        lessonId: initialLesson?.id,
        title,
        summary,
        bodyEn,
        bodyAr,
        vocab,
        resourceUrl,
        boardSnapshotJson: initialLesson?.boardSnapshotJson || '',
        status,
        orderIndex: initialLesson?.orderIndex ?? nextOrderIndex,
      });
      onSaved();
    } finally {
      setSaving(false);
    }
  };

  return createPortal(
    <div className="modal-root" role="dialog" aria-modal="true" aria-labelledby="lesson-editor-title" dir={isArabic ? 'rtl' : 'ltr'}>
      <div className="modal-card stack-md" style={{ maxWidth: 680, width: '100%', maxHeight: '90vh', overflowY: 'auto' }}>
        <div className="row-between">
          <h2 id="lesson-editor-title" className="card-title" style={{ margin: 0 }}>
            {initialLesson ? copy.edit : copy.addLesson}
          </h2>
          <button type="button" className="btn-icon" aria-label={copy.cancel} onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="stack-sm">
          <label className="stack-xs">
            <span className="small strong">{isArabic ? 'عنوان الدرس' : 'Lesson Title'}</span>
            <input className="field" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={100} required />
          </label>

          <label className="stack-xs">
            <span className="small strong">{isArabic ? 'ملخص سريع' : 'Short Summary'}</span>
            <input className="field" value={summary} onChange={(e) => setSummary(e.target.value)} maxLength={300} />
          </label>

          <div className="grid-2" style={{ gap: 10 }}>
            <label className="stack-xs" dir="ltr">
              <span className="small strong">English Explanation</span>
              <textarea className="field" rows={4} value={bodyEn} onChange={(e) => setBodyEn(e.target.value)} maxLength={8000} />
            </label>
            <label className="stack-xs arabic-text" dir="rtl">
              <span className="small strong">الشرح بالعربية</span>
              <textarea className="field" rows={4} value={bodyAr} onChange={(e) => setBodyAr(e.target.value)} maxLength={8000} />
            </label>
          </div>

          <div className="stack-xs">
            <div className="row-between">
              <span className="small strong">{isArabic ? 'قائمة المفردات' : 'Vocabulary List'}</span>
              <button type="button" className="btn btn-outline" onClick={addVocabRow}>
                <Plus size={14} />
                <span>{isArabic ? 'إضافة كلمة' : 'Add Word'}</span>
              </button>
            </div>
            {vocab.map((row, idx) => (
              <div key={idx} className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                <input
                  className="field"
                  dir="ltr"
                  placeholder="English word"
                  value={row.term}
                  maxLength={60}
                  onChange={(e) => updateVocab(idx, { term: e.target.value })}
                  style={{ flex: '1 1 130px' }}
                />
                <input
                  className="field arabic-text"
                  dir="rtl"
                  placeholder="المعنى بالعربية"
                  value={row.meaningAr}
                  maxLength={80}
                  onChange={(e) => updateVocab(idx, { meaningAr: e.target.value })}
                  style={{ flex: '1 1 130px' }}
                />
                <button
                  type="button"
                  className="btn-icon"
                  aria-label={copy.delete}
                  onClick={() => setVocab((prev) => prev.filter((_, i) => i !== idx))}
                >
                  <Trash2 size={15} />
                </button>
              </div>
            ))}
          </div>

          <div className="grid-2" style={{ gap: 10 }}>
            <label className="stack-xs">
              <span className="small strong">{isArabic ? 'رابط مصدر (https://)' : 'Resource URL (optional)'}</span>
              <input className="field" dir="ltr" type="url" value={resourceUrl} onChange={(e) => setResourceUrl(e.target.value)} placeholder="https://..." />
            </label>
            <label className="stack-xs">
              <span className="small strong">{isArabic ? 'الحالة' : 'Status'}</span>
              <select className="field" value={status} onChange={(e) => setStatus(e.target.value as TutorContentStatus)}>
                <option value="PUBLISHED">{copy.published}</option>
                <option value="DRAFT">{copy.draft}</option>
              </select>
            </label>
          </div>

          <div className="row-end" style={{ gap: 8, marginTop: 6 }}>
            <button type="button" className="btn btn-outline" onClick={onClose} disabled={saving}>{copy.cancel}</button>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? '...' : copy.save}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body,
  );
};
