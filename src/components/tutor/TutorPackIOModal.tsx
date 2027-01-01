import React, { useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  BookOpen,
  Captions,
  Check,
  CheckCircle2,
  Copy,
  Download,
  FileJson,
  FileText,
  Gamepad2,
  ListChecks,
  Mic,
  Presentation,
  ShieldCheck,
  Theater,
  Upload,
  X,
  XCircle,
} from 'lucide-react';
import type {
  ClassroomPlaylistItem,
  ClassroomPlaylistItemKind,
  TutorLesson,
  TutorQuiz,
} from '../../types/tutor';
import {
  TUTOR_PACK_EXTENSION,
  TUTOR_PACK_SCHEMA_PATH,
  buildStarterLessonTemplateJson,
  buildStarterPlaylistTemplateJson,
  buildStarterQuizTemplateJson,
  buildTutorPackFilename,
  downloadTutorPackFile,
  formatPackSizeBytes,
  serializeLessonPack,
  serializePlaylistPack,
  serializeQuizPack,
  serializeSessionBundlePack,
  validateTutorPackJson,
  type ParsedTutorPack,
  type TutorPackLessonDraft,
  type TutorPackQuizDraft,
  type TutorPackValidationReport,
} from '../../utils/tutorPackFormat';

function kindBadgeLabel(kind: ClassroomPlaylistItemKind, isArabic: boolean) {
  switch (kind) {
    case 'TRANSCRIPT':
      return { label: isArabic ? 'نص' : 'Transcript', Icon: Captions };
    case 'QUIZ':
      return { label: isArabic ? 'اختبار' : 'Quiz', Icon: ListChecks };
    case 'SPEAKING':
      return { label: isArabic ? 'تحدث' : 'Speaking', Icon: Mic };
    case 'ROLEPLAY':
      return { label: isArabic ? 'مشهد' : 'Roleplay', Icon: Theater };
    case 'GAME':
      return { label: isArabic ? 'لعبة' : 'Game', Icon: Gamepad2 };
    case 'SLIDES':
      return { label: isArabic ? 'شرائح' : 'Slides', Icon: Presentation };
    case 'MEDIA':
      return { label: isArabic ? 'وسائط' : 'Media', Icon: FileText };
    default:
      return { label: isArabic ? 'ملاحظة' : 'Note', Icon: FileText };
  }
}

function checkLabel(
  key: 'size' | 'syntax' | 'format' | 'version' | 'content',
  isArabic: boolean,
): string {
  switch (key) {
    case 'size':
      return isArabic ? 'الحجم' : 'Size';
    case 'syntax':
      return isArabic ? 'صيغة JSON' : 'JSON';
    case 'format':
      return isArabic ? 'النوع' : 'Format';
    case 'version':
      return isArabic ? 'الإصدار' : 'Version';
    default:
      return isArabic ? 'المحتوى' : 'Content';
  }
}

export interface TutorPackIOModalProps {
  mode: 'LESSONS' | 'PLAYLIST' | 'QUIZZES' | 'BUNDLE';
  initialTab?: 'EXPORT' | 'IMPORT';
  initialRawText?: string;
  initialFileName?: string;
  isArabic: boolean;
  authorUid: string;
  lessons?: TutorLesson[];
  quizzes?: TutorQuiz[];
  playlistItems?: ClassroomPlaylistItem[];
  onImportLessons?: (lessons: TutorPackLessonDraft[], importAsDraft: boolean) => Promise<void>;
  onImportQuizzes?: (quizzes: TutorPackQuizDraft[], importAsDraft: boolean) => Promise<void>;
  onImportPlaylist?: (items: ClassroomPlaylistItem[], replaceExisting: boolean) => Promise<void> | void;
  onImportBundle?: (pack: ParsedTutorPack, importAsDraft: boolean) => Promise<void>;
  onClose: () => void;
  onNotify?: (msg: string, kind?: 'info' | 'badge' | 'error') => void;
}

