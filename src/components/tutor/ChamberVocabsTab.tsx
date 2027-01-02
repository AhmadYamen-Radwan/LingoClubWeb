import React, { useMemo, useState } from 'react';
import {
  ArrowRightLeft,
  BookOpen,
  Check,
  Download,
  Eye,
  EyeOff,
  Languages,
  ListPlus,
  Pencil,
  Plus,
  Search,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import type {
  TutorGamePack,
  TutorLesson,
  TutorPlaylistPreset,
  TutorQuiz,
  TutorRoleplay,
  TutorVocabItem,
} from '../../types/tutor';
import {
  MAX_LESSON_VOCAB,
  flattenLessonsVocab,
  mergeVocabIntoList,
  normalizeVocabItem,
  parseBulkVocabInput,
} from '../../utils/chamberVocabs';
import { getGamesForLesson, getQuizzesForLesson } from '../../utils/lessonPlaylistLinks';
import { exportLessonAsPdf } from '../../utils/lessonPdfExport';
import { saveChamberLesson } from '../../services/tutorChamberService';
import { ttsSpeaker } from '../../services/speechMedia';

function speakVocab(text: string): void {
  const clean = String(text || '').trim();
  if (!clean) return;
  const lang = /[\u0600-\u06FF]/.test(clean) ? 'ar-SA' : 'en-US';
  ttsSpeaker.speak(clean, { lang, rate: 0.92 });
}

function toSavePayload(lesson: TutorLesson, nextVocab: TutorVocabItem[], currentUid: string) {
  return {
    chamberId: lesson.chamberId,
    authorUid: lesson.authorUid || currentUid,
    lessonId: lesson.id,
    title: lesson.title,
    summary: lesson.summary,
    bodyEn: lesson.bodyEn,
    bodyAr: lesson.bodyAr,
    vocab: nextVocab,
    resourceUrl: lesson.resourceUrl,
    boardSnapshotJson: lesson.boardSnapshotJson || '',
    status: lesson.status,
    orderIndex: lesson.orderIndex,
  };
}

export const ChamberVocabsTab: React.FC<{
  chamberId: string;
  chamberTitle: string;
  currentUid: string;
  isManager: boolean;
  isArabic: boolean;
  lessons: TutorLesson[];
  quizzes?: TutorQuiz[];
  games?: TutorGamePack[];
  roleplays?: TutorRoleplay[];
  presets?: TutorPlaylistPreset[];
  onOpenLessons?: () => void;
  toast: (msg: string, kind?: 'info' | 'badge' | 'error') => void;
}> = ({
  chamberId,
  chamberTitle,
  currentUid,
  isManager,
  isArabic,
  lessons,
  quizzes = [],
  games = [],
  roleplays = [],
  presets = [],
  onOpenLessons,
  toast,
}) => {
  const [search, setSearch] = useState('');
  const [lessonFilter, setLessonFilter] = useState<string>('ALL');
  const [hideMeanings, setHideMeanings] = useState(false);
  const [revealedKeys, setRevealedKeys] = useState<Set<string>>(() => new Set());

  // Tutor add / bulk-add state
  const [addMode, setAddMode] = useState<'NONE' | 'SINGLE' | 'BULK'>('NONE');
  const [targetLessonId, setTargetLessonId] = useState<string>(() => lessons[0]?.id || '');
  const [newTerm, setNewTerm] = useState('');
  const [newMeaning, setNewMeaning] = useState('');
  const [newExample, setNewExample] = useState('');
  const [bulkText, setBulkText] = useState('');
  const [saving, setSaving] = useState(false);

  // Inline edit state
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [editTerm, setEditTerm] = useState('');
  const [editMeaning, setEditMeaning] = useState('');
  const [editExample, setEditExample] = useState('');
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const availableLessons = useMemo(
    () => (isManager ? lessons : lessons.filter((l) => l.status === 'PUBLISHED')),
    [lessons, isManager],
  );

  const effectiveTargetLessonId = useMemo(() => {
    if (targetLessonId && availableLessons.some((l) => l.id === targetLessonId)) return targetLessonId;
    if (lessonFilter !== 'ALL' && availableLessons.some((l) => l.id === lessonFilter)) return lessonFilter;
    return availableLessons[0]?.id || '';
  }, [targetLessonId, lessonFilter, availableLessons]);

  const allRows = useMemo(() => flattenLessonsVocab(availableLessons), [availableLessons]);

  const visibleRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allRows.filter((row) => {
      if (lessonFilter !== 'ALL' && row.lessonId !== lessonFilter) return false;
      if (!q) return true;
      return (
        row.item.term.toLowerCase().includes(q) ||
        row.item.meaningAr.toLowerCase().includes(q) ||
        (row.item.example || '').toLowerCase().includes(q) ||
        row.lessonTitle.toLowerCase().includes(q)
      );
    });
  }, [allRows, lessonFilter, search]);

  const selectedFilterLesson = useMemo(
    () => (lessonFilter !== 'ALL' ? availableLessons.find((l) => l.id === lessonFilter) || null : null),
    [availableLessons, lessonFilter],
  );

  const toggleReveal = (rowKey: string) => {
    setRevealedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(rowKey)) next.delete(rowKey);
      else next.add(rowKey);
      return next;
    });
  };

  const handleDownloadLessonPdf = (lesson: TutorLesson) => {
    const linkedQuizzes = getQuizzesForLesson(quizzes, lesson.id).filter(
      (qz) => isManager || qz.status === 'PUBLISHED',
    );
    const linkedGames = getGamesForLesson(games, lesson.id).filter(
      (gm) => isManager || gm.status === 'PUBLISHED',
    );
    const matchingPresets = presets.filter((p) => p.linkedLessonId === lesson.id);
    const result = exportLessonAsPdf({
      chamberTitle,
      lesson,
      quizzes: linkedQuizzes,
      games: linkedGames,
      roleplays: roleplays.filter((rp) => isManager || rp.status === 'PUBLISHED'),
      presets: matchingPresets,
      isArabic,
      includeAnswers: isManager,
    });
    toast(
      result === 'PRINT'
        ? isArabic
          ? 'اختر "حفظ كـ PDF" من نافذة الطباعة.'
          : 'Choose "Save as PDF" in the print dialog.'
        : isArabic
          ? 'تم تحميل ملف المراجعة الجاهز للطباعة.'
          : 'Downloaded printable review sheet.',
      'badge',
    );
  };

  const handleAddSingle = async (e: React.FormEvent) => {
    e.preventDefault();
    const lesson = availableLessons.find((l) => l.id === effectiveTargetLessonId);
    if (!lesson) {
      toast(isArabic ? 'اختر درساً لإضافة الكلمة إليه.' : 'Select a lesson first.', 'error');
      return;
    }
    const clean = normalizeVocabItem({ term: newTerm, meaningAr: newMeaning, example: newExample });
    if (!clean) return;

    const { merged, addedCount, skippedDuplicates, skippedOverflow } = mergeVocabIntoList(
      lesson.vocab || [],
      [clean],
    );
    if (skippedDuplicates > 0) {
      toast(isArabic ? 'هذه الكلمة موجودة بالفعل في هذا الدرس.' : 'This word is already in that lesson.', 'info');
      return;
    }
    if (skippedOverflow > 0 || addedCount === 0) {
      toast(
        isArabic
          ? `الحد الأقصى للمفردات في الدرس الواحد هو ${MAX_LESSON_VOCAB}.`
          : `Each lesson can hold up to ${MAX_LESSON_VOCAB} vocab items.`,
        'error',
      );
      return;
    }

    setSaving(true);
    try {
      await saveChamberLesson(toSavePayload({ ...lesson, chamberId }, merged, currentUid));
      setNewTerm('');
      setNewMeaning('');
      setNewExample('');
      toast(
        isArabic ? `تمت إضافة "${clean.term}" إلى ${lesson.title}.` : `Added "${clean.term}" to ${lesson.title}.`,
        'badge',
      );
    } catch {
      toast(isArabic ? 'تعذّر حفظ المفردة.' : 'Could not save vocabulary item.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleBulkAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const lesson = availableLessons.find((l) => l.id === effectiveTargetLessonId);
    if (!lesson) {
      toast(isArabic ? 'اختر درساً لإضافة الكلمات إليه.' : 'Select a lesson first.', 'error');
      return;
    }
    const parsed = parseBulkVocabInput(bulkText);
    if (parsed.length === 0) {
      toast(isArabic ? 'أدخل سطراً واحداً على الأقل.' : 'Enter at least one line to import.', 'info');
      return;
    }
    const { merged, addedCount, skippedDuplicates, skippedOverflow } = mergeVocabIntoList(
      lesson.vocab || [],
      parsed,
    );
    if (addedCount === 0) {
      toast(
        skippedOverflow > 0
          ? isArabic
            ? `وصل الدرس للحد الأقصى (${MAX_LESSON_VOCAB}).`
            : `Lesson reached the ${MAX_LESSON_VOCAB}-word limit.`
          : isArabic
            ? 'جميع الكلمات مضافة مسبقاً في هذا الدرس.'
            : 'All words already exist in that lesson.',
        'info',
      );
      return;
    }

    setSaving(true);
    try {
      await saveChamberLesson(toSavePayload({ ...lesson, chamberId }, merged, currentUid));
      setBulkText('');
      setAddMode('NONE');
      const notes: string[] = [];
      if (skippedDuplicates > 0) notes.push(isArabic ? `${skippedDuplicates} مكررة` : `${skippedDuplicates} duplicate`);
      if (skippedOverflow > 0) notes.push(isArabic ? `${skippedOverflow} فوق الحد` : `${skippedOverflow} over limit`);
      toast(
        isArabic
          ? `تمت إضافة ${addedCount} مفردة إلى ${lesson.title}${notes.length ? ` (${notes.join('، ')})` : ''}.`
          : `Added ${addedCount} vocab item${addedCount === 1 ? '' : 's'} to ${lesson.title}${notes.length ? ` (${notes.join(', ')})` : ''}.`,
        'badge',
      );
    } catch {
      toast(isArabic ? 'تعذّر استيراد المفردات.' : 'Could not import vocabulary.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const startEdit = (rowKey: string, item: TutorVocabItem) => {
    setEditingKey(rowKey);
    setEditTerm(item.term);
    setEditMeaning(item.meaningAr);
    setEditExample(item.example || '');
  };

  const handleSaveEdit = async (lesson: TutorLesson, vocabIndex: number, rowKey: string) => {
    const clean = normalizeVocabItem({ term: editTerm, meaningAr: editMeaning, example: editExample });
    if (!clean) return;
    const nextVocab = [...(lesson.vocab || [])];
    nextVocab[vocabIndex] = clean;
    setBusyKey(rowKey);
    try {
      await saveChamberLesson(toSavePayload({ ...lesson, chamberId }, nextVocab, currentUid));
      setEditingKey(null);
      toast(isArabic ? 'تم تحديث المفردة.' : 'Vocab item updated.', 'badge');
    } catch {
      toast(isArabic ? 'تعذّر تحديث المفردة.' : 'Could not update vocab item.', 'error');
    } finally {
      setBusyKey(null);
    }
  };

  const handleDelete = async (lesson: TutorLesson, vocabIndex: number, rowKey: string) => {
    const nextVocab = (lesson.vocab || []).filter((_, i) => i !== vocabIndex);
    setBusyKey(rowKey);
    try {
      await saveChamberLesson(toSavePayload({ ...lesson, chamberId }, nextVocab, currentUid));
      toast(isArabic ? 'تم حذف المفردة.' : 'Vocab item deleted.', 'info');
    } catch {
      toast(isArabic ? 'تعذّر حذف المفردة.' : 'Could not delete vocab item.', 'error');
    } finally {
      setBusyKey(null);
    }
  };

  const handleReassignLesson = async (
    sourceLesson: TutorLesson,
    vocabIndex: number,
    destLessonId: string,
    rowKey: string,
  ) => {
    if (!destLessonId || destLessonId === sourceLesson.id) return;
    const destLesson = availableLessons.find((l) => l.id === destLessonId);
    const item = sourceLesson.vocab?.[vocabIndex];
    if (!destLesson || !item) return;

    const { merged: destMerged, addedCount, skippedOverflow, skippedDuplicates } = mergeVocabIntoList(
      destLesson.vocab || [],
      [item],
    );
    if (skippedOverflow > 0) {
      toast(
        isArabic
          ? `درس "${destLesson.title}" ممتلئ (${MAX_LESSON_VOCAB} مفردة).`
          : `"${destLesson.title}" is full (${MAX_LESSON_VOCAB} items max).`,
        'error',
      );
      return;
    }

    const sourceNext = (sourceLesson.vocab || []).filter((_, i) => i !== vocabIndex);
    setBusyKey(rowKey);
    try {
      // Save destination first so we never drop a word if the write fails.
      if (addedCount > 0) {
        await saveChamberLesson(toSavePayload({ ...destLesson, chamberId }, destMerged, currentUid));
      }
      await saveChamberLesson(toSavePayload({ ...sourceLesson, chamberId }, sourceNext, currentUid));
      toast(
        skippedDuplicates > 0
          ? isArabic
            ? `الكلمة موجودة بالفعل في "${destLesson.title}"، تم حذف النسخة المكررة.`
            : `Already in "${destLesson.title}" — removed duplicate from "${sourceLesson.title}".`
          : isArabic
            ? `تم نقل "${item.term}" إلى "${destLesson.title}".`
            : `Moved "${item.term}" to "${destLesson.title}".`,
        'badge',
      );
    } catch {
      toast(isArabic ? 'تعذّر نقل المفردة.' : 'Could not reassign vocab item.', 'error');
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <div className="stack-md" data-testid="chamber-vocabs-tab">
      <div className="card stack-sm tutor-section-head">
        <div className="row-between" style={{ flexWrap: 'wrap', gap: 10 }}>
          <div className="stack-xs" style={{ gap: 2 }}>
            <h3 className="card-title" style={{ margin: 0 }}>
              {isArabic ? 'المفردات' : 'Vocabs'}
            </h3>
            <span className="xs muted">
              {isArabic
                ? `${allRows.length} مفردة عبر ${availableLessons.length} دروس`
                : `${allRows.length} vocab item${allRows.length === 1 ? '' : 's'} across ${availableLessons.length} lesson${availableLessons.length === 1 ? '' : 's'}`}
            </span>
          </div>

          <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
            {selectedFilterLesson ? (
              <button
                type="button"
                className="btn btn-outline"
                data-testid="vocab-download-lesson-pdf-btn"
                onClick={() => handleDownloadLessonPdf(selectedFilterLesson)}
              >
                <Download size={15} aria-hidden="true" />
                <span>{isArabic ? 'تحميل الدرس PDF' : 'Lesson PDF'}</span>
              </button>
            ) : null}

            {isManager && availableLessons.length > 0 ? (
              <>
                <button
                  type="button"
                  className={addMode === 'BULK' ? 'btn btn-primary' : 'btn btn-outline'}
                  data-testid="vocab-bulk-toggle-btn"
                  onClick={() => setAddMode((m) => (m === 'BULK' ? 'NONE' : 'BULK'))}
                >
                  <ListPlus size={15} aria-hidden="true" />
                  <span>{isArabic ? 'إضافة جماعية' : 'Bulk Add'}</span>
                </button>
                <button
                  type="button"
                  className={addMode === 'SINGLE' ? 'btn btn-primary' : 'btn btn-outline'}
                  data-testid="vocab-add-toggle-btn"
                  onClick={() => setAddMode((m) => (m === 'SINGLE' ? 'NONE' : 'SINGLE'))}
                >
                  <Plus size={15} aria-hidden="true" />
                  <span>{isArabic ? 'إضافة مفردة' : 'Add Word'}</span>
                </button>
              </>
            ) : null}
          </div>
        </div>

        {availableLessons.length > 0 ? (
          <div className="row" style={{ gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <div style={{ position: 'relative', flex: '1 1 200px', minWidth: 160 }}>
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
                data-testid="vocab-search-input"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={isArabic ? 'ابحث في الكلمات أو المعاني...' : 'Search terms, meanings, or lessons...'}
                style={{ paddingInlineStart: 36, minHeight: 44 }}
              />
            </div>

            <select
              className="field"
              data-testid="vocab-lesson-filter"
              value={lessonFilter}
              aria-label={isArabic ? 'تصفية حسب الدرس' : 'Filter by lesson'}
              onChange={(e) => setLessonFilter(e.target.value)}
              style={{ flex: '0 1 220px', minHeight: 44 }}
            >
              <option value="ALL">
                {isArabic ? `كل الدروس (${allRows.length})` : `All Lessons (${allRows.length})`}
              </option>
              {availableLessons.map((lesson) => (
                <option key={lesson.id} value={lesson.id}>
                  {lesson.title} ({(lesson.vocab || []).length})
                </option>
              ))}
            </select>

            <button
              type="button"
              className={hideMeanings ? 'btn btn-primary' : 'btn btn-outline'}
              data-testid="vocab-self-check-toggle"
              style={{ minHeight: 44 }}
              onClick={() => {
                setHideMeanings((v) => !v);
                setRevealedKeys(new Set());
              }}
            >
              {hideMeanings ? <Eye size={15} /> : <EyeOff size={15} />}
              <span>
                {hideMeanings
                  ? isArabic
                    ? 'إظهار المعاني'
                    : 'Show Meanings'
                  : isArabic
                    ? 'اختبار ذاتي'
                    : 'Self-Check'}
              </span>
            </button>
          </div>
        ) : null}
      </div>

      {isManager && addMode === 'SINGLE' && availableLessons.length > 0 ? (
        <form className="card stack-sm" onSubmit={handleAddSingle} data-testid="vocab-single-form">
          <div className="row-between">
            <strong className="small">{isArabic ? 'إضافة مفردة وتعيينها لدرس' : 'Add & Assign Vocab to Lesson'}</strong>
            <button type="button" className="btn-icon" aria-label={isArabic ? 'إغلاق' : 'Close'} onClick={() => setAddMode('NONE')}>
              <X size={16} />
            </button>
          </div>
          <label className="stack-xs">
            <span className="xs strong">{isArabic ? 'الدرس المستهدف' : 'Assign to Lesson'}</span>
            <select
              className="field"
              data-testid="vocab-target-lesson-select"
              value={effectiveTargetLessonId}
              onChange={(e) => setTargetLessonId(e.target.value)}
              required
            >
              {availableLessons.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.title} ({(l.vocab || []).length}/{MAX_LESSON_VOCAB})
                </option>
              ))}
            </select>
          </label>
          <div className="grid-2" style={{ gap: 8 }}>
            <input
              className="field"
              dir="auto"
              data-testid="vocab-term-input"
              placeholder={isArabic ? 'الكلمة أو العبارة' : 'Word or phrase'}
              value={newTerm}
              maxLength={60}
              onChange={(e) => setNewTerm(e.target.value)}
              required
            />
            <input
              className="field arabic-text"
              dir="rtl"
              data-testid="vocab-meaning-input"
              placeholder="المعنى بالعربية"
              value={newMeaning}
              maxLength={80}
              onChange={(e) => setNewMeaning(e.target.value)}
            />
          </div>
          <input
            className="field"
            dir="auto"
            data-testid="vocab-example-input"
            placeholder={isArabic ? 'مثال في جملة (اختياري)' : 'Example sentence (optional)'}
            value={newExample}
            maxLength={180}
            onChange={(e) => setNewExample(e.target.value)}
          />
          <div className="row" style={{ gap: 8, justifyContent: 'flex-end' }}>
            <button type="button" className="btn btn-outline" onClick={() => setAddMode('NONE')} disabled={saving}>
              {isArabic ? 'إلغاء' : 'Cancel'}
            </button>
            <button type="submit" className="btn btn-primary" data-testid="vocab-save-btn" disabled={saving || !newTerm.trim()}>
              <Plus size={15} />
              <span>{saving ? '...' : isArabic ? 'حفظ وتعيين' : 'Save & Assign'}</span>
            </button>
          </div>
        </form>
      ) : null}

      {isManager && addMode === 'BULK' && availableLessons.length > 0 ? (
        <form className="card stack-sm" onSubmit={handleBulkAdd} data-testid="vocab-bulk-form">
          <div className="row-between">
            <strong className="small">{isArabic ? 'إضافة جماعية وتعيين لدرس' : 'Bulk Add & Assign to Lesson'}</strong>
            <button type="button" className="btn-icon" aria-label={isArabic ? 'إغلاق' : 'Close'} onClick={() => setAddMode('NONE')}>
              <X size={16} />
            </button>
          </div>
          <label className="stack-xs">
            <span className="xs strong">{isArabic ? 'الدرس المستهدف' : 'Assign to Lesson'}</span>
            <select
              className="field"
              value={effectiveTargetLessonId}
              onChange={(e) => setTargetLessonId(e.target.value)}
              required
            >
              {availableLessons.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.title} ({(l.vocab || []).length}/{MAX_LESSON_VOCAB})
                </option>
              ))}
            </select>
          </label>
          <p className="xs muted" style={{ margin: 0 }}>
            {isArabic
              ? 'اكتب سطراً لكل مفردة بالصيغة: الكلمة | المعنى بالعربية | مثال (اختياري)'
              : 'One word per line: term | Arabic meaning | example sentence (optional)'}
          </p>
          <textarea
            className="field"
            dir="auto"
            rows={5}
            data-testid="vocab-bulk-textarea"
            placeholder={'serendipity | صدفة سعيدة | Finding this café was pure serendipity.\nresilient | مرن | She stayed resilient during tough times.'}
            value={bulkText}
            onChange={(e) => setBulkText(e.target.value)}
          />
          <div className="row" style={{ gap: 8, justifyContent: 'flex-end' }}>
            <button type="button" className="btn btn-outline" onClick={() => setAddMode('NONE')} disabled={saving}>
              {isArabic ? 'إلغاء' : 'Cancel'}
            </button>
            <button type="submit" className="btn btn-primary" data-testid="vocab-bulk-submit-btn" disabled={saving || !bulkText.trim()}>
              <ListPlus size={15} />
              <span>{saving ? '...' : isArabic ? 'استيراد وتعيين' : 'Import & Assign'}</span>
            </button>
          </div>
        </form>
      ) : null}

      {availableLessons.length === 0 ? (
        <div className="card tutor-empty-card" data-testid="vocab-no-lessons-state">
          <Languages size={34} style={{ color: 'var(--primary)' }} aria-hidden="true" />
          <div className="stack-xs" style={{ gap: 4, maxWidth: 420 }}>
            <strong className="small">{isArabic ? 'لا توجد دروس بعد' : 'No lessons yet'}</strong>
            <p className="xs muted" style={{ margin: 0, lineHeight: 1.6 }}>
              {isManager
                ? isArabic
                  ? 'أنشئ درساً أولاً من تبويب الدروس ثم أضف المفردات وعيّنها له هنا.'
                  : 'Create a lesson first in the Lessons tab, then add and assign vocab items here.'
                : isArabic
                  ? 'سيضيف معلمك الدروس والمفردات هنا قريباً.'
                  : 'Your tutor will publish lessons and vocabulary here soon.'}
            </p>
          </div>
          {onOpenLessons ? (
            <button type="button" className="btn btn-primary" onClick={onOpenLessons}>
              <BookOpen size={15} />
              <span>{isArabic ? 'فتح الدروس' : 'Go to Lessons'}</span>
            </button>
          ) : null}
        </div>
      ) : visibleRows.length === 0 ? (
        <div className="card tutor-empty-card" style={{ padding: 24 }}>
          <Languages size={26} style={{ color: 'var(--muted)' }} aria-hidden="true" />
          <p className="small muted" style={{ margin: 0 }}>
            {allRows.length === 0
              ? isArabic
                ? 'لا توجد مفردات مضافة بعد.'
                : 'No vocabulary items added yet.'
              : isArabic
                ? 'لا توجد مفردات مطابقة للبحث.'
                : 'No vocab items match your search.'}
          </p>
          {isManager && allRows.length === 0 ? (
            <button type="button" className="btn btn-primary" onClick={() => setAddMode('SINGLE')}>
              <Plus size={15} />
              <span>{isArabic ? 'إضافة أول مفردة' : 'Add First Word'}</span>
            </button>
          ) : null}
        </div>
      ) : (
        <div className="grid-2" style={{ gap: 10 }}>
          {visibleRows.map((row) => {
            const lesson = availableLessons.find((l) => l.id === row.lessonId);
            if (!lesson) return null;
            const rowKey = `${row.lessonId}__${row.vocabIndex}__${row.item.term}`;
            const isEditing = editingKey === rowKey;
            const isBusy = busyKey === rowKey;
            const isHidden = hideMeanings && !revealedKeys.has(rowKey);

            return (
              <div
                key={rowKey}
                className="card stack-xs"
                style={{ padding: 14, opacity: isBusy ? 0.6 : 1, gap: 8 }}
                data-testid={`vocab-row-card-${row.lessonId}-${row.vocabIndex}`}
              >
                {isEditing ? (
                  <div className="stack-xs">
                    <input
                      className="field"
                      dir="auto"
                      value={editTerm}
                      maxLength={60}
                      onChange={(e) => setEditTerm(e.target.value)}
                      placeholder={isArabic ? 'الكلمة' : 'Term'}
                    />
                    <input
                      className="field arabic-text"
                      dir="rtl"
                      value={editMeaning}
                      maxLength={80}
                      onChange={(e) => setEditMeaning(e.target.value)}
                      placeholder="المعنى بالعربية"
                    />
                    <input
                      className="field"
                      dir="auto"
                      value={editExample}
                      maxLength={180}
                      onChange={(e) => setEditExample(e.target.value)}
                      placeholder={isArabic ? 'مثال (اختياري)' : 'Example (optional)'}
                    />
                    <div className="row" style={{ gap: 6, justifyContent: 'flex-end' }}>
                      <button type="button" className="btn btn-outline" onClick={() => setEditingKey(null)}>
                        <X size={14} />
                        <span>{isArabic ? 'إلغاء' : 'Cancel'}</span>
                      </button>
                      <button
                        type="button"
                        className="btn btn-primary"
                        disabled={!editTerm.trim() || isBusy}
                        onClick={() => void handleSaveEdit(lesson, row.vocabIndex, rowKey)}
                      >
                        <Check size={14} />
                        <span>{isArabic ? 'حفظ' : 'Save'}</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="row-between" style={{ gap: 8, alignItems: 'flex-start' }}>
                      <div className="stack-xs" style={{ gap: 2, minWidth: 0 }}>
                        <strong dir="auto" style={{ fontSize: '1.02rem', overflowWrap: 'anywhere' }}>
                          {row.item.term}
                        </strong>
                        <span className="tutor-meta-chip" style={{ alignSelf: 'flex-start' }}>
                          <BookOpen size={11} aria-hidden="true" />
                          <bdi dir="auto">{row.lessonTitle}</bdi>
                        </span>
                      </div>

                      <div className="row" style={{ gap: 2, flexShrink: 0 }}>
                        <button
                          type="button"
                          className="btn-icon"
                          aria-label={`${isArabic ? 'نطق' : 'Pronounce'} ${row.item.term}`}
                          onClick={() => speakVocab(row.item.term)}
                        >
                          <Volume2 size={16} />
                        </button>
                        {isManager ? (
                          <>
                            <button
                              type="button"
                              className="btn-icon"
                              aria-label={isArabic ? 'تعديل' : 'Edit'}
                              disabled={isBusy}
                              onClick={() => startEdit(rowKey, row.item)}
                            >
                              <Pencil size={15} />
                            </button>
                            <button
                              type="button"
                              className="btn-icon"
                              aria-label={isArabic ? 'حذف' : 'Delete'}
                              style={{ color: 'var(--secondary)' }}
                              disabled={isBusy}
                              onClick={() => void handleDelete(lesson, row.vocabIndex, rowKey)}
                            >
                              <Trash2 size={15} />
                            </button>
                          </>
                        ) : null}
                      </div>
                    </div>

                    {row.item.meaningAr ? (
                      isHidden ? (
                        <button
                          type="button"
                          className="btn btn-outline"
                          style={{ minHeight: 40, fontSize: 13, alignSelf: 'flex-start' }}
                          onClick={() => toggleReveal(rowKey)}
                        >
                          <Eye size={14} />
                          <span>{isArabic ? 'إظهار المعنى' : 'Reveal meaning'}</span>
                        </button>
                      ) : (
                        <span
                          className="small strong arabic-text"
                          dir="rtl"
                          style={{ color: 'var(--primary)', cursor: hideMeanings ? 'pointer' : 'default' }}
                          onClick={() => {
                            if (hideMeanings) toggleReveal(rowKey);
                          }}
                        >
                          {row.item.meaningAr}
                        </span>
                      )
                    ) : null}

                    {row.item.example && !isHidden ? (
                      <p className="xs muted" style={{ margin: 0, fontStyle: 'italic', lineHeight: 1.5 }} dir="auto">
                        {row.item.example}
                      </p>
                    ) : null}

                    {isManager && availableLessons.length > 1 ? (
                      <label className="row" style={{ gap: 6, alignItems: 'center', marginTop: 4 }}>
                        <ArrowRightLeft size={13} style={{ color: 'var(--muted)', flexShrink: 0 }} aria-hidden="true" />
                        <span className="xs muted" style={{ whiteSpace: 'nowrap' }}>
                          {isArabic ? 'الدرس:' : 'Lesson:'}
                        </span>
                        <select
                          className="field"
                          aria-label={isArabic ? 'نقل إلى درس آخر' : 'Assign to another lesson'}
                          value={row.lessonId}
                          disabled={isBusy}
                          onChange={(e) => void handleReassignLesson(lesson, row.vocabIndex, e.target.value, rowKey)}
                          style={{ minHeight: 40, fontSize: 13, padding: '4px 8px', flex: 1 }}
                        >
                          {availableLessons.map((l) => (
                            <option key={l.id} value={l.id}>
                              {l.title}
                            </option>
                          ))}
                        </select>
                      </label>
                    ) : null}
                  </>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
