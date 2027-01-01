import React, { Suspense, lazy, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowDown,
  ArrowUp,
  BookOpen,
  Captions,
  CheckSquare,
  Copy,
  Eye,
  EyeOff,
  FileJson,
  FileText,
  Gamepad2,
  Image as ImageIcon,
  Layers,
  ListChecks,
  ListMusic,
  Mic,
  Pencil,
  Play,
  Plus,
  Presentation,
  Radio,
  Search,
  Square,
  Theater,
  Trash2,
  X,
} from 'lucide-react';
import type {
  ClassroomPlaylistAttachment,
  ClassroomPlaylistItem,
  ClassroomPlaylistItemKind,
  ClassroomPlaylistSlide,
  ClassroomPlaylistStepTag,
  ClassroomSpeakingAccess,
  TutorGamePack,
  TutorLesson,
  TutorPlaylistPreset,
  TutorQuiz,
  TutorRoleplay,
} from '../../types/tutor';
import {
  MAX_PLAYLIST_BODY_LENGTH,
  MAX_PLAYLIST_ITEMS,
  MAX_PLAYLIST_SPEAKER_LENGTH,
  MAX_PLAYLIST_TITLE_LENGTH,
  moveItemInArray,
  sanitizeMediaUrl,
  sanitizePlaylistAttachments,
  sanitizePlaylistItemId,
  sanitizePlaylistSlides,
} from '../../utils/classroomPlaylist';
import {
  PLAYLIST_STEP_ORDER,
  buildCombinedPresetTitle,
  buildPlaylistFromLesson,
  getGamesForLesson,
  getQuizzesForLesson,
  getStepTagMeta,
  inferStepTagFromKind,
  mergePlaylistPresets,
} from '../../utils/lessonPlaylistLinks';
import {
  deleteChamberPlaylistPreset,
  saveChamberPlaylistPreset,
} from '../../services/tutorChamberService';
import { formatTutorChamberError } from '../../utils/tutorChamber';
import { ConfirmDeleteModal } from './ChamberModals';
import { PlaylistSlideAndAttachmentBuilder } from './PlaylistSlideAndAttachmentBuilder';

const TutorPackIOModal = lazy(() =>
  import('./TutorPackIOModal').then((m) => ({ default: m.TutorPackIOModal })),
);

function kindMeta(kind: ClassroomPlaylistItemKind, isArabic: boolean) {
  switch (kind) {
    case 'TRANSCRIPT':
      return { label: isArabic ? 'نص صوتي' : 'Transcript', Icon: Captions };
    case 'QUIZ':
      return { label: isArabic ? 'اختبار' : 'Quiz', Icon: ListChecks };
    case 'SPEAKING':
      return { label: isArabic ? 'تحدث' : 'Speaking', Icon: Mic };
    case 'ROLEPLAY':
      return { label: isArabic ? 'تمثيل أدوار' : 'Roleplay', Icon: Theater };
    case 'GAME':
      return { label: isArabic ? 'لعبة' : 'Game', Icon: Gamepad2 };
    case 'SLIDES':
      return { label: isArabic ? 'شرائح' : 'Slides', Icon: Presentation };
    case 'MEDIA':
      return { label: isArabic ? 'وسائط / ملف' : 'Media', Icon: ImageIcon };
    default:
      return { label: isArabic ? 'ملاحظة' : 'Note', Icon: FileText };
  }
}

interface ItemDraft {
  id?: string;
  kind: ClassroomPlaylistItemKind;
  title: string;
  speaker: string;
  body: string;
  refId: string;
  lessonId: string;
  stepTag: ClassroomPlaylistStepTag | '';
  imageUrl: string;
  mediaCaption: string;
  attachments: ClassroomPlaylistAttachment[];
  slides: ClassroomPlaylistSlide[];
  speakingAccess: ClassroomSpeakingAccess;
  visibleToStudents: boolean;
}

const EMPTY_ITEM_DRAFT: ItemDraft = {
  kind: 'SLIDES',
  title: '',
  speaker: '',
  body: '',
  refId: '',
  lessonId: '',
  stepTag: '',
  imageUrl: '',
  mediaCaption: '',
  attachments: [],
  slides: [],
  speakingAccess: 'APPROVED_ONLY',
  visibleToStudents: true,
};