export const TutorPackIOModal: React.FC<TutorPackIOModalProps> = ({
  mode,
  initialTab = 'EXPORT',
  initialRawText = '',
  initialFileName = '',
  isArabic,
  authorUid,
  lessons = [],
  quizzes = [],
  playlistItems = [],
  onImportLessons,
  onImportQuizzes,
  onImportPlaylist,
  onImportBundle,
  onClose,
  onNotify,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [tab, setTab] = useState<'EXPORT' | 'IMPORT'>(initialRawText ? 'IMPORT' : initialTab);

  // Export state
  const [packTitle, setPackTitle] = useState(
    mode === 'LESSONS'
      ? (isArabic ? 'دروس القاعة' : 'Chamber Lessons')
      : mode === 'QUIZZES'
      ? (isArabic ? 'اختبارات القاعة' : 'Chamber Quizzes')
      : mode === 'BUNDLE'
      ? (isArabic ? 'حزمة القاعة الكاملة' : 'Full Classroom Pack')
      : (isArabic ? 'قائمة الجلسة المباشرة' : 'Live Session Playlist'),
  );
  const [selectedIds, setSelectedIds] = useState<string[]>(() =>
    mode === 'LESSONS'
      ? lessons.map((l) => l.id)
      : mode === 'QUIZZES'
      ? quizzes.map((q) => q.id)
      : mode === 'BUNDLE'
      ? [...lessons.map((l) => `L:${l.id}`), ...quizzes.map((q) => `Q:${q.id}`)]
      : playlistItems.map((p) => p.id),
  );
  const [copied, setCopied] = useState(false);

  // Import state
  const [dragging, setDragging] = useState(false);
  const [fileName, setFileName] = useState(initialFileName);
  const [rawText, setRawText] = useState(initialRawText);
  const [pasteExpanded, setPasteExpanded] = useState(false);
  const [validation, setValidation] = useState<TutorPackValidationReport | null>(() =>
    initialRawText.trim()
      ? validateTutorPackJson(initialRawText, {
          regeneratePlaylistIds: true,
          authorUid,
          expectedBucket: mode,
        })
      : null,
  );
  const [importAsDraft, setImportAsDraft] = useState(true);
  const [replaceExisting, setReplaceExisting] = useState(false);
  const [importing, setImporting] = useState(false);

  const exportableList =
    mode === 'LESSONS'
      ? lessons
      : mode === 'QUIZZES'
      ? quizzes
      : mode === 'BUNDLE'
      ? [
          ...lessons.map((l) => ({ id: `L:${l.id}` })),
          ...quizzes.map((q) => ({ id: `Q:${q.id}` })),
        ]
      : playlistItems;
  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);

  const exportJson = useMemo(() => {
    if (mode === 'LESSONS') {
      const picked = lessons.filter((l) => selectedSet.has(l.id));
      return serializeLessonPack(picked, packTitle);
    }
    if (mode === 'QUIZZES') {
      const picked = quizzes.filter((q) => selectedSet.has(q.id));
      return serializeQuizPack(picked, packTitle);
    }
    if (mode === 'BUNDLE') {
      const pickedLessons = lessons.filter((l) => selectedSet.has(`L:${l.id}`));
      const pickedQuizzes = quizzes.filter((q) => selectedSet.has(`Q:${q.id}`));
      return serializeSessionBundlePack({
        title: packTitle,
        includeSchemaRef: true,
        lessons: pickedLessons,
        quizzes: pickedQuizzes,
        playlistItems,
      });
    }
    const picked = playlistItems.filter((p) => selectedSet.has(p.id));
    return serializePlaylistPack(picked, packTitle);
  }, [mode, lessons, quizzes, playlistItems, selectedSet, packTitle]);

  const exportByteSize = useMemo(() => new TextEncoder().encode(exportJson).length, [exportJson]);

  const toggleId = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const handleDownload = () => {
    if (selectedIds.length === 0 && mode !== 'BUNDLE') return;
    const packKind =
      mode === 'LESSONS' ? 'LESSON' : mode === 'QUIZZES' ? 'QUIZ' : mode === 'BUNDLE' ? 'BUNDLE' : 'PLAYLIST';
    const filename = buildTutorPackFilename(packTitle, packKind);
    downloadTutorPackFile(filename, exportJson);
    onNotify?.(
      isArabic ? `تم تنزيل الملف ${filename}` : `Downloaded ${filename}`,
      'badge',
    );
  };

  const handleCopyJson = async () => {
    try {
      await navigator.clipboard.writeText(exportJson);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
      onNotify?.(
        isArabic ? 'تم نسخ محتوى الحزمة.' : 'Pack JSON copied to clipboard.',
        'info',
      );
    } catch {
      onNotify?.(
        isArabic ? 'تعذّر النسخ تلقائياً.' : 'Could not copy automatically.',
        'error',
      );
    }
  };

  const handleDownloadTemplate = () => {
    const json =
      mode === 'LESSONS'
        ? buildStarterLessonTemplateJson()
        : mode === 'QUIZZES'
        ? buildStarterQuizTemplateJson()
        : mode === 'BUNDLE'
        ? serializeSessionBundlePack({
            title: 'Classroom Setup Starter Pack',
            includeSchemaRef: true,
            lessons: validateTutorPackJson(buildStarterLessonTemplateJson()).pack?.lessons || [],
            quizzes: validateTutorPackJson(buildStarterQuizTemplateJson()).pack?.quizzes || [],
            playlistItems: validateTutorPackJson(buildStarterPlaylistTemplateJson()).pack?.playlistItems || [],
          })
        : buildStarterPlaylistTemplateJson();
    const packKind =
      mode === 'LESSONS' ? 'LESSON' : mode === 'QUIZZES' ? 'QUIZ' : mode === 'BUNDLE' ? 'BUNDLE' : 'PLAYLIST';
    const base =
      mode === 'LESSONS'
        ? 'lesson-template'
        : mode === 'QUIZZES'
        ? 'quiz-template'
        : mode === 'BUNDLE'
        ? 'classroom-bundle-template'
        : 'playlist-template';
    const filename = buildTutorPackFilename(base, packKind);
    downloadTutorPackFile(filename, json);
    onNotify?.(
      isArabic ? 'تم تنزيل القالب الجاهز.' : 'Starter template downloaded.',
      'info',
    );
  };

  const validateAndPreview = (text: string, nextFileName?: string) => {
    setRawText(text);
    if (nextFileName !== undefined) setFileName(nextFileName);
    if (!text.trim()) {
      setValidation(null);
      return;
    }
    const report = validateTutorPackJson(text, {
      regeneratePlaylistIds: true,
      authorUid,
      expectedBucket: mode,
    });
    setValidation(report);
  };

  const clearImport = () => {
    setRawText('');
    setFileName('');
    setValidation(null);
  };

  const handleFile = (file: File | undefined) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      validateAndPreview(String(reader.result || ''), file.name);
    };
    reader.onerror = () => {
      setFileName(file.name);
      setValidation({
        valid: false,
        byteSize: file.size || 0,
        checks: [
          { key: 'size', label: 'Size', ok: true, detail: formatPackSizeBytes(file.size || 0) },
          { key: 'syntax', label: 'JSON', ok: false, detail: 'Read failed' },
          { key: 'format', label: 'Format', ok: false },
          { key: 'version', label: 'Version', ok: false },
          { key: 'content', label: 'Content', ok: false },
        ],
        errors: [isArabic ? 'تعذّرت قراءة الملف.' : 'Could not read the selected file.'],
        warnings: [],
        counts: { lessons: 0, vocab: 0, quizzes: 0, questions: 0, playlistItems: 0, slides: 0, attachments: 0 },
        pack: null,
      });
    };
    reader.readAsText(file, 'utf-8');
  };

  const parsedPack = validation?.valid ? validation.pack : null;

  const handleCommitImport = async () => {
    if (!parsedPack || importing) return;
    setImporting(true);
    try {
      if (mode === 'BUNDLE' && onImportBundle) {
        await onImportBundle(parsedPack, importAsDraft);
        const parts: string[] = [];
        if (parsedPack.lessons.length) parts.push(`${parsedPack.lessons.length} ${isArabic ? 'درس' : parsedPack.lessons.length === 1 ? 'lesson' : 'lessons'}`);
        if (parsedPack.quizzes.length) parts.push(`${parsedPack.quizzes.length} ${isArabic ? 'اختبار' : parsedPack.quizzes.length === 1 ? 'quiz' : 'quizzes'}`);
        if (parsedPack.playlistItems.length) parts.push(`${parsedPack.playlistItems.length} ${isArabic ? 'عنصر قائمة محفوظ' : parsedPack.playlistItems.length === 1 ? 'preset item' : 'preset items'}`);
        onNotify?.(
          isArabic
            ? `تم إعداد القاعة: ${parts.join(' · ')}`
            : `Classroom ready! Imported ${parts.join(' · ')}`,
          'badge',
        );
      } else if (mode === 'LESSONS' && onImportLessons) {
        await onImportLessons(parsedPack.lessons, importAsDraft);
        onNotify?.(
          isArabic
            ? `تم استيراد ${parsedPack.lessons.length} درس بنجاح!`
            : `Imported ${parsedPack.lessons.length} lesson${parsedPack.lessons.length === 1 ? '' : 's'}!`,
          'badge',
        );
      } else if (mode === 'QUIZZES' && onImportQuizzes) {
        await onImportQuizzes(parsedPack.quizzes, importAsDraft);
        onNotify?.(
          isArabic
            ? `تم استيراد ${parsedPack.quizzes.length} اختبار بنجاح!`
            : `Imported ${parsedPack.quizzes.length} quiz${parsedPack.quizzes.length === 1 ? '' : 'zes'}!`,
          'badge',
        );
      } else if (mode === 'PLAYLIST' && onImportPlaylist) {
        await onImportPlaylist(parsedPack.playlistItems, replaceExisting);
        onNotify?.(
          isArabic
            ? `تم استيراد ${parsedPack.playlistItems.length} عنصر للقائمة!`
            : `Imported ${parsedPack.playlistItems.length} playlist item${parsedPack.playlistItems.length === 1 ? '' : 's'}!`,
          'badge',
        );
      }
      onClose();
    } catch (err) {
      setValidation({
        valid: false,
        byteSize: validation?.byteSize || 0,
        checks: validation?.checks || [],
        errors: [
          err instanceof Error
            ? err.message
            : (isArabic ? 'حدث خطأ أثناء الاستيراد.' : 'Import failed. Please try again.'),
        ],
        warnings: validation?.warnings || [],
        counts: validation?.counts || { lessons: 0, vocab: 0, quizzes: 0, questions: 0, playlistItems: 0, slides: 0, attachments: 0 },
        pack: null,
      });
    } finally {
      setImporting(false);
    }
  };

  return createPortal(
    <div
      className="modal-root"
      role="dialog"
      aria-modal="true"
      aria-labelledby="tutor-pack-io-title"
      dir={isArabic ? 'rtl' : 'ltr'}
      data-testid="tutor-pack-io-modal"
    >
      <div className="modal-card tutor-modal-card stack-md" style={{ maxWidth: 680 }}>
        <div className="row-between" style={{ gap: 10 }}>
          <div className="row" style={{ gap: 8, alignItems: 'center', minWidth: 0 }}>
            <FileJson size={20} style={{ color: 'var(--primary)', flexShrink: 0 }} aria-hidden="true" />
            <div className="stack-xs" style={{ gap: 1, minWidth: 0 }}>
              <h2 id="tutor-pack-io-title" className="card-title" style={{ margin: 0 }}>
                {mode === 'LESSONS'
                  ? (isArabic ? 'تصدير / استيراد الدروس' : 'Export / Import Lessons')
                  : mode === 'QUIZZES'
                  ? (isArabic ? 'تصدير / استيراد الاختبارات' : 'Export / Import Quizzes')
                  : mode === 'BUNDLE'
                  ? (isArabic ? 'إعداد القاعة السريع (.lingoclub.json)' : 'Instant Classroom Pack (.lingoclub.json)')
                  : (isArabic ? 'تصدير / استيراد قائمة الجلسة' : 'Export / Import Session Playlist')}
              </h2>
              <span className="xs muted mono" dir="ltr">
                {TUTOR_PACK_EXTENSION} (v1)
              </span>
            </div>
          </div>
          <button type="button" className="btn-icon" aria-label={isArabic ? 'إغلاق' : 'Close'} onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <div className="row" style={{ gap: 6 }} role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'EXPORT'}
            data-testid="pack-io-tab-export"
            className={tab === 'EXPORT' ? 'btn btn-primary' : 'btn btn-outline'}
            style={{ flex: 1, minHeight: 42 }}
            onClick={() => setTab('EXPORT')}
          >
            <Download size={15} aria-hidden="true" />
            <span>{isArabic ? 'تصدير ملف' : 'Export Pack'}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'IMPORT'}
            data-testid="pack-io-tab-import"
            className={tab === 'IMPORT' ? 'btn btn-primary' : 'btn btn-outline'}
            style={{ flex: 1, minHeight: 42 }}
            onClick={() => setTab('IMPORT')}
          >
            <Upload size={15} aria-hidden="true" />
            <span>{isArabic ? 'استيراد وفحص' : 'Import & Validate'}</span>
          </button>
        </div>

        {tab === 'EXPORT' ? (
          <div className="stack-sm">
            <label className="stack-xs">
              <span className="xs strong">{isArabic ? 'اسم الملف / الحزمة' : 'Pack Name'}</span>
              <input
                className="field"
                dir="auto"
                maxLength={80}
                value={packTitle}
                onChange={(e) => setPackTitle(e.target.value)}
                data-testid="pack-export-title-input"
              />
            </label>

            <div className="row-between" style={{ gap: 8, flexWrap: 'wrap' }}>
              <span className="xs strong muted">
                {isArabic
                  ? `العناصر المختارة: ${selectedIds.length} / ${exportableList.length}`
                  : `Selected: ${selectedIds.length} / ${exportableList.length}`}
                {' · '}
                <bdi dir="ltr" className="mono">{formatPackSizeBytes(exportByteSize)}</bdi>
              </span>
              <div className="row" style={{ gap: 6 }}>
                <button
                  type="button"
                  className="btn btn-outline"
                  style={{ minHeight: 34, padding: '2px 10px', fontSize: 12 }}
                  onClick={() => setSelectedIds(exportableList.map((x) => x.id))}
                >
                  {isArabic ? 'الكل' : 'All'}
                </button>
                <button
                  type="button"
                  className="btn btn-outline"
                  style={{ minHeight: 34, padding: '2px 10px', fontSize: 12 }}
                  onClick={() => setSelectedIds([])}
                >
                  {isArabic ? 'إلغاء' : 'None'}
                </button>
              </div>
            </div>

            {exportableList.length === 0 ? (
              <div className="surface-soft" style={{ padding: 18, borderRadius: 12, textAlign: 'center' }}>
                <span className="xs muted">
                  {isArabic
                    ? 'لا توجد عناصر لتصديرها بعد. يمكنك تنزيل قالب جاهز لتعبئته بسرعة.'
                    : 'No items to export yet. You can download a starter template to fill in offline.'}
                </span>
              </div>
            ) : (
              <div className="stack-xs" style={{ maxHeight: 230, overflowY: 'auto', gap: 6 }}>
                {mode === 'LESSONS' || mode === 'BUNDLE'
                  ? lessons.map((l) => {
                      const key = mode === 'BUNDLE' ? `L:${l.id}` : l.id;
                      return (
                        <label
                          key={key}
                          className="surface-soft row"
                          style={{
                            padding: '9px 12px',
                            borderRadius: 10,
                            gap: 10,
                            cursor: 'pointer',
                            border: '1px solid var(--outline)',
                          }}
                        >
                          <input
                            type="checkbox"
                            checked={selectedSet.has(key)}
                            onChange={() => toggleId(key)}
                          />
                          <BookOpen size={14} style={{ color: 'var(--primary)', flexShrink: 0 }} aria-hidden="true" />
                          <span className="small strong" dir="auto" style={{ flex: 1, minWidth: 0 }}>
                            {l.title}
                          </span>
                          <span className="xs muted">
                            {l.vocab.length} {isArabic ? 'مفردة' : 'vocab'}
                          </span>
                        </label>
                      );
                    })
                  : null}
                {mode === 'QUIZZES' || mode === 'BUNDLE'
                  ? quizzes.map((q) => {
                      const key = mode === 'BUNDLE' ? `Q:${q.id}` : q.id;
                      return (
                        <label
                          key={key}
                          className="surface-soft row"
                          style={{
                            padding: '9px 12px',
                            borderRadius: 10,
                            gap: 10,
                            cursor: 'pointer',
                            border: '1px solid var(--outline)',
                          }}
                        >
                          <input
                            type="checkbox"
                            checked={selectedSet.has(key)}
                            onChange={() => toggleId(key)}
                          />
                          <ListChecks size={14} style={{ color: 'var(--primary)', flexShrink: 0 }} aria-hidden="true" />
                          <span className="small strong" dir="auto" style={{ flex: 1, minWidth: 0 }}>
                            {q.title}
                          </span>
                          <span className="xs muted">
                            {q.questions.length} {isArabic ? 'سؤال/شريحة' : 'items'}
                          </span>
                        </label>
                      );
                    })
                  : null}
                {mode === 'PLAYLIST'
                  ? playlistItems.map((p) => {
                      const { label, Icon } = kindBadgeLabel(p.kind, isArabic);
                      return (
                        <label
                          key={p.id}
                          className="surface-soft row"
                          style={{
                            padding: '9px 12px',
                            borderRadius: 10,
                            gap: 10,
                            cursor: 'pointer',
                            border: '1px solid var(--outline)',
                          }}
                        >
                          <input
                            type="checkbox"
                            checked={selectedSet.has(p.id)}
                            onChange={() => toggleId(p.id)}
                          />
                          <Icon size={14} style={{ color: 'var(--primary)', flexShrink: 0 }} aria-hidden="true" />
                          <span className="small strong" dir="auto" style={{ flex: 1, minWidth: 0 }}>
                            {p.title}
                          </span>
                          <span className="xs muted">{label}</span>
                        </label>
                      );
                    })
                  : null}
              </div>
            )}

            <div className="row" style={{ gap: 8, flexWrap: 'wrap', justifyContent: 'space-between' }}>
              <button
                type="button"
                className="btn btn-outline"
                style={{ minHeight: 42 }}
                data-testid="pack-download-template-btn"
                onClick={handleDownloadTemplate}
              >
                <FileJson size={15} aria-hidden="true" />
                <span>{isArabic ? 'تنزيل قالب' : 'Starter Template'}</span>
              </button>

              <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn btn-outline"
                  style={{ minHeight: 42 }}
                  disabled={selectedIds.length === 0 && mode !== 'BUNDLE'}
                  onClick={() => void handleCopyJson()}
                >
                  {copied ? <Check size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}
                  <span>{copied ? (isArabic ? 'تم النسخ' : 'Copied') : (isArabic ? 'نسخ JSON' : 'Copy JSON')}</span>
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  style={{ minHeight: 42 }}
                  disabled={selectedIds.length === 0 && mode !== 'BUNDLE'}
                  data-testid="pack-export-download-btn"
                  onClick={handleDownload}
                >
                  <Download size={15} aria-hidden="true" />
                  <span>{isArabic ? 'تنزيل الملف' : `Download ${TUTOR_PACK_EXTENSION}`}</span>
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="stack-sm">
            <div
              className={`pack-dropzone${dragging ? ' is-dragging' : ''}`}
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                handleFile(e.dataTransfer.files?.[0]);
              }}
              onClick={() => fileInputRef.current?.click()}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  fileInputRef.current?.click();
                }
              }}
              data-testid="pack-import-dropzone"
            >
              <Upload size={26} style={{ color: 'var(--primary)' }} aria-hidden="true" />
              <strong className="small">
                {isArabic
                  ? 'اسحب وأفلت ملف .lingoclub.json هنا أو اضغط للاختيار'
                  : 'Drop a .lingoclub.json file here, or tap to browse'}
              </strong>
              <span className="xs muted">
                {isArabic
                  ? 'فحص تلقائي للصيغة والإصدار والروابط حتى 1.5 ميجابايت'
                  : 'Validates JSON syntax, format, version & URLs automatically (max 1.5 MB)'}
              </span>
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,.lingoclub.json,application/json"
                style={{ display: 'none' }}
                data-testid="pack-import-file-input"
                onChange={(e) => {
                  handleFile(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
            </div>

            {fileName ? (
              <div className="pack-file-badge" data-testid="pack-file-badge">
                <div className="row" style={{ gap: 7, minWidth: 0 }}>
                  <FileJson size={15} style={{ color: 'var(--primary)', flexShrink: 0 }} aria-hidden="true" />
                  <span className="xs strong mono" dir="ltr" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {fileName}
                  </span>
                  {validation ? (
                    <span className="xs muted mono" dir="ltr">
                      ({formatPackSizeBytes(validation.byteSize)})
                    </span>
                  ) : null}
                </div>
                <button
                  type="button"
                  className="btn-icon"
                  aria-label={isArabic ? 'مسح الملف' : 'Clear file'}
                  onClick={clearImport}
                >
                  <X size={15} />
                </button>
              </div>
            ) : null}

            <div className="row-between" style={{ gap: 8, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn btn-outline"
                style={{ minHeight: 38, fontSize: 12 }}
                onClick={() => setPasteExpanded((v) => !v)}
              >
                {pasteExpanded
                  ? (isArabic ? 'إخفاء اللصق اليدوي' : 'Hide Paste Box')
                  : (isArabic ? 'أو الصق محتوى JSON' : 'Or Paste JSON')}
              </button>
              <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn btn-outline"
                  style={{ minHeight: 38, fontSize: 12 }}
                  onClick={() => {
                    const sample =
                      mode === 'LESSONS'
                        ? buildStarterLessonTemplateJson()
                        : mode === 'QUIZZES'
                        ? buildStarterQuizTemplateJson()
                        : mode === 'BUNDLE'
                        ? serializeSessionBundlePack({
                            title: 'Airport Check-In Starter Pack',
                            includeSchemaRef: true,
                            lessons: validateTutorPackJson(buildStarterLessonTemplateJson()).pack?.lessons || [],
                            quizzes: validateTutorPackJson(buildStarterQuizTemplateJson()).pack?.quizzes || [],
                            playlistItems: validateTutorPackJson(buildStarterPlaylistTemplateJson()).pack?.playlistItems || [],
                          })
                        : buildStarterPlaylistTemplateJson();
                    validateAndPreview(sample, `example${TUTOR_PACK_EXTENSION}`);
                  }}
                  data-testid="pack-load-example-btn"
                >
                  <FileJson size={14} aria-hidden="true" />
                  <span>{isArabic ? 'تجربة قالب جاهز' : 'Preview Example'}</span>
                </button>
                <a
                  href={TUTOR_PACK_SCHEMA_PATH}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn btn-outline"
                  style={{ minHeight: 38, fontSize: 12, textDecoration: 'none' }}
                >
                  <span>{isArabic ? 'مخطط VS Code' : 'VS Code Schema'}</span>
                </a>
                <a
                  href="/docs"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn btn-outline"
                  style={{ minHeight: 38, fontSize: 12, textDecoration: 'none' }}
                  data-testid="pack-docs-link"
                >
                  <BookOpen size={14} aria-hidden="true" />
                  <span>{isArabic ? 'دليل الخصائص' : 'Docs'}</span>
                </a>
              </div>
            </div>

            {pasteExpanded ? (
              <textarea
                className="field mono"
                dir="ltr"
                rows={5}
                value={rawText}
                onChange={(e) => validateAndPreview(e.target.value, fileName || 'pasted.lingoclub.json')}
                placeholder={'{\n  "format": "lingoclub-pack",\n  "version": 1,\n  ...\n}'}
                data-testid="pack-import-paste-input"
              />
            ) : null}

            {validation ? (
              <div
                className={`pack-validator-panel${validation.valid ? ' is-valid' : ' is-invalid'}`}
                role={validation.valid ? 'status' : 'alert'}
                data-testid="pack-validator-report"
              >
                <div className="row-between" style={{ gap: 8, flexWrap: 'wrap' }}>
                  <div className="row" style={{ gap: 7, alignItems: 'center' }}>
                    {validation.valid ? (
                      <ShieldCheck size={17} style={{ color: 'var(--tertiary)', flexShrink: 0 }} aria-hidden="true" />
                    ) : (
                      <AlertTriangle size={17} style={{ color: 'var(--secondary)', flexShrink: 0 }} aria-hidden="true" />
                    )}
                    <strong className="small">
                      {validation.valid
                        ? (isArabic ? 'ملف صالح وجاهز للاستيراد' : 'Valid .lingoclub.json — Ready to Import')
                        : (isArabic ? 'فشل التحقق من الملف' : 'Validation Failed')}
                    </strong>
                  </div>
                  {validation.pack ? (
                    <span
                      className="badge-pill"
                      style={{ background: 'var(--tertiary-soft)', color: 'var(--on-tertiary-soft)' }}
                    >
                      {validation.pack.kind}
                    </span>
                  ) : null}
                </div>

                <div className="pack-check-row" data-testid="pack-validator-checks">
                  {validation.checks.map((check) => (
                    <span
                      key={check.key}
                      className={`pack-check-chip${check.ok ? ' is-ok' : ' is-fail'}`}
                    >
                      {check.ok ? (
                        <CheckCircle2 size={12} aria-hidden="true" />
                      ) : (
                        <XCircle size={12} aria-hidden="true" />
                      )}
                      <span>{checkLabel(check.key, isArabic)}</span>
                      {check.detail ? (
                        <bdi dir="ltr" className="mono" style={{ opacity: 0.86 }}>
                          · {check.detail}
                        </bdi>
                      ) : null}
                    </span>
                  ))}
                </div>

                {validation.errors.length > 0 ? (
                  <div className="stack-xs" style={{ gap: 3 }}>
                    {validation.errors.map((err, i) => (
                      <span key={i} className="xs strong" style={{ color: 'var(--secondary)' }}>
                        • {err}
                      </span>
                    ))}
                  </div>
                ) : null}

                {validation.warnings.length > 0 ? (
                  <div className="stack-xs" style={{ gap: 2 }}>
                    {validation.warnings.map((w, i) => (
                      <span key={i} className="xs" style={{ color: 'var(--accent)' }}>
                        • {w}
                      </span>
                    ))}
                  </div>
                ) : null}
              </div>
            ) : null}

            {parsedPack ? (
              <div
                className="surface-soft stack-xs"
                style={{
                  padding: '12px 14px',
                  borderRadius: 12,
                  border: '1px solid var(--outline)',
                  gap: 8,
                }}
                data-testid="pack-import-preview"
              >
                <div className="row-between" style={{ gap: 8, flexWrap: 'wrap' }}>
                  <strong className="small" dir="auto">{parsedPack.title}</strong>
                  <span className="xs muted mono" dir="ltr">
                    {validation?.counts.lessons ? `${validation.counts.lessons}L ` : ''}
                    {validation?.counts.quizzes ? `${validation.counts.quizzes}Q ` : ''}
                    {validation?.counts.playlistItems ? `${validation.counts.playlistItems}P` : ''}
                  </span>
                </div>

                <div className="stack-xs" style={{ maxHeight: 170, overflowY: 'auto', gap: 4 }}>
                  {mode === 'LESSONS' || mode === 'BUNDLE'
                    ? parsedPack.lessons.map((l, idx) => (
                        <div key={`l-${idx}`} className="row xs" style={{ gap: 6 }}>
                          <BookOpen size={13} style={{ color: 'var(--primary)', flexShrink: 0 }} aria-hidden="true" />
                          <strong dir="auto">{l.title}</strong>
                          <span className="muted">({l.vocab.length} {isArabic ? 'مفردة' : 'vocab'})</span>
                        </div>
                      ))
                    : null}
                  {mode === 'QUIZZES' || mode === 'BUNDLE'
                    ? parsedPack.quizzes.map((q, idx) => (
                        <div key={`q-${idx}`} className="row xs" style={{ gap: 6 }}>
                          <ListChecks size={13} style={{ color: 'var(--primary)', flexShrink: 0 }} aria-hidden="true" />
                          <strong dir="auto">{q.title}</strong>
                          <span className="muted">({q.questions.length} {isArabic ? 'سؤال/شريحة' : 'items'})</span>
                        </div>
                      ))
                    : null}
                  {mode === 'PLAYLIST'
                    ? parsedPack.playlistItems.map((p) => {
                        const { label, Icon } = kindBadgeLabel(p.kind, isArabic);
                        const extras = [
                          p.imageUrl ? (isArabic ? 'صورة' : 'img') : '',
                          p.slides?.length ? `${p.slides.length} ${isArabic ? 'شرائح' : 'slides'}` : '',
                          p.attachments?.length ? `${p.attachments.length} ${isArabic ? 'ملفات' : 'links'}` : '',
                        ].filter(Boolean);
                        return (
                          <div key={p.id} className="row xs" style={{ gap: 6, flexWrap: 'wrap' }}>
                            <Icon size={13} style={{ color: 'var(--primary)', flexShrink: 0 }} aria-hidden="true" />
                            <span className="muted">{label}:</span>
                            <strong dir="auto">{p.title}</strong>
                            {extras.length > 0 ? <span className="muted">[{extras.join(' · ')}]</span> : null}
                            {!p.visibleToStudents ? (
                              <span className="muted">({isArabic ? 'مخفي' : 'hidden'})</span>
                            ) : null}
                          </div>
                        );
                      })
                    : null}
                  {mode === 'BUNDLE' && parsedPack.playlistItems.length > 0 ? (
                    <div className="xs muted" style={{ paddingTop: 4 }}>
                      {isArabic
                        ? `• سيتم حفظ ${parsedPack.playlistItems.length} عنصر كقائمة جلسة جاهزة قابلة لإعادة الاستخدام عند بدء جلسة مباشرة.`
                        : `• ${parsedPack.playlistItems.length} playlist item(s) will be saved as a reusable chamber session preset (pick it in Start Live Session).`}
                    </div>
                  ) : null}
                </div>

                {mode === 'LESSONS' || mode === 'QUIZZES' || mode === 'BUNDLE' ? (
                  <label className="row small" style={{ gap: 8, cursor: 'pointer', marginTop: 4 }}>
                    <input
                      type="checkbox"
                      checked={importAsDraft}
                      onChange={(e) => setImportAsDraft(e.target.checked)}
                    />
                    <span>
                      {isArabic
                        ? 'استيراد العناصر كمسودات للمراجعة قبل النشر'
                        : 'Import items as drafts to review before publishing'}
                    </span>
                  </label>
                ) : (
                  <div className="row" style={{ gap: 14, flexWrap: 'wrap', marginTop: 4 }}>
                    <label className="row small" style={{ gap: 6, cursor: 'pointer' }}>
                      <input
                        type="radio"
                        name="playlist-import-mode"
                        checked={!replaceExisting}
                        onChange={() => setReplaceExisting(false)}
                      />
                      <span>{isArabic ? 'إضافة للقائمة الحالية' : 'Append to current'}</span>
                    </label>
                    <label className="row small" style={{ gap: 6, cursor: 'pointer' }}>
                      <input
                        type="radio"
                        name="playlist-import-mode"
                        checked={replaceExisting}
                        onChange={() => setReplaceExisting(true)}
                      />
                      <span>{isArabic ? 'استبدال القائمة الحالية' : 'Replace current'}</span>
                    </label>
                  </div>
                )}
              </div>
            ) : null}

            <div className="tutor-modal-footer">
              <button type="button" className="btn btn-outline" onClick={onClose} disabled={importing}>
                {isArabic ? 'إلغاء' : 'Cancel'}
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={!parsedPack || importing}
                data-testid="pack-import-confirm-btn"
                onClick={() => void handleCommitImport()}
              >
                <Upload size={15} aria-hidden="true" />
                <span>
                  {importing
                    ? '...'
                    : parsedPack
                    ? mode === 'LESSONS'
                      ? (isArabic ? `استيراد (${parsedPack.lessons.length})` : `Import ${parsedPack.lessons.length} Lessons`)
                      : mode === 'QUIZZES'
                      ? (isArabic ? `استيراد (${parsedPack.quizzes.length})` : `Import ${parsedPack.quizzes.length} Quizzes`)
                      : mode === 'BUNDLE'
                      ? (isArabic ? 'إعداد القاعة الآن' : 'Setup Classroom Now')
                      : (isArabic ? `استيراد (${parsedPack.playlistItems.length})` : `Import ${parsedPack.playlistItems.length} Items`)
                    : (isArabic ? 'استيراد' : 'Import')}
                </span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
};