const PlaylistBuilderModal: React.FC<{
  chamberId: string;
  authorUid: string;
  isArabic: boolean;
  initialPreset: TutorPlaylistPreset | null;
  lessons: TutorLesson[];
  quizzes: TutorQuiz[];
  games: TutorGamePack[];
  roleplays: TutorRoleplay[];
  onClose: () => void;
  onSaved: (presetId: string) => void;
  toast: (msg: string, kind?: 'info' | 'badge' | 'error') => void;
}> = ({
  chamberId,
  authorUid,
  isArabic,
  initialPreset,
  lessons,
  quizzes,
  games,
  roleplays,
  onClose,
  onSaved,
  toast,
}) => {
  const [title, setTitle] = useState(initialPreset?.title || '');
  const [linkedLessonId, setLinkedLessonId] = useState(initialPreset?.linkedLessonId || '');
  const [items, setItems] = useState<ClassroomPlaylistItem[]>(() =>
    initialPreset
      ? [...initialPreset.items].sort((a, b) => a.order - b.order || a.createdAtMs - b.createdAtMs)
      : [],
  );
  const [editingItem, setEditingItem] = useState<ItemDraft | null>(null);
  const [selectedRoleplayId, setSelectedRoleplayId] = useState('');
  const [packModalOpen, setPackModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const lessonById = useMemo(
    () => new Map(lessons.map((l) => [l.id, l])),
    [lessons],
  );

  const openNewStep = (kind: ClassroomPlaylistItemKind) => {
    setEditingItem({
      ...EMPTY_ITEM_DRAFT,
      kind,
      lessonId: linkedLessonId || '',
      visibleToStudents: kind === 'SPEAKING' ? false : true,
    });
  };

  const openEditStep = (item: ClassroomPlaylistItem) => {
    setEditingItem({
      id: item.id,
      kind: item.kind,
      title: item.title,
      speaker: item.speaker || '',
      body: item.body || '',
      refId: item.refId || '',
      lessonId: item.lessonId || '',
      stepTag: item.stepTag || '',
      imageUrl: item.imageUrl || '',
      mediaCaption: item.mediaCaption || '',
      attachments: (item.attachments || []).map((a) => ({ ...a })),
      slides: (item.slides || []).map((s) => ({ ...s, bullets: s.bullets ? [...s.bullets] : [] })),
      speakingAccess: item.speakingAccess || 'APPROVED_ONLY',
      visibleToStudents: item.visibleToStudents,
    });
  };

  const handleSaveStep = () => {
    if (!editingItem) return;
    const cleanTitle = editingItem.title.trim().slice(0, MAX_PLAYLIST_TITLE_LENGTH);
    if (!cleanTitle) {
      setError(isArabic ? 'أدخل عنواناً للخطوة.' : 'Enter a title for this step.');
      return;
    }
    setError('');
    const now = Date.now();
    const id = editingItem.id || sanitizePlaylistItemId('');
    const existingIdx = editingItem.id ? items.findIndex((it) => it.id === editingItem.id) : -1;
    const nextItem: ClassroomPlaylistItem = {
      id,
      kind: editingItem.kind,
      title: cleanTitle,
      visibleToStudents: editingItem.visibleToStudents,
      order: existingIdx >= 0 ? existingIdx : items.length,
      createdByUid: authorUid,
      createdAtMs: existingIdx >= 0 ? items[existingIdx].createdAtMs : now,
      updatedAtMs: now,
    };
    if (editingItem.body.trim()) nextItem.body = editingItem.body.slice(0, MAX_PLAYLIST_BODY_LENGTH);
    if (editingItem.speaker.trim()) nextItem.speaker = editingItem.speaker.trim().slice(0, MAX_PLAYLIST_SPEAKER_LENGTH);
    if (editingItem.refId) nextItem.refId = editingItem.refId;
    if (editingItem.lessonId || linkedLessonId) nextItem.lessonId = editingItem.lessonId || linkedLessonId;
    if (editingItem.stepTag) nextItem.stepTag = editingItem.stepTag;
    const safeImg = sanitizeMediaUrl(editingItem.imageUrl);
    if (safeImg) nextItem.imageUrl = safeImg;
    if (editingItem.mediaCaption.trim()) nextItem.mediaCaption = editingItem.mediaCaption.trim().slice(0, 200);
    const cleanAtts = sanitizePlaylistAttachments(editingItem.attachments);
    if (cleanAtts.length > 0) nextItem.attachments = cleanAtts;
    const cleanSlides = sanitizePlaylistSlides(editingItem.slides);
    if (cleanSlides.length > 0) nextItem.slides = cleanSlides;
    if (editingItem.kind === 'SPEAKING') nextItem.speakingAccess = editingItem.speakingAccess;

    setItems((prev) => {
      if (existingIdx >= 0) {
        const copy = [...prev];
        copy[existingIdx] = nextItem;
        return copy.map((it, idx) => ({ ...it, order: idx }));
      }
      return [...prev, nextItem].slice(0, MAX_PLAYLIST_ITEMS).map((it, idx) => ({ ...it, order: idx }));
    });
    setEditingItem(null);
  };

  const handleGenerateFromLesson = () => {
    const targetLesson = lessons.find((l) => l.id === linkedLessonId) || lessons[0];
    if (!targetLesson) return;
    if (!linkedLessonId) setLinkedLessonId(targetLesson.id);
    if (!title.trim()) setTitle(targetLesson.title.slice(0, 80));
    const linkedQ = getQuizzesForLesson(quizzes, targetLesson.id);
    const linkedG = getGamesForLesson(games, targetLesson.id);
    const rp = selectedRoleplayId ? roleplays.find((r) => r.id === selectedRoleplayId) : undefined;
    const generated = buildPlaylistFromLesson(targetLesson, linkedQ, {
      authorUid,
      startOrder: items.length,
      revealImmediately: true,
      linkedGames: linkedG,
      linkedRoleplays: rp ? [rp] : [],
      isArabic,
    });
    setItems((prev) =>
      [...prev, ...generated].slice(0, MAX_PLAYLIST_ITEMS).map((it, idx) => ({ ...it, order: idx })),
    );
    toast(
      isArabic
        ? `تمت إضافة ${generated.length} خطوات من درس "${targetLesson.title}".`
        : `Added ${generated.length} steps from "${targetLesson.title}".`,
      'info',
    );
  };

  const handleSavePlaylist = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = title.trim().slice(0, 80);
    if (!cleanTitle) {
      setError(isArabic ? 'اكتب اسماً لقائمة التشغيل.' : 'Enter a playlist title.');
      return;
    }
    if (items.length === 0) {
      setError(isArabic ? 'أضف خطوة واحدة على الأقل قبل الحفظ.' : 'Add at least 1 step before saving.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const savedId = await saveChamberPlaylistPreset({
        chamberId,
        authorUid,
        presetId: initialPreset?.id,
        title: cleanTitle,
        linkedLessonId,
        items,
      });
      toast(
        initialPreset
          ? (isArabic ? 'تم تحديث قائمة التشغيل!' : 'Playlist updated!')
          : (isArabic ? 'تم حفظ قائمة التشغيل بشكل دائم!' : 'Playlist saved!'),
        'badge',
      );
      onSaved(savedId);
      onClose();
    } catch (err) {
      setError(formatTutorChamberError(err, isArabic, undefined, { isManager: true }));
    } finally {
      setSaving(false);
    }
  };

  return createPortal(
    <div
      className="modal-root"
      role="dialog"
      aria-modal="true"
      aria-labelledby="playlist-builder-title"
      dir={isArabic ? 'rtl' : 'ltr'}
      data-testid="playlist-builder-modal"
    >
      <div className="modal-card tutor-modal-card stack-md" style={{ maxWidth: 780, maxHeight: '92vh', overflowY: 'auto' }}>
        <div className="row-between" style={{ gap: 8 }}>
          <div className="row" style={{ gap: 8, alignItems: 'center' }}>
            <ListMusic size={20} style={{ color: 'var(--primary)' }} aria-hidden="true" />
            <h2 id="playlist-builder-title" className="card-title" style={{ margin: 0 }}>
              {initialPreset
                ? (isArabic ? 'تعديل قائمة التشغيل' : 'Edit Playlist')
                : (isArabic ? 'إنشاء قائمة تشغيل جديدة' : 'Build New Playlist')}
            </h2>
          </div>
          <button type="button" className="btn-icon" aria-label={isArabic ? 'إغلاق' : 'Close'} onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSavePlaylist} className="stack-md">
          <div className="grid-2" style={{ gap: 10 }}>
            <label className="stack-xs">
              <span className="small strong">{isArabic ? 'اسم القائمة' : 'Playlist Title'}</span>
              <input
                type="text"
                className="field"
                dir="auto"
                maxLength={80}
                required
                data-testid="playlist-builder-title-input"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={isArabic ? 'مثال: الوحدة 1 — المطار والمحادثة' : 'e.g. Unit 1 — Airport Speaking Flow'}
              />
            </label>

            <label className="stack-xs">
              <span className="small strong">{isArabic ? 'تعيين لدرس (اختياري)' : 'Assign to Lesson (optional)'}</span>
              <select
                className="field"
                data-testid="playlist-builder-lesson-select"
                value={linkedLessonId}
                onChange={(e) => setLinkedLessonId(e.target.value)}
              >
                <option value="">{isArabic ? 'عام (غير مرتبط بدرس)' : 'General (unassigned)'}</option>
                {lessons.map((l) => (
                  <option key={l.id} value={l.id}>{l.title}</option>
                ))}
              </select>
            </label>
          </div>

          {/* Quick auto-build from lesson + import/export */}
          <div className="surface-soft stack-xs" style={{ padding: 12, borderRadius: 12, border: '1px solid var(--outline-soft)' }}>
            <div className="row-between" style={{ gap: 8, flexWrap: 'wrap' }}>
              <span className="xs strong">
                {isArabic ? 'إضافة سريعة من درس أو ملف' : 'Quick Fill from Lesson or Pack'}
              </span>
              <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                {lessons.length > 0 && roleplays.length > 0 ? (
                  <select
                    className="field"
                    style={{ minHeight: 34, padding: '2px 8px', fontSize: 12, width: 'auto' }}
                    aria-label={isArabic ? 'تمثيل أدوار اختياري' : 'Optional roleplay'}
                    value={selectedRoleplayId}
                    onChange={(e) => setSelectedRoleplayId(e.target.value)}
                  >
                    <option value="">{isArabic ? '+ بدون مشهد' : '+ No roleplay'}</option>
                    {roleplays.map((rp) => (
                      <option key={rp.id} value={rp.id}>{rp.title}</option>
                    ))}
                  </select>
                ) : null}
                {lessons.length > 0 ? (
                  <button
                    type="button"
                    className="btn btn-outline"
                    style={{ minHeight: 34, padding: '2px 10px', fontSize: 12 }}
                    data-testid="playlist-builder-generate-btn"
                    onClick={handleGenerateFromLesson}
                  >
                    <Layers size={13} aria-hidden="true" />
                    <span>{isArabic ? 'توليد خطوات الدرس' : 'Generate Lesson Flow'}</span>
                  </button>
                ) : null}
                <button
                  type="button"
                  className="btn btn-outline"
                  style={{ minHeight: 34, padding: '2px 10px', fontSize: 12 }}
                  onClick={() => setPackModalOpen(true)}
                >
                  <FileJson size={13} aria-hidden="true" />
                  <span>{isArabic ? 'ملف JSON' : 'JSON Pack'}</span>
                </button>
              </div>
            </div>
            <div className="row" style={{ gap: 6, flexWrap: 'wrap', paddingTop: 4 }}>
              {(
                ['SLIDES', 'TRANSCRIPT', 'QUIZ', 'ROLEPLAY', 'GAME', 'SPEAKING', 'MEDIA', 'NOTE'] as ClassroomPlaylistItemKind[]
              ).map((k) => {
                const { label, Icon } = kindMeta(k, isArabic);
                return (
                  <button
                    key={k}
                    type="button"
                    className="chip"
                    style={{ fontSize: '0.74rem', minHeight: 32, gap: 4, display: 'inline-flex', alignItems: 'center' }}
                    onClick={() => openNewStep(k)}
                  >
                    <Icon size={12} aria-hidden="true" />
                    <span>+ {label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Inline Step Editor */}
          {editingItem ? (
            <div
              className="surface-soft stack-sm"
              style={{ padding: 14, borderRadius: 12, border: '1px solid var(--primary)' }}
              data-testid="playlist-builder-step-editor"
            >
              <div className="row-between">
                <strong className="small">
                  {editingItem.id
                    ? (isArabic ? 'تعديل الخطوة' : 'Edit Step')
                    : (isArabic ? 'خطوة جديدة' : 'New Step')}
                </strong>
                <button type="button" className="btn-icon" aria-label={isArabic ? 'إغلاق' : 'Close'} onClick={() => setEditingItem(null)}>
                  <X size={16} />
                </button>
              </div>

              <div className="grid-2" style={{ gap: 8 }}>
                <label className="stack-xs">
                  <span className="xs strong">{isArabic ? 'النوع' : 'Type'}</span>
                  <select
                    className="field"
                    value={editingItem.kind}
                    onChange={(e) => {
                      const nextKind = e.target.value as ClassroomPlaylistItemKind;
                      setEditingItem((prev) => (prev ? { ...prev, kind: nextKind, refId: '' } : prev));
                    }}
                  >
                    <option value="SLIDES">{isArabic ? 'شرائح عرض' : 'Slides'}</option>
                    <option value="TRANSCRIPT">{isArabic ? 'نص صوتي' : 'Transcript'}</option>
                    <option value="MEDIA">{isArabic ? 'وسائط / صوت / ملف' : 'Media / Audio / File'}</option>
                    <option value="QUIZ">{isArabic ? 'اختبار' : 'Quiz'}</option>
                    <option value="ROLEPLAY">{isArabic ? 'تمثيل أدوار' : 'Roleplay'}</option>
                    <option value="GAME">{isArabic ? 'لعبة' : 'Game'}</option>
                    <option value="SPEAKING">{isArabic ? 'مهمة تحدث' : 'Speaking Prompt'}</option>
                    <option value="NOTE">{isArabic ? 'ملاحظة' : 'Note'}</option>
                  </select>
                </label>

                <label className="stack-xs">
                  <span className="xs strong">{isArabic ? 'عنوان الخطوة' : 'Step Title'}</span>
                  <input
                    type="text"
                    className="field"
                    dir="auto"
                    maxLength={MAX_PLAYLIST_TITLE_LENGTH}
                    value={editingItem.title}
                    onChange={(e) => setEditingItem((prev) => (prev ? { ...prev, title: e.target.value } : prev))}
                    placeholder={isArabic ? 'مثال: شرائح المفردات الأساسية' : 'e.g. Core Vocabulary Slides'}
                  />
                </label>
              </div>

              <div className="grid-2" style={{ gap: 8 }}>
                <label className="stack-xs">
                  <span className="xs strong">{isArabic ? 'المرحلة' : 'Phase Tag'}</span>
                  <select
                    className="field"
                    value={editingItem.stepTag}
                    onChange={(e) =>
                      setEditingItem((prev) =>
                        prev ? { ...prev, stepTag: e.target.value as ClassroomPlaylistStepTag | '' } : prev,
                      )
                    }
                  >
                    <option value="">{isArabic ? 'تلقائي حسب النوع' : 'Auto from type'}</option>
                    {PLAYLIST_STEP_ORDER.map((tag) => {
                      const meta = getStepTagMeta(tag);
                      return (
                        <option key={tag} value={tag}>
                          {isArabic ? meta?.labelAr : meta?.labelEn}
                        </option>
                      );
                    })}
                  </select>
                </label>

                {editingItem.kind === 'QUIZ' ? (
                  <label className="stack-xs">
                    <span className="xs strong">{isArabic ? 'اختر اختباراً' : 'Link Quiz'}</span>
                    <select
                      className="field"
                      value={editingItem.refId}
                      onChange={(e) => {
                        const q = quizzes.find((x) => x.id === e.target.value);
                        setEditingItem((prev) =>
                          prev
                            ? {
                                ...prev,
                                refId: e.target.value,
                                title: prev.title || q?.title || '',
                                lessonId: prev.lessonId || q?.linkedLessonId || linkedLessonId,
                              }
                            : prev,
                        );
                      }}
                    >
                      <option value="">{isArabic ? 'اختياري...' : 'Optional...'}</option>
                      {quizzes.map((q) => (
                        <option key={q.id} value={q.id}>{q.title}</option>
                      ))}
                    </select>
                  </label>
                ) : editingItem.kind === 'ROLEPLAY' ? (
                  <label className="stack-xs">
                    <span className="xs strong">{isArabic ? 'اختر مشهداً' : 'Link Roleplay'}</span>
                    <select
                      className="field"
                      value={editingItem.refId}
                      onChange={(e) => {
                        const r = roleplays.find((x) => x.id === e.target.value);
                        setEditingItem((prev) =>
                          prev ? { ...prev, refId: e.target.value, title: prev.title || r?.title || '' } : prev,
                        );
                      }}
                    >
                      <option value="">{isArabic ? 'اختياري...' : 'Optional...'}</option>
                      {roleplays.map((r) => (
                        <option key={r.id} value={r.id}>{r.title}</option>
                      ))}
                    </select>
                  </label>
                ) : editingItem.kind === 'GAME' ? (
                  <label className="stack-xs">
                    <span className="xs strong">{isArabic ? 'اختر لعبة' : 'Link Game'}</span>
                    <select
                      className="field"
                      value={editingItem.refId}
                      onChange={(e) => {
                        const g = games.find((x) => x.id === e.target.value);
                        setEditingItem((prev) =>
                          prev
                            ? {
                                ...prev,
                                refId: e.target.value,
                                title: prev.title || g?.title || '',
                                lessonId: prev.lessonId || g?.linkedLessonId || linkedLessonId,
                              }
                            : prev,
                        );
                      }}
                    >
                      <option value="">{isArabic ? 'اختياري...' : 'Optional...'}</option>
                      {games.map((g) => (
                        <option key={g.id} value={g.id}>{g.title}</option>
                      ))}
                    </select>
                  </label>
                ) : (
                  <label className="stack-xs">
                    <span className="xs strong">{isArabic ? 'صورة غلاف (اختياري)' : 'Cover Image URL (optional)'}</span>
                    <input
                      type="url"
                      dir="ltr"
                      className="field mono"
                      value={editingItem.imageUrl}
                      onChange={(e) => setEditingItem((prev) => (prev ? { ...prev, imageUrl: e.target.value } : prev))}
                      placeholder="https://..."
                    />
                  </label>
                )}
              </div>

              <PlaylistSlideAndAttachmentBuilder
                showSlides={editingItem.kind === 'SLIDES' || editingItem.slides.length > 0}
                slides={editingItem.slides}
                onSlidesChange={(next) => setEditingItem((prev) => (prev ? { ...prev, slides: next } : prev))}
                attachments={editingItem.attachments}
                onAttachmentsChange={(next) => setEditingItem((prev) => (prev ? { ...prev, attachments: next } : prev))}
                isArabic={isArabic}
              />

              <label className="stack-xs">
                <span className="xs strong">{isArabic ? 'النص / التعليمات' : 'Content / Instructions'}</span>
                <textarea
                  className="field"
                  dir="auto"
                  rows={3}
                  maxLength={MAX_PLAYLIST_BODY_LENGTH}
                  value={editingItem.body}
                  onChange={(e) => setEditingItem((prev) => (prev ? { ...prev, body: e.target.value } : prev))}
                  placeholder={isArabic ? 'اكتب النص الصوتي أو التعليمات...' : 'Write transcript text, prompt, or notes...'}
                />
              </label>

              <div className="row-between" style={{ gap: 8, flexWrap: 'wrap' }}>
                <label className="row xs" style={{ gap: 6, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={editingItem.visibleToStudents}
                    onChange={(e) =>
                      setEditingItem((prev) => (prev ? { ...prev, visibleToStudents: e.target.checked } : prev))
                    }
                  />
                  <span>{isArabic ? 'مرئي للطلاب عند بدء الجلسة' : 'Visible to students on session start'}</span>
                </label>

                <div className="row" style={{ gap: 6 }}>
                  <button type="button" className="btn btn-outline btn-sm" onClick={() => setEditingItem(null)}>
                    {isArabic ? 'إلغاء' : 'Cancel'}
                  </button>
                  <button type="button" className="btn btn-primary btn-sm" onClick={handleSaveStep}>
                    {editingItem.id ? (isArabic ? 'تحديث الخطوة' : 'Update Step') : (isArabic ? 'إضافة الخطوة' : 'Add Step')}
                  </button>
                </div>
              </div>
            </div>
          ) : null}

          {/* Steps List */}
          <div className="stack-xs" style={{ gap: 8 }}>
            <div className="row-between">
              <span className="small strong">
                {isArabic ? `الخطوات (${items.length}/${MAX_PLAYLIST_ITEMS})` : `Playlist Steps (${items.length}/${MAX_PLAYLIST_ITEMS})`}
              </span>
            </div>

            {items.length === 0 ? (
              <div className="surface-soft" style={{ padding: '18px 14px', borderRadius: 12, textAlign: 'center' }}>
                <span className="xs muted">
                  {isArabic
                    ? 'اختر درساً واضغط «توليد خطوات الدرس» أو أضف شرائح واختبارات وألعاب يدوياً.'
                    : 'Pick a lesson and click "Generate Lesson Flow" or add slides, quizzes, and games above.'}
                </span>
              </div>
            ) : (
              items.map((item, idx) => {
                const { label, Icon } = kindMeta(item.kind, isArabic);
                const phaseMeta = getStepTagMeta(inferStepTagFromKind(item));
                const stepLesson = item.lessonId ? lessonById.get(item.lessonId) : undefined;
                return (
                  <div
                    key={item.id}
                    className="row-between"
                    style={{
                      gap: 8,
                      flexWrap: 'wrap',
                      padding: '9px 12px',
                      borderRadius: 12,
                      border: '1px solid var(--outline-soft)',
                      background: 'var(--surface)',
                    }}
                  >
                    <div className="row" style={{ gap: 8, minWidth: 0, flex: '1 1 200px', alignItems: 'center' }}>
                      <span className="xs mono muted" style={{ fontWeight: 800 }}>{idx + 1}.</span>
                      <div className="stack-xs" style={{ gap: 2, minWidth: 0 }}>
                        <div className="row" style={{ gap: 5, flexWrap: 'wrap', alignItems: 'center' }}>
                          {phaseMeta ? (
                            <span className={`playlist-phase-pill tone-${phaseMeta.tone}`}>
                              {isArabic ? phaseMeta.labelAr : phaseMeta.labelEn}
                            </span>
                          ) : null}
                          <span className="tutor-meta-chip" style={{ gap: 3 }}>
                            <Icon size={11} aria-hidden="true" />
                            <span>{label}</span>
                          </span>
                          {stepLesson ? (
                            <span className="xs muted" dir="auto">· {stepLesson.title}</span>
                          ) : null}
                        </div>
                        <strong className="small" dir="auto" style={{ overflowWrap: 'anywhere' }}>
                          {item.title}
                        </strong>
                      </div>
                    </div>

                    <div className="row" style={{ gap: 4, flexShrink: 0 }}>
                      <button
                        type="button"
                        className="btn-icon"
                        aria-label={isArabic ? 'تحريك لأعلى' : 'Move up'}
                        disabled={idx === 0}
                        onClick={() =>
                          setItems((prev) => moveItemInArray(prev, idx, 'UP').map((it, i) => ({ ...it, order: i })))
                        }
                      >
                        <ArrowUp size={14} />
                      </button>
                      <button
                        type="button"
                        className="btn-icon"
                        aria-label={isArabic ? 'تحريك لأسفل' : 'Move down'}
                        disabled={idx === items.length - 1}
                        onClick={() =>
                          setItems((prev) => moveItemInArray(prev, idx, 'DOWN').map((it, i) => ({ ...it, order: i })))
                        }
                      >
                        <ArrowDown size={14} />
                      </button>
                      <button
                        type="button"
                        className="btn-icon"
                        aria-label={item.visibleToStudents ? (isArabic ? 'إخفاء عن الطلاب' : 'Hide from students') : (isArabic ? 'إظهار للطلاب' : 'Show to students')}
                        onClick={() =>
                          setItems((prev) =>
                            prev.map((it) =>
                              it.id === item.id ? { ...it, visibleToStudents: !it.visibleToStudents } : it,
                            ),
                          )
                        }
                      >
                        {item.visibleToStudents ? <Eye size={14} /> : <EyeOff size={14} />}
                      </button>
                      <button
                        type="button"
                        className="btn-icon"
                        aria-label={isArabic ? 'تعديل الخطوة' : 'Edit step'}
                        onClick={() => openEditStep(item)}
                      >
                        <Pencil size={14} />
                      </button>
                      <button
                        type="button"
                        className="btn-icon"
                        aria-label={isArabic ? 'حذف الخطوة' : 'Delete step'}
                        style={{ color: 'var(--secondary)' }}
                        onClick={() =>
                          setItems((prev) => prev.filter((it) => it.id !== item.id).map((it, i) => ({ ...it, order: i })))
                        }
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {error ? (
            <p className="small" role="alert" style={{ color: 'var(--secondary)', margin: 0 }}>{error}</p>
          ) : null}

          <div className="tutor-modal-footer">
            <button type="button" className="btn btn-outline" disabled={saving} onClick={onClose}>
              {isArabic ? 'إلغاء' : 'Cancel'}
            </button>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={saving}
              data-testid="playlist-builder-save-btn"
            >
              {saving ? (isArabic ? 'جارٍ الحفظ...' : 'Saving...') : (isArabic ? 'حفظ القائمة' : 'Save Playlist')}
            </button>
          </div>
        </form>
      </div>

      {packModalOpen ? (
        <Suspense fallback={null}>
          <TutorPackIOModal
            mode="PLAYLIST"
            isArabic={isArabic}
            authorUid={authorUid}
            playlistItems={items}
            onNotify={toast}
            onClose={() => setPackModalOpen(false)}
            onImportPlaylist={(imported, replace) => {
              setItems((prev) => {
                const base = replace ? [] : prev;
                return [...base, ...imported]
                  .slice(0, MAX_PLAYLIST_ITEMS)
                  .map((it, i) => ({ ...it, order: i }));
              });
            }}
          />
        </Suspense>
      ) : null}
    </div>,
    document.body,
  );
};

export const ChamberPlaylistsTab: React.FC<{
  chamberId: string;
  currentUid: string;
  isArabic: boolean;
  hasActiveSession: boolean;
  lessons: TutorLesson[];
  quizzes: TutorQuiz[];
  games: TutorGamePack[];
  roleplays: TutorRoleplay[];
  presets: TutorPlaylistPreset[];
  onLaunchCombined: (title: string, items: ClassroomPlaylistItem[]) => void;
  toast: (msg: string, kind?: 'info' | 'badge' | 'error') => void;
}> = ({
  chamberId,
  currentUid,
  isArabic,
  hasActiveSession,
  lessons,
  quizzes,
  games,
  roleplays,
  presets,
  onLaunchCombined,
  toast,
}) => {
  const [search, setSearch] = useState('');
  const [lessonFilter, setLessonFilter] = useState<string>('ALL');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [builderOpen, setBuilderOpen] = useState(false);
  const [editingPreset, setEditingPreset] = useState<TutorPlaylistPreset | null>(null);
  const [deletingPreset, setDeletingPreset] = useState<TutorPlaylistPreset | null>(null);
  const [busyDelete, setBusyDelete] = useState(false);

  const lessonById = useMemo(
    () => new Map(lessons.map((l) => [l.id, l])),
    [lessons],
  );

  const filteredPresets = useMemo(() => {
    const q = search.trim().toLowerCase();
    return presets.filter((p) => {
      if (lessonFilter === 'UNASSIGNED') {
        if (p.linkedLessonId && lessonById.has(p.linkedLessonId)) return false;
      } else if (lessonFilter !== 'ALL') {
        const matchesDirect = p.linkedLessonId === lessonFilter;
        const matchesItems = p.items.some((it) => it.lessonId === lessonFilter);
        if (!matchesDirect && !matchesItems) return false;
      }
      if (!q) return true;
      const lsnTitle = p.linkedLessonId ? lessonById.get(p.linkedLessonId)?.title || '' : '';
      return p.title.toLowerCase().includes(q) || lsnTitle.toLowerCase().includes(q);
    });
  }, [presets, lessonFilter, search, lessonById]);

  const selectedPresets = useMemo(
    () =>
      selectedIds
        .map((id) => presets.find((p) => p.id === id))
        .filter((p): p is TutorPlaylistPreset => Boolean(p)),
    [selectedIds, presets],
  );

  const combinedPreviewCount = useMemo(
    () => selectedPresets.reduce((sum, p) => sum + p.items.length, 0),
    [selectedPresets],
  );

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const handleDuplicate = async (preset: TutorPlaylistPreset) => {
    try {
      await saveChamberPlaylistPreset({
        chamberId,
        authorUid: currentUid,
        title: `${preset.title} (${isArabic ? 'نسخة' : 'Copy'})`.slice(0, 80),
        linkedLessonId: preset.linkedLessonId,
        items: preset.items,
      });
      toast(isArabic ? 'تم نسخ قائمة التشغيل!' : 'Playlist duplicated!', 'badge');
    } catch (err) {
      toast(formatTutorChamberError(err, isArabic, undefined, { isManager: true }), 'error');
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingPreset) return;
    setBusyDelete(true);
    try {
      await deleteChamberPlaylistPreset(chamberId, deletingPreset.id);
      setSelectedIds((prev) => prev.filter((id) => id !== deletingPreset.id));
      toast(isArabic ? 'تم حذف قائمة التشغيل.' : 'Playlist deleted.', 'info');
      setDeletingPreset(null);
    } catch (err) {
      toast(formatTutorChamberError(err, isArabic, undefined, { isManager: true }), 'error');
    } finally {
      setBusyDelete(false);
    }
  };

  const handleLaunchSelection = () => {
    if (selectedPresets.length === 0) return;
    const merged = mergePlaylistPresets(selectedPresets, currentUid);
    const title = buildCombinedPresetTitle(
      selectedPresets,
      isArabic ? 'جلسة مباشرة' : 'Live Session',
    );
    onLaunchCombined(title, merged);
    setSelectedIds([]);
  };

  return (
    <div className="stack-md" dir={isArabic ? 'rtl' : 'ltr'} data-testid="chamber-playlists-tab">
      <div className="card stack-sm">
        <div className="row-between" style={{ gap: 10, flexWrap: 'wrap' }}>
          <div className="stack-xs" style={{ gap: 2, minWidth: 0 }}>
            <h2 className="card-title" style={{ margin: 0 }}>
              {isArabic ? 'قوائم التشغيل المحفوظة' : 'Reusable Playlists'}
            </h2>
            <span className="xs muted" style={{ lineHeight: 1.5 }}>
              {isArabic
                ? 'تبقى قوائمك محفوظة دائماً حتى بعد انتهاء الجلسة. اربط كل قائمة بدرس، ثم حدّد عدة قوائم لدمجها معاً عند بدء أي جلسة.'
                : 'Playlists stay saved permanently even after sessions end. Assign each one to a lesson, then select multiple to bring them all together in one live session.'}
            </span>
          </div>
          <button
            type="button"
            className="btn btn-primary"
            data-testid="create-playlist-btn"
            onClick={() => {
              setEditingPreset(null);
              setBuilderOpen(true);
            }}
          >
            <Plus size={15} aria-hidden="true" />
            <span>{isArabic ? 'قائمة جديدة' : 'New Playlist'}</span>
          </button>
        </div>

        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          <div style={{ position: 'relative', flex: '1 1 200px', minWidth: 0 }}>
            <Search
              size={15}
              aria-hidden="true"
              style={{
                position: 'absolute',
                top: '50%',
                transform: 'translateY(-50%)',
                insetInlineStart: 12,
                color: 'var(--on-surface-muted)',
                pointerEvents: 'none',
              }}
            />
            <input
              type="search"
              className="field"
              dir="auto"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={isArabic ? 'ابحث في قوائم التشغيل...' : 'Search playlists...'}
              style={{ paddingInlineStart: 36 }}
            />
          </div>

          <select
            className="field"
            style={{ flex: '0 1 220px', minWidth: 160 }}
            aria-label={isArabic ? 'تصفية حسب الدرس' : 'Filter by lesson'}
            value={lessonFilter}
            onChange={(e) => setLessonFilter(e.target.value)}
          >
            <option value="ALL">{isArabic ? 'كل الدروس' : 'All Lessons'}</option>
            <option value="UNASSIGNED">{isArabic ? 'غير مرتبط بدرس' : 'General / Unassigned'}</option>
            {lessons.map((l) => (
              <option key={l.id} value={l.id}>{l.title}</option>
            ))}
          </select>
        </div>
      </div>

      {selectedPresets.length > 0 ? (
        <div
          className="card card-soft-primary row-between"
          data-testid="playlists-combine-bar"
          style={{ gap: 10, flexWrap: 'wrap', borderColor: 'var(--primary)' }}
        >
          <div className="stack-xs" style={{ gap: 2 }}>
            <strong className="small">
              {isArabic
                ? `تم تحديد ${selectedPresets.length} قائمة (${combinedPreviewCount} خطوة)`
                : `${selectedPresets.length} playlist${selectedPresets.length === 1 ? '' : 's'} selected (${Math.min(MAX_PLAYLIST_ITEMS, combinedPreviewCount)} steps)`}
            </strong>
            <span className="xs muted">
              {combinedPreviewCount > MAX_PLAYLIST_ITEMS
                ? (isArabic
                    ? `سيتم دمج أول ${MAX_PLAYLIST_ITEMS} خطوة.`
                    : `First ${MAX_PLAYLIST_ITEMS} steps will be loaded.`)
                : (isArabic
                    ? 'ستُدمج القوائم بنفس ترتيب تحديدك.'
                    : 'Playlists merge in the exact order you selected them.')}
            </span>
          </div>
          <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-outline btn-sm" onClick={() => setSelectedIds([])}>
              {isArabic ? 'مسح التحديد' : 'Clear'}
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              data-testid="launch-combined-playlists-btn"
              onClick={handleLaunchSelection}
            >
              <Radio size={14} aria-hidden="true" />
              <span>
                {hasActiveSession
                  ? (isArabic ? 'إضافة للجلسة النشطة' : 'Load Into Active Session')
                  : (isArabic ? 'إطلاق جلسة مدمجة' : 'Launch Combined Session')}
              </span>
            </button>
          </div>
        </div>
      ) : null}

      {filteredPresets.length === 0 ? (
        <div className="card tutor-empty-card" data-testid="playlists-empty-state">
          <ListMusic size={34} style={{ color: 'var(--primary)', opacity: 0.85 }} aria-hidden="true" />
          <strong className="card-title" style={{ margin: 0 }}>
            {presets.length === 0
              ? (isArabic ? 'لا توجد قوائم تشغيل محفوظة بعد' : 'No saved playlists yet')
              : (isArabic ? 'لا توجد نتائج مطابقة للبحث' : 'No playlists match your filter')}
          </strong>
          <p className="small muted" style={{ margin: 0, maxWidth: 440, lineHeight: 1.6 }}>
            {presets.length === 0
              ? (isArabic
                  ? 'ابنِ قوائمك هنا وعيّنها للدروس لتبقى محفوظة دائماً وجاهزة للدمج والإطلاق في أي جلسة مباشرة.'
                  : 'Build playlists here and assign them to lessons so they never disappear when sessions end and can be combined anytime.')
              : (isArabic ? 'جرّب تغيير البحث أو اختيار درس آخر.' : 'Try clearing your search or lesson filter.')}
          </p>
          <div className="row" style={{ gap: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
            {presets.length === 0 ? (
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  setEditingPreset(null);
                  setBuilderOpen(true);
                }}
              >
                <Plus size={15} aria-hidden="true" />
                <span>{isArabic ? 'بناء أول قائمة' : 'Build First Playlist'}</span>
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-outline"
                onClick={() => {
                  setSearch('');
                  setLessonFilter('ALL');
                }}
              >
                {isArabic ? 'إعادة ضبط الفلاتر' : 'Reset Filters'}
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="tutor-cards-grid">
          {filteredPresets.map((preset) => {
            const isSelected = selectedIds.includes(preset.id);
            const assignedLesson = preset.linkedLessonId ? lessonById.get(preset.linkedLessonId) : undefined;
            const phaseSet = new Set(preset.items.map((it) => inferStepTagFromKind(it)));
            const phases = PLAYLIST_STEP_ORDER.filter((t) => phaseSet.has(t));
            const selectOrder = selectedIds.indexOf(preset.id);

            return (
              <article
                key={preset.id}
                className="card stack-sm"
                style={{
                  borderColor: isSelected ? 'var(--primary)' : undefined,
                  background: isSelected ? 'var(--primary-soft)' : undefined,
                }}
                data-testid={`playlist-library-card-${preset.id}`}
              >
                <div className="row-between" style={{ gap: 8, alignItems: 'flex-start' }}>
                  <div className="row" style={{ gap: 8, alignItems: 'flex-start', minWidth: 0, flex: 1 }}>
                    <button
                      type="button"
                      className="btn-icon"
                      aria-pressed={isSelected}
                      aria-label={
                        isSelected
                          ? (isArabic ? `إلغاء تحديد ${preset.title}` : `Deselect ${preset.title}`)
                          : (isArabic ? `تحديد ${preset.title} للدمج` : `Select ${preset.title} to combine`)
                      }
                      style={{ color: isSelected ? 'var(--primary)' : 'var(--on-surface-muted)', flexShrink: 0 }}
                      onClick={() => toggleSelect(preset.id)}
                    >
                      {isSelected ? <CheckSquare size={18} /> : <Square size={18} />}
                    </button>
                    <div className="stack-xs" style={{ gap: 3, minWidth: 0 }}>
                      <strong className="small" dir="auto" style={{ overflowWrap: 'anywhere' }}>
                        {preset.title}
                      </strong>
                      <div className="row" style={{ gap: 5, flexWrap: 'wrap', alignItems: 'center' }}>
                        {isSelected ? (
                          <span className="badge-pill" style={{ background: 'var(--primary)', color: '#fff' }}>
                            #{selectOrder + 1}
                          </span>
                        ) : null}
                        <span className="tutor-meta-chip">
                          {preset.items.length} {isArabic ? 'خطوة' : preset.items.length === 1 ? 'step' : 'steps'}
                        </span>
                        {assignedLesson ? (
                          <span className="tutor-meta-chip" style={{ borderColor: 'var(--primary)', color: 'var(--primary)' }}>
                            <BookOpen size={11} aria-hidden="true" />
                            <span dir="auto">{assignedLesson.title}</span>
                          </span>
                        ) : (
                          <span className="tutor-meta-chip">
                            {isArabic ? 'عام' : 'General'}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                {phases.length > 0 ? (
                  <div className="row" style={{ gap: 5, flexWrap: 'wrap' }}>
                    {phases.map((tag) => {
                      const meta = getStepTagMeta(tag);
                      return (
                        <span key={tag} className={`playlist-phase-pill tone-${meta?.tone || 'neutral'}`}>
                          {meta ? (isArabic ? meta.labelAr : meta.labelEn) : tag}
                        </span>
                      );
                    })}
                  </div>
                ) : null}

                <div className="tutor-card-footer" style={{ flexWrap: 'wrap', gap: 6 }}>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => onLaunchCombined(preset.title, mergePlaylistPresets([preset], currentUid))}
                  >
                    <Play size={13} aria-hidden="true" />
                    <span>{hasActiveSession ? (isArabic ? 'إضافة للجلسة' : 'Add to Live') : (isArabic ? 'إطلاق' : 'Launch')}</span>
                  </button>
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    onClick={() => {
                      setEditingPreset(preset);
                      setBuilderOpen(true);
                    }}
                  >
                    <Pencil size={13} aria-hidden="true" />
                    <span>{isArabic ? 'تعديل' : 'Edit'}</span>
                  </button>
                  <button
                    type="button"
                    className="btn-icon"
                    aria-label={isArabic ? `نسخ ${preset.title}` : `Duplicate ${preset.title}`}
                    title={isArabic ? 'نسخ' : 'Duplicate'}
                    onClick={() => void handleDuplicate(preset)}
                  >
                    <Copy size={14} />
                  </button>
                  <button
                    type="button"
                    className="btn-icon"
                    aria-label={isArabic ? `حذف ${preset.title}` : `Delete ${preset.title}`}
                    style={{ color: 'var(--secondary)', marginInlineStart: 'auto' }}
                    onClick={() => setDeletingPreset(preset)}
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {builderOpen ? (
        <PlaylistBuilderModal
          chamberId={chamberId}
          authorUid={currentUid}
          isArabic={isArabic}
          initialPreset={editingPreset}
          lessons={lessons}
          quizzes={quizzes}
          games={games}
          roleplays={roleplays}
          onClose={() => {
            setBuilderOpen(false);
            setEditingPreset(null);
          }}
          onSaved={() => {}}
          toast={toast}
        />
      ) : null}

      {deletingPreset ? (
        <ConfirmDeleteModal
          isArabic={isArabic}
          title={isArabic ? 'حذف قائمة التشغيل؟' : 'Delete playlist?'}
          description={
            isArabic
              ? `سيتم حذف قائمة "${deletingPreset.title}" نهائياً. الدروس والاختبارات المرتبطة بها لن تتأثر.`
              : `Remove "${deletingPreset.title}" permanently? Linked lessons and quizzes will stay intact.`
          }
          confirmLabel={isArabic ? 'حذف القائمة' : 'Delete Playlist'}
          busy={busyDelete}
          testId="confirm-delete-playlist-modal"
          onCancel={() => setDeletingPreset(null)}
          onConfirm={handleConfirmDelete}
        />
      ) : null}
    </div>
  );
};
