import React, { Suspense, lazy, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowDown,
  ArrowUp,
  BookMarked,
  BookOpen,
  BookmarkPlus,
  Captions,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  FileJson,
  FileText,
  Gamepad2,
  Hand,
  Image as ImageIcon,
  Layers,
  ListChecks,
  ListMusic,
  Lock,
  Mic,
  MicOff,
  Pencil,
  Play,
  Plus,
  Presentation,
  Sparkles,
  Square,
  Theater,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import type {
  ClassroomPlaylistAttachment,
  ClassroomPlaylistItem,
  ClassroomPlaylistItemKind,
  ClassroomPlaylistSlide,
  ClassroomPlaylistStepTag,
  ClassroomPresenceUser,
  ClassroomSpeakingAccess,
  TutorGamePack,
  TutorLesson,
  TutorPlaylistPreset,
  TutorQuiz,
  TutorRoleplay,
} from '../../types/tutor';
import {
  MAX_PLAYLIST_BODY_LENGTH,
  MAX_PLAYLIST_SPEAKER_LENGTH,
  MAX_PLAYLIST_TITLE_LENGTH,
  filterPlaylistForViewer,
  sanitizeMediaUrl,
  sanitizePlaylistAttachments,
  sanitizePlaylistItemId,
  sanitizePlaylistSlides,
} from '../../utils/classroomPlaylist';
import {
  PLAYLIST_STEP_ORDER,
  buildPlaylistFromLesson,
  getGamesForLesson,
  getPlaylistProgressSummary,
  getQuizzesForLesson,
  getStepTagMeta,
  inferStepTagFromKind,
  mergePlaylistPresets,
} from '../../utils/lessonPlaylistLinks';
import { TranslatableText } from '../TranslatableText';
import { useUnknownWords } from '../../services/unknownWordsService';
import { PlaylistMediaViewer } from './PlaylistMediaViewer';
import { PlaylistSlideAndAttachmentBuilder } from './PlaylistSlideAndAttachmentBuilder';

const TutorPackIOModal = lazy(() =>
  import('./TutorPackIOModal').then((m) => ({ default: m.TutorPackIOModal })),
);

function speakPreviewWord(text: string): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = /[\u0600-\u06FF]/.test(text) ? 'ar-SA' : 'en-US';
    utter.rate = 0.92;
    window.speechSynthesis.speak(utter);
  } catch {
    // ignore speech synthesis errors
  }
}

interface PlaylistEditorDraft {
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

const BLANK_DRAFT: PlaylistEditorDraft = {
  kind: 'TRANSCRIPT',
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
      return { label: isArabic ? 'وسائط / ملف' : 'Media / File', Icon: ImageIcon };
    default:
      return { label: isArabic ? 'ملاحظة' : 'Note', Icon: FileText };
  }
}

export const LivePlaylistPanel: React.FC<{
  sessionTitle: string;
  items: ClassroomPlaylistItem[];
  spotlightItemId: string;
  presence: ClassroomPresenceUser[];
  allowedSpeakers: string[];
  openMic: boolean;
  currentUid: string;
  isManager: boolean;
  isArabic: boolean;
  lessons?: TutorLesson[];
  quizzes: TutorQuiz[];
  roleplays: TutorRoleplay[];
  games: TutorGamePack[];
  presets?: TutorPlaylistPreset[];
  onSaveAsPreset?: (
    title: string,
    linkedLessonId: string,
    items: ClassroomPlaylistItem[],
  ) => Promise<string | void>;
  myHandRaised: boolean;
  onToggleHand: () => void;
  onOpenUnknownWords: () => void;
  onLaunchQuiz: (quiz: TutorQuiz) => void;
  onLaunchRoleplay: (roleplay: TutorRoleplay) => void;
  onLaunchGame: (game: TutorGamePack) => void;
  sendWs: (payload: Record<string, unknown>) => void;
  onNotify?: (msg: string, kind?: 'info' | 'badge' | 'error') => void;
}> = ({
  sessionTitle,
  items,
  spotlightItemId,
  presence,
  allowedSpeakers,
  openMic,
  currentUid,
  isManager,
  isArabic,
  lessons = [],
  quizzes,
  roleplays,
  games,
  presets = [],
  onSaveAsPreset,
  myHandRaised,
  onToggleHand,
  onOpenUnknownWords,
  onLaunchQuiz,
  onLaunchRoleplay,
  onLaunchGame,
  sendWs,
  onNotify,
}) => {
  const { words: unknownWords } = useUnknownWords(currentUid);
  const [editorOpen, setEditorOpen] = useState(false);
  const [draft, setDraft] = useState<PlaylistEditorDraft>(BLANK_DRAFT);
  const [packModalOpen, setPackModalOpen] = useState(false);
  const [fromLessonOpen, setFromLessonOpen] = useState(false);
  const [savePresetOpen, setSavePresetOpen] = useState(false);
  const [presetTitleDraft, setPresetTitleDraft] = useState('');
  const [presetLessonIdDraft, setPresetLessonIdDraft] = useState('');
  const [savingPreset, setSavingPreset] = useState(false);
  const [loadSavedOpen, setLoadSavedOpen] = useState(false);
  const [selectedPresetIds, setSelectedPresetIds] = useState<string[]>([]);
  const [replaceWithSaved, setReplaceWithSaved] = useState(false);
  const [selectedBundleLessonId, setSelectedBundleLessonId] = useState('');
  const [selectedBundleRoleplayId, setSelectedBundleRoleplayId] = useState('');
  const [bundleRevealNow, setBundleRevealNow] = useState(true);
  const [bundleReplaceExisting, setBundleReplaceExisting] = useState(false);
  const [lessonFilterId, setLessonFilterId] = useState<string>('ALL');
  const [peekLesson, setPeekLesson] = useState<TutorLesson | null>(null);

  const lessonById = useMemo(
    () => new Map(lessons.map((l) => [l.id, l])),
    [lessons],
  );

  const sortedAllItems = useMemo(
    () => [...items].sort((a, b) => a.order - b.order || a.createdAtMs - b.createdAtMs),
    [items],
  );

  const progress = useMemo(
    () => getPlaylistProgressSummary(sortedAllItems, spotlightItemId),
    [sortedAllItems, spotlightItemId],
  );

  const linkedLessonIdsInPlaylist = useMemo(() => {
    const ids = new Set<string>();
    for (const it of sortedAllItems) {
      if (it.lessonId && lessonById.has(it.lessonId)) ids.add(it.lessonId);
    }
    return [...ids];
  }, [sortedAllItems, lessonById]);

  const rawVisibleItems = useMemo(
    () => filterPlaylistForViewer(items, spotlightItemId, isManager).visibleItems,
    [items, spotlightItemId, isManager],
  );

  const visibleItems = useMemo(() => {
    if (lessonFilterId === 'ALL' || !linkedLessonIdsInPlaylist.includes(lessonFilterId)) {
      return rawVisibleItems;
    }
    return rawVisibleItems.filter((it) => it.lessonId === lessonFilterId);
  }, [rawVisibleItems, lessonFilterId, linkedLessonIdsInPlaylist]);

  const stepSpotlight = (direction: -1 | 1) => {
    if (!isManager || sortedAllItems.length === 0) return;
    let nextIdx: number;
    if (progress.activeIndex < 0) {
      nextIdx = direction > 0 ? 0 : sortedAllItems.length - 1;
    } else {
      nextIdx = Math.max(0, Math.min(sortedAllItems.length - 1, progress.activeIndex + direction));
    }
    const target = sortedAllItems[nextIdx];
    if (!target) return;
    if (!target.visibleToStudents) {
      sendWs({ type: 'playlist:visibility', itemId: target.id, visible: true });
    }
    sendWs({ type: 'playlist:spotlight', itemId: target.id });
  };

  const handleInsertFromLesson = () => {
    if (!isManager) return;
    const lesson = lessons.find((l) => l.id === selectedBundleLessonId) || lessons[0];
    if (!lesson) return;
    const linkedQuizzes = getQuizzesForLesson(quizzes, lesson.id);
    const linkedGames = getGamesForLesson(games, lesson.id);
    const linkedRoleplay = selectedBundleRoleplayId
      ? roleplays.find((r) => r.id === selectedBundleRoleplayId)
      : undefined;
    if (bundleReplaceExisting) {
      if (spotlightItemId) sendWs({ type: 'playlist:spotlight', itemId: '' });
      for (const existing of items) {
        sendWs({ type: 'playlist:delete', itemId: existing.id });
      }
    }
    const generated = buildPlaylistFromLesson(lesson, linkedQuizzes, {
      authorUid: currentUid,
      startOrder: bundleReplaceExisting ? 0 : items.length,
      revealImmediately: bundleRevealNow,
      linkedGames,
      linkedRoleplays: linkedRoleplay ? [linkedRoleplay] : [],
      isArabic,
    });
    generated.forEach((item) => {
      sendWs({ type: 'playlist:upsert', item });
    });
    setFromLessonOpen(false);
    setSelectedBundleLessonId('');
    setSelectedBundleRoleplayId('');
    setBundleReplaceExisting(false);
    onNotify?.(
      isArabic
        ? `تمت إضافة ${generated.length} خطوات من درس "${lesson.title}"`
        : `Added ${generated.length} interactive steps from "${lesson.title}"`,
      'badge',
    );
  };

  const handleSaveAsPreset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isManager || !onSaveAsPreset || items.length === 0) return;
    const cleanTitle = presetTitleDraft.trim().slice(0, 80);
    if (!cleanTitle) return;
    setSavingPreset(true);
    try {
      await onSaveAsPreset(cleanTitle, presetLessonIdDraft, sortedAllItems);
      setSavePresetOpen(false);
      setPresetTitleDraft('');
      setPresetLessonIdDraft('');
      onNotify?.(
        isArabic
          ? `تم حفظ "${cleanTitle}" في تبويب قوائم التشغيل ولن تُفقد بعد إنهاء الجلسة.`
          : `Saved "${cleanTitle}" to the Playlists tab — it stays intact after ending this session.`,
        'badge',
      );
    } catch {
      onNotify?.(
        isArabic ? 'تعذّر حفظ القائمة. حاول مرة أخرى.' : 'Could not save playlist preset. Please try again.',
        'error',
      );
    } finally {
      setSavingPreset(false);
    }
  };

  const toggleSavedPresetId = (presetId: string) => {
    setSelectedPresetIds((prev) =>
      prev.includes(presetId) ? prev.filter((id) => id !== presetId) : [...prev, presetId],
    );
  };

  const handleLoadSavedPresets = () => {
    if (!isManager || selectedPresetIds.length === 0) return;
    const orderedPresets = selectedPresetIds
      .map((id) => presets.find((p) => p.id === id))
      .filter((p): p is TutorPlaylistPreset => Boolean(p));
    if (orderedPresets.length === 0) return;
    if (replaceWithSaved) {
      if (spotlightItemId) sendWs({ type: 'playlist:spotlight', itemId: '' });
      for (const existing of items) {
        sendWs({ type: 'playlist:delete', itemId: existing.id });
      }
    }
    const merged = mergePlaylistPresets(orderedPresets, currentUid);
    const baseOrder = replaceWithSaved ? 0 : items.length;
    merged.forEach((item, idx) => {
      sendWs({
        type: 'playlist:upsert',
        item: {
          ...item,
          order: baseOrder + idx,
        },
      });
    });
    setLoadSavedOpen(false);
    setSelectedPresetIds([]);
    setReplaceWithSaved(false);
    onNotify?.(
      isArabic
        ? `تم تحميل ${merged.length} عنصر من ${orderedPresets.length} قوائم محفوظة.`
        : `Loaded ${merged.length} items from ${orderedPresets.length} saved playlist${orderedPresets.length === 1 ? '' : 's'}.`,
      'badge',
    );
  };

  const canSpeak = isManager || openMic || allowedSpeakers.includes(currentUid);
  const raisedStudents = useMemo(
    () => presence.filter((p) => p.handRaised && !allowedSpeakers.includes(p.uid)),
    [presence, allowedSpeakers],
  );

  const openNewItem = (defaultKind: ClassroomPlaylistItemKind = 'TRANSCRIPT') => {
    setDraft({
      ...BLANK_DRAFT,
      kind: defaultKind,
      visibleToStudents: defaultKind === 'SPEAKING' ? false : true,
    });
    setEditorOpen(true);
  };

  const openEditItem = (item: ClassroomPlaylistItem) => {
    setDraft({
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
      slides: (item.slides || []).map((s) => ({
        ...s,
        bullets: s.bullets ? [...s.bullets] : [],
      })),
      speakingAccess: item.speakingAccess || 'APPROVED_ONLY',
      visibleToStudents: item.visibleToStudents,
    });
    setEditorOpen(true);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isManager) return;
    const title = draft.title.trim().slice(0, MAX_PLAYLIST_TITLE_LENGTH);
    if (!title) return;
    const now = Date.now();
    const id = draft.id ? draft.id : sanitizePlaylistItemId('');
    const existing = draft.id ? items.find((x) => x.id === draft.id) : undefined;
    const payload: ClassroomPlaylistItem = {
      id,
      kind: draft.kind,
      title,
      visibleToStudents: draft.visibleToStudents,
      order: existing ? existing.order : items.length,
      createdByUid: currentUid,
      createdAtMs: now,
      updatedAtMs: now,
    };
    const body = draft.body.slice(0, MAX_PLAYLIST_BODY_LENGTH);
    if (body.trim()) payload.body = body;
    const speaker = draft.speaker.trim().slice(0, MAX_PLAYLIST_SPEAKER_LENGTH);
    if (speaker) payload.speaker = speaker;
    if (draft.refId) payload.refId = draft.refId;
    if (draft.lessonId) payload.lessonId = draft.lessonId;
    if (draft.stepTag) payload.stepTag = draft.stepTag;
    const safeImg = sanitizeMediaUrl(draft.imageUrl);
    if (safeImg) payload.imageUrl = safeImg;
    if (draft.mediaCaption.trim()) payload.mediaCaption = draft.mediaCaption.trim().slice(0, 200);
    const cleanAtts = sanitizePlaylistAttachments(draft.attachments);
    if (cleanAtts.length > 0) payload.attachments = cleanAtts;
    const cleanSlides = sanitizePlaylistSlides(draft.slides);
    if (cleanSlides.length > 0) payload.slides = cleanSlides;
    if (draft.kind === 'SPEAKING') payload.speakingAccess = draft.speakingAccess;

    sendWs({ type: 'playlist:upsert', item: payload });
    setEditorOpen(false);
    setDraft(BLANK_DRAFT);
  };

  const renderRefPicker = () => {
    if (draft.kind === 'QUIZ') {
      return (
        <label className="stack-xs">
          <span className="xs strong">{isArabic ? 'ربط باختبار من القاعة' : 'Link Chamber Quiz'}</span>
          <select
            className="field"
            value={draft.refId}
              onChange={(e) => {
              const qz = quizzes.find((q) => q.id === e.target.value);
              setDraft((prev) => ({
                ...prev,
                refId: e.target.value,
                title: prev.title || qz?.title || '',
                lessonId: prev.lessonId || qz?.linkedLessonId || '',
                stepTag: prev.stepTag || 'QUIZ',
              }));
            }}
          >
            <option value="">{isArabic ? 'اختياري...' : 'Optional...'}</option>
            {quizzes.map((q) => {
              const lsn = q.linkedLessonId ? lessonById.get(q.linkedLessonId) : undefined;
              return (
                <option key={q.id} value={q.id}>
                  {q.title}{lsn ? ` — [${lsn.title}]` : ''}
                </option>
              );
            })}
          </select>
        </label>
      );
    }
    if (draft.kind === 'ROLEPLAY') {
      return (
        <label className="stack-xs">
          <span className="xs strong">{isArabic ? 'ربط بمشهد تمثيل أدوار' : 'Link Roleplay'}</span>
          <select
            className="field"
            value={draft.refId}
            onChange={(e) => {
              const rp = roleplays.find((r) => r.id === e.target.value);
              setDraft((prev) => ({
                ...prev,
                refId: e.target.value,
                title: prev.title || rp?.title || '',
                stepTag: prev.stepTag || 'PRACTICE',
              }));
            }}
          >
            <option value="">{isArabic ? 'اختياري...' : 'Optional...'}</option>
            {roleplays.map((r) => (
              <option key={r.id} value={r.id}>{r.title}</option>
            ))}
          </select>
        </label>
      );
    }
    if (draft.kind === 'GAME') {
      return (
        <label className="stack-xs">
          <span className="xs strong">{isArabic ? 'ربط بلعبة جماعية' : 'Link Game Pack'}</span>
          <select
            className="field"
            value={draft.refId}
            onChange={(e) => {
              const gm = games.find((g) => g.id === e.target.value);
              setDraft((prev) => ({
                ...prev,
                refId: e.target.value,
                title: prev.title || gm?.title || '',
                lessonId: prev.lessonId || gm?.linkedLessonId || '',
                stepTag: prev.stepTag || 'PRACTICE',
              }));
            }}
          >
            <option value="">{isArabic ? 'اختياري...' : 'Optional...'}</option>
            {games.map((g) => {
              const lsn = g.linkedLessonId ? lessonById.get(g.linkedLessonId) : undefined;
              return (
                <option key={g.id} value={g.id}>
                  {g.title}{lsn ? ` — [${lsn.title}]` : ''}
                </option>
              );
            })}
          </select>
        </label>
      );
    }
    return null;
  };

  return (
    <section
      className="card stack-sm"
      dir={isArabic ? 'rtl' : 'ltr'}
      data-testid="live-session-playlist"
    >
      <div className="row-between" style={{ gap: 8, flexWrap: 'wrap' }}>
        <div className="stack-xs" style={{ gap: 2, minWidth: 0 }}>
          <div className="row" style={{ gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
            <Captions size={17} style={{ color: 'var(--primary)', flexShrink: 0 }} />
            <strong className="small">
              {isArabic ? 'قائمة أنشطة الجلسة والنصوص' : 'Session Playlist & Transcripts'}
            </strong>
            {spotlightItemId ? (
              <span className="playlist-spotlight-badge" data-testid="playlist-spotlight-indicator">
                <Sparkles size={11} aria-hidden="true" />
                <span>{isArabic ? 'وضع التركيز نشط' : 'Spotlight active'}</span>
              </span>
            ) : null}
          </div>
          <span className="xs muted">
            {isArabic
              ? 'اضغط على أي كلمة في النص الصوتي لترجمتها وسماع نطقها أو إضافتها إلى كلماتك غير المعروفة.'
              : 'Tap any word in a live transcript for instant 19K+ dictionary translation, pronunciation, and Unknown Words saving.'}
          </span>
        </div>

        <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn-outline"
            style={{ minHeight: 38, padding: '4px 11px', fontSize: 12 }}
            data-testid="open-unknown-words-btn"
            onClick={onOpenUnknownWords}
          >
            <BookMarked size={14} aria-hidden="true" />
            <span>
              {isArabic
                ? `غير معروفة (${unknownWords.length})`
                : `Unknown (${unknownWords.length})`}
            </span>
          </button>

          {isManager ? (
            <>
              {spotlightItemId ? (
                <button
                  type="button"
                  className="btn btn-outline"
                  style={{ minHeight: 38, padding: '4px 11px', fontSize: 12 }}
                  data-testid="clear-spotlight-btn"
                  onClick={() => sendWs({ type: 'playlist:spotlight', itemId: '' })}
                >
                  <X size={13} aria-hidden="true" />
                  <span>{isArabic ? 'إنهاء التركيز' : 'Exit Spotlight'}</span>
                </button>
              ) : null}
              <button
                type="button"
                className="btn btn-outline"
                style={{ minHeight: 40, padding: '4px 11px', fontSize: 12 }}
                data-testid="add-transcript-btn"
                onClick={() => openNewItem('TRANSCRIPT')}
              >
                <Captions size={14} aria-hidden="true" />
                <span>{isArabic ? '+ نص' : '+ Transcript'}</span>
              </button>
              <button
                type="button"
                className="btn btn-outline"
                style={{ minHeight: 40, padding: '4px 11px', fontSize: 12 }}
                data-testid="add-speaking-btn"
                onClick={() => openNewItem('SPEAKING')}
              >
                <Mic size={14} aria-hidden="true" />
                <span>{isArabic ? '+ تحدث' : '+ Speaking'}</span>
              </button>
              <button
                type="button"
                className="btn btn-outline"
                style={{ minHeight: 40, padding: '4px 11px', fontSize: 12 }}
                data-testid="add-slides-btn"
                onClick={() => openNewItem('SLIDES')}
              >
                <Presentation size={14} aria-hidden="true" />
                <span>{isArabic ? '+ شرائح' : '+ Slides'}</span>
              </button>
              <button
                type="button"
                className="btn btn-outline"
                style={{ minHeight: 40, padding: '4px 11px', fontSize: 12 }}
                aria-label={isArabic ? 'استيراد أو تصدير قائمة الجلسة' : 'Import / Export playlist'}
                data-testid="playlist-pack-io-btn"
                onClick={() => setPackModalOpen(true)}
              >
                <FileJson size={14} aria-hidden="true" />
                <span>{isArabic ? 'ملف' : 'Pack'}</span>
              </button>
              {lessons.length > 0 ? (
                <button
                  type="button"
                  className="btn btn-outline"
                  style={{ minHeight: 40, padding: '4px 11px', fontSize: 12, borderColor: 'var(--primary)', color: 'var(--primary)' }}
                  data-testid="playlist-from-lesson-btn"
                  onClick={() => {
                    setSelectedBundleLessonId((prev) => prev || lessons[0]?.id || '');
                    setFromLessonOpen((v) => !v);
                  }}
                >
                  <Layers size={14} aria-hidden="true" />
                  <span>{isArabic ? '+ من درس' : '+ From Lesson'}</span>
                </button>
              ) : null}
              {presets.length > 0 ? (
                <button
                  type="button"
                  className="btn btn-outline"
                  style={{ minHeight: 40, padding: '4px 11px', fontSize: 12 }}
                  data-testid="playlist-load-saved-btn"
                  onClick={() => {
                    setSavePresetOpen(false);
                    setFromLessonOpen(false);
                    setLoadSavedOpen((v) => !v);
                  }}
                >
                  <ListMusic size={14} aria-hidden="true" />
                  <span>{isArabic ? '+ قائمة محفوظة' : '+ Load Saved'}</span>
                </button>
              ) : null}
              {onSaveAsPreset && items.length > 0 ? (
                <button
                  type="button"
                  className="btn btn-outline"
                  style={{ minHeight: 40, padding: '4px 11px', fontSize: 12, borderColor: 'var(--tertiary)', color: 'var(--tertiary)' }}
                  data-testid="playlist-save-preset-btn"
                  onClick={() => {
                    setLoadSavedOpen(false);
                    setFromLessonOpen(false);
                    setPresetTitleDraft((prev) => prev || sessionTitle.slice(0, 80));
                    if (!presetLessonIdDraft && linkedLessonIdsInPlaylist.length === 1) {
                      setPresetLessonIdDraft(linkedLessonIdsInPlaylist[0]);
                    }
                    setSavePresetOpen((v) => !v);
                  }}
                >
                  <BookmarkPlus size={14} aria-hidden="true" />
                  <span>{isArabic ? 'حفظ كقائمة' : 'Save as Playlist'}</span>
                </button>
              ) : null}
              <button
                type="button"
                className="btn btn-primary"
                style={{ minHeight: 40, padding: '4px 12px', fontSize: 12 }}
                data-testid="add-playlist-item-btn"
                onClick={() => openNewItem('QUIZ')}
              >
                <Plus size={14} aria-hidden="true" />
                <span>{isArabic ? 'إضافة عنصر' : 'Add Item'}</span>
              </button>
            </>
          ) : null}
        </div>
      </div>

      {/* Guided Session Progress Stepper */}
      {progress.total > 0 ? (
        <div className="playlist-stepper-bar" data-testid="playlist-stepper-bar">
          <div className="row-between" style={{ gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <div className="row" style={{ gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
              <span className="xs strong mono tabular-nums">
                {progress.activeIndex >= 0
                  ? (isArabic
                      ? `الخطوة ${progress.activeIndex + 1} من ${progress.total}`
                      : `Step ${progress.activeIndex + 1} of ${progress.total}`)
                  : (isArabic
                      ? `${progress.visibleCount}/${progress.total} ظاهر للطلاب`
                      : `${progress.visibleCount}/${progress.total} visible`)}
              </span>
              {progress.activePhase ? (
                <span className={`playlist-phase-pill tone-${progress.activePhase.tone}`}>
                  {isArabic ? progress.activePhase.labelAr : progress.activePhase.labelEn}
                </span>
              ) : null}
              <span className="xs muted mono tabular-nums">{progress.pct}%</span>
            </div>

            {isManager && sortedAllItems.length > 0 ? (
              <div className="row" style={{ gap: 4 }}>
                <button
                  type="button"
                  className="btn btn-outline"
                  style={{ minHeight: 32, padding: '2px 9px', fontSize: 12 }}
                  disabled={progress.activeIndex <= 0}
                  onClick={() => stepSpotlight(-1)}
                  aria-label={isArabic ? 'الخطوة السابقة' : 'Previous step'}
                >
                  {isArabic ? <ChevronRight size={14} /> : <ChevronLeft size={14} />}
                  <span>{isArabic ? 'السابق' : 'Prev'}</span>
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  style={{ minHeight: 32, padding: '2px 10px', fontSize: 12 }}
                  disabled={progress.activeIndex >= sortedAllItems.length - 1}
                  onClick={() => stepSpotlight(1)}
                  aria-label={isArabic ? 'الخطوة التالية' : 'Next step'}
                >
                  <span>{progress.activeIndex < 0 ? (isArabic ? 'ابدأ' : 'Start') : (isArabic ? 'التالي' : 'Next')}</span>
                  {isArabic ? <ChevronLeft size={14} /> : <ChevronRight size={14} />}
                </button>
              </div>
            ) : null}
          </div>

          <div className="lesson-progress-track" aria-hidden="true">
            <div className="lesson-progress-fill" style={{ width: `${progress.pct}%` }} />
          </div>

          {linkedLessonIdsInPlaylist.length > 0 ? (
            <div className="row" style={{ gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
              <button
                type="button"
                className={`tutor-meta-chip tutor-meta-chip-action${lessonFilterId === 'ALL' ? ' is-selected' : ''}`}
                onClick={() => setLessonFilterId('ALL')}
              >
                {isArabic ? 'الكل' : 'All'} ({rawVisibleItems.length})
              </button>
              {linkedLessonIdsInPlaylist.map((lid) => {
                const lsn = lessonById.get(lid);
                if (!lsn) return null;
                return (
                  <button
                    key={lid}
                    type="button"
                    className={`tutor-meta-chip tutor-meta-chip-action${lessonFilterId === lid ? ' is-selected' : ''}`}
                    onClick={() => setLessonFilterId(lid)}
                  >
                    <BookOpen size={11} aria-hidden="true" />
                    <span dir="auto">{lsn.title}</span>
                  </button>
                );
              })}
            </div>
          ) : null}
        </div>
      ) : null}

      {/* Inline "Save Current Session Playlist as Permanent Preset" Drawer */}
      {isManager && savePresetOpen && onSaveAsPreset ? (
        <form
          onSubmit={handleSaveAsPreset}
          className="surface-soft stack-sm"
          data-testid="playlist-save-preset-drawer"
          style={{ padding: 14, borderRadius: 12, border: '1px solid var(--tertiary)' }}
        >
          <div className="row-between">
            <div className="row" style={{ gap: 6, alignItems: 'center' }}>
              <BookmarkPlus size={15} style={{ color: 'var(--tertiary)' }} aria-hidden="true" />
              <strong className="small">
                {isArabic ? 'حفظ القائمة بشكل دائم' : 'Save as Reusable Playlist'}
              </strong>
            </div>
            <button
              type="button"
              className="btn-icon"
              aria-label={isArabic ? 'إغلاق' : 'Close'}
              onClick={() => setSavePresetOpen(false)}
            >
              <X size={16} />
            </button>
          </div>
          <span className="xs muted">
            {isArabic
              ? `سيتم حفظ ${items.length} عناصر في تبويب "قوائم التشغيل" لتبقى متاحة بعد إنهاء الجلسة.`
              : `Saves all ${items.length} current items into the Playlists tab so nothing is lost when ending this session.`}
          </span>
          <div className={lessons.length > 0 ? 'grid-2' : 'stack-xs'} style={{ gap: 8 }}>
            <label className="stack-xs">
              <span className="xs strong">{isArabic ? 'اسم القائمة' : 'Playlist Name'}</span>
              <input
                className="field"
                dir="auto"
                maxLength={80}
                required
                data-testid="playlist-save-preset-title-input"
                value={presetTitleDraft}
                onChange={(e) => setPresetTitleDraft(e.target.value)}
                placeholder={isArabic ? 'مثال: خطة الأسبوع الثاني' : 'e.g. Week 2 Travel Class'}
              />
            </label>
            {lessons.length > 0 ? (
              <label className="stack-xs">
                <span className="xs strong">{isArabic ? 'ربط بدرس (اختياري)' : 'Assign to Lesson (optional)'}</span>
                <select
                  className="field"
                  value={presetLessonIdDraft}
                  onChange={(e) => setPresetLessonIdDraft(e.target.value)}
                >
                  <option value="">{isArabic ? 'بدون ربط بدرس' : 'General (no lesson)'}</option>
                  {lessons.map((l) => (
                    <option key={l.id} value={l.id}>{l.title}</option>
                  ))}
                </select>
              </label>
            ) : null}
          </div>
          <div className="row" style={{ gap: 8, justifyContent: 'flex-end' }}>
            <button type="button" className="btn btn-outline" onClick={() => setSavePresetOpen(false)}>
              {isArabic ? 'إلغاء' : 'Cancel'}
            </button>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={savingPreset || !presetTitleDraft.trim()}
              data-testid="playlist-save-preset-confirm-btn"
            >
              <BookmarkPlus size={14} aria-hidden="true" />
              <span>{savingPreset ? (isArabic ? 'جارٍ الحفظ...' : 'Saving...') : (isArabic ? 'حفظ دائم' : 'Save Playlist')}</span>
            </button>
          </div>
        </form>
      ) : null}

      {/* Inline "Load Saved Playlists" Multi-Select Drawer */}
      {isManager && loadSavedOpen && presets.length > 0 ? (
        <div
          className="surface-soft stack-sm"
          data-testid="playlist-load-saved-drawer"
          style={{ padding: 14, borderRadius: 12, border: '1px solid var(--primary)' }}
        >
          <div className="row-between">
            <div className="row" style={{ gap: 6, alignItems: 'center' }}>
              <ListMusic size={15} style={{ color: 'var(--primary)' }} aria-hidden="true" />
              <strong className="small">
                {isArabic ? 'إضافة قوائم محفوظة إلى الجلسة' : 'Load Saved Playlists into Session'}
              </strong>
            </div>
            <button
              type="button"
              className="btn-icon"
              aria-label={isArabic ? 'إغلاق' : 'Close'}
              onClick={() => setLoadSavedOpen(false)}
            >
              <X size={16} />
            </button>
          </div>
          <div className="stack-xs" style={{ maxHeight: 220, overflowY: 'auto', gap: 6 }}>
            {presets.map((preset) => {
              const orderIdx = selectedPresetIds.indexOf(preset.id);
              const isSelected = orderIdx >= 0;
              const linkedLsn = preset.linkedLessonId ? lessonById.get(preset.linkedLessonId) : undefined;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => toggleSavedPresetId(preset.id)}
                  className="row-between"
                  style={{
                    width: '100%',
                    textAlign: isArabic ? 'right' : 'left',
                    padding: '9px 11px',
                    borderRadius: 10,
                    border: `1px solid ${isSelected ? 'var(--primary)' : 'var(--border)'}`,
                    background: isSelected ? 'var(--primary-soft)' : 'var(--surface)',
                    cursor: 'pointer',
                    gap: 8,
                  }}
                >
                  <div className="row" style={{ gap: 8, minWidth: 0, alignItems: 'center' }}>
                    {isSelected ? (
                      <CheckSquare size={16} style={{ color: 'var(--primary)', flexShrink: 0 }} />
                    ) : (
                      <Square size={16} style={{ color: 'var(--muted)', flexShrink: 0 }} />
                    )}
                    <div className="stack-xs" style={{ gap: 1, minWidth: 0 }}>
                      <strong className="xs" dir="auto">{preset.title}</strong>
                      <span className="xs muted">
                        {preset.items.length} {isArabic ? 'عنصر' : preset.items.length === 1 ? 'item' : 'items'}
                        {linkedLsn ? ` · ${linkedLsn.title}` : ''}
                      </span>
                    </div>
                  </div>
                  {isSelected ? (
                    <span className="badge-pill mono" style={{ background: 'var(--primary)', color: '#fff' }}>
                      #{orderIdx + 1}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
          {items.length > 0 ? (
            <label className="row xs" style={{ gap: 6, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={replaceWithSaved}
                onChange={(e) => setReplaceWithSaved(e.target.checked)}
              />
              <span>{isArabic ? 'استبدال العناصر الحالية' : 'Replace current session items'}</span>
            </label>
          ) : null}
          <div className="row" style={{ gap: 8, justifyContent: 'flex-end' }}>
            <button type="button" className="btn btn-outline" onClick={() => setLoadSavedOpen(false)}>
              {isArabic ? 'إلغاء' : 'Cancel'}
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={selectedPresetIds.length === 0}
              data-testid="playlist-load-saved-confirm-btn"
              onClick={handleLoadSavedPresets}
            >
              <ListMusic size={14} aria-hidden="true" />
              <span>
                {isArabic
                  ? `إدراج (${selectedPresetIds.length})`
                  : `Load Selected (${selectedPresetIds.length})`}
              </span>
            </button>
          </div>
        </div>
      ) : null}

      {/* Inline "Generate Playlist From Lesson" Drawer */}
      {isManager && fromLessonOpen && lessons.length > 0 ? (
        <div
          className="surface-soft stack-sm"
          data-testid="playlist-from-lesson-drawer"
          style={{ padding: 14, borderRadius: 12, border: '1px solid var(--primary)' }}
        >
          <div className="row-between">
            <div className="row" style={{ gap: 6, alignItems: 'center' }}>
              <Layers size={15} style={{ color: 'var(--primary)' }} aria-hidden="true" />
              <strong className="small">
                {isArabic ? 'إنشاء قائمة تفاعلية من درس' : 'Generate Interactive Flow from Lesson'}
              </strong>
            </div>
            <button
              type="button"
              className="btn-icon"
              aria-label={isArabic ? 'إغلاق' : 'Close'}
              onClick={() => setFromLessonOpen(false)}
            >
              <X size={16} />
            </button>
          </div>

          {(() => {
            const activeLesson = lessons.find((l) => l.id === selectedBundleLessonId) || lessons[0];
            const linkedQ = activeLesson ? getQuizzesForLesson(quizzes, activeLesson.id) : [];
            const linkedG = activeLesson ? getGamesForLesson(games, activeLesson.id) : [];
            const selectedRp = selectedBundleRoleplayId
              ? roleplays.find((r) => r.id === selectedBundleRoleplayId)
              : undefined;
            const preview = activeLesson
              ? buildPlaylistFromLesson(activeLesson, linkedQ, {
                  linkedGames: linkedG,
                  linkedRoleplays: selectedRp ? [selectedRp] : [],
                  isArabic,
                })
              : [];
            return (
              <>
                <div className={roleplays.length > 0 ? 'grid-2' : 'stack-xs'} style={{ gap: 8 }}>
                  <label className="stack-xs">
                    <span className="xs strong">{isArabic ? 'اختر الدرس' : 'Choose Lesson'}</span>
                    <select
                      className="field"
                      value={activeLesson?.id || ''}
                      onChange={(e) => setSelectedBundleLessonId(e.target.value)}
                    >
                      {lessons.map((l) => {
                        const qCount = getQuizzesForLesson(quizzes, l.id).length;
                        const gCount = getGamesForLesson(games, l.id).length;
                        return (
                          <option key={l.id} value={l.id}>
                            {l.title} ({l.vocab.length} {isArabic ? 'مفردات' : 'vocab'} · {gCount} {isArabic ? 'لعبة' : gCount === 1 ? 'game' : 'games'} · {qCount} {isArabic ? 'اختبار' : qCount === 1 ? 'quiz' : 'quizzes'})
                          </option>
                        );
                      })}
                    </select>
                  </label>

                  {roleplays.length > 0 ? (
                    <label className="stack-xs">
                      <span className="xs strong">{isArabic ? 'إضافة تمثيل أدوار (اختياري)' : 'Include Roleplay (optional)'}</span>
                      <select
                        className="field"
                        value={selectedBundleRoleplayId}
                        onChange={(e) => setSelectedBundleRoleplayId(e.target.value)}
                      >
                        <option value="">{isArabic ? 'بدون' : 'None'}</option>
                        {roleplays.map((rp) => (
                          <option key={rp.id} value={rp.id}>{rp.title}</option>
                        ))}
                      </select>
                    </label>
                  ) : null}
                </div>

                <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                  {preview.map((step) => {
                    const tagMeta = getStepTagMeta(step.stepTag);
                    return (
                      <span key={step.id} className={`playlist-phase-pill tone-${tagMeta?.tone || 'neutral'}`}>
                        {tagMeta ? (isArabic ? tagMeta.labelAr : tagMeta.labelEn) : step.kind}
                        {step.slides?.length ? ` (${step.slides.length})` : ''}
                      </span>
                    );
                  })}
                </div>

                <div className="row" style={{ gap: 14, flexWrap: 'wrap' }}>
                  <label className="row xs" style={{ gap: 6, cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={bundleRevealNow}
                      onChange={(e) => setBundleRevealNow(e.target.checked)}
                    />
                    <span>{isArabic ? 'إظهار الشرائح والقراءة فوراً' : 'Reveal slides & reading immediately'}</span>
                  </label>
                  {items.length > 0 ? (
                    <label className="row xs" style={{ gap: 6, cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        checked={bundleReplaceExisting}
                        onChange={(e) => setBundleReplaceExisting(e.target.checked)}
                      />
                      <span>{isArabic ? 'استبدال العناصر الحالية' : 'Replace current playlist items'}</span>
                    </label>
                  ) : null}
                </div>

                <div className="row" style={{ gap: 8, justifyContent: 'flex-end' }}>
                  <button type="button" className="btn btn-outline" onClick={() => setFromLessonOpen(false)}>
                    {isArabic ? 'إلغاء' : 'Cancel'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary"
                    data-testid="playlist-insert-lesson-btn"
                    onClick={handleInsertFromLesson}
                  >
                    <Layers size={14} aria-hidden="true" />
                    <span>
                      {isArabic
                        ? `إدراج ${preview.length} خطوات`
                        : `Insert ${preview.length} Steps`}
                    </span>
                  </button>
                </div>
              </>
            );
          })()}
        </div>
      ) : null}

      {isManager && editorOpen ? (
        <form
          onSubmit={handleSave}
          className="surface-soft stack-sm"
          data-testid="playlist-item-editor"
          style={{ padding: 14, borderRadius: 12, border: '1px solid var(--primary)' }}
        >
          <div className="row-between">
            <strong className="small">
              {draft.id
                ? (isArabic ? 'تعديل عنصر القائمة' : 'Edit Playlist Item')
                : (isArabic ? 'إضافة عنصر جديد للجلسة' : 'Add Session Item')}
            </strong>
            <button
              type="button"
              className="btn-icon"
              aria-label={isArabic ? 'إغلاق' : 'Close'}
              onClick={() => {
                setEditorOpen(false);
                setDraft(BLANK_DRAFT);
              }}
            >
              <X size={16} />
            </button>
          </div>

          <div className="grid-2" style={{ gap: 8 }}>
            <label className="stack-xs">
              <span className="xs strong">{isArabic ? 'النوع' : 'Item Type'}</span>
              <select
                className="field"
                value={draft.kind}
                onChange={(e) => {
                  const nextKind = e.target.value as ClassroomPlaylistItemKind;
                  setDraft((prev) => ({
                    ...prev,
                    kind: nextKind,
                    refId: '',
                    visibleToStudents: nextKind === 'SPEAKING' && !draft.id ? false : prev.visibleToStudents,
                  }));
                }}
                data-testid="playlist-kind-select"
              >
                <option value="TRANSCRIPT">{isArabic ? 'نص صوتي مباشر' : 'Live Transcript'}</option>
                <option value="SLIDES">{isArabic ? 'شرائح عرض' : 'Slides'}</option>
                <option value="MEDIA">{isArabic ? 'صورة / وسائط / ملف' : 'Image / Media / File'}</option>
                <option value="QUIZ">{isArabic ? 'اختبار' : 'Quiz'}</option>
                <option value="SPEAKING">{isArabic ? 'مهمة تحدث' : 'Speaking Prompt'}</option>
                <option value="NOTE">{isArabic ? 'ملاحظة' : 'Note'}</option>
                <option value="ROLEPLAY">{isArabic ? 'تمثيل أدوار' : 'Roleplay'}</option>
                <option value="GAME">{isArabic ? 'لعبة' : 'Game'}</option>
              </select>
            </label>

            <label className="stack-xs">
              <span className="xs strong">{isArabic ? 'العنوان' : 'Title'}</span>
              <input
                className="field"
                dir="auto"
                maxLength={MAX_PLAYLIST_TITLE_LENGTH}
                required
                data-testid="playlist-title-input"
                value={draft.title}
                onChange={(e) => setDraft((prev) => ({ ...prev, title: e.target.value }))}
                placeholder={isArabic ? 'مثال: حوار المطار — المقطع 1' : 'e.g. Airport Dialogue — Clip 1'}
              />
            </label>
          </div>

          <div className="grid-2" style={{ gap: 8 }}>
            <label className="stack-xs">
              <span className="xs strong">{isArabic ? 'رابط صورة الغلاف (اختياري)' : 'Cover Image URL (optional)'}</span>
              <input
                className="field mono"
                dir="ltr"
                type="url"
                value={draft.imageUrl}
                onChange={(e) => setDraft((prev) => ({ ...prev, imageUrl: e.target.value }))}
                placeholder="https://example.com/slide.png"
              />
            </label>
            <label className="stack-xs">
              <span className="xs strong">{isArabic ? 'تعليق الصورة (اختياري)' : 'Image Caption (optional)'}</span>
              <input
                className="field"
                dir="auto"
                maxLength={200}
                value={draft.mediaCaption}
                onChange={(e) => setDraft((prev) => ({ ...prev, mediaCaption: e.target.value }))}
                placeholder={isArabic ? 'وصف مختصر للصورة...' : 'Short description...'}
              />
            </label>
          </div>

          <PlaylistSlideAndAttachmentBuilder
            showSlides={draft.kind === 'SLIDES' || draft.slides.length > 0}
            slides={draft.slides}
            onSlidesChange={(next) => setDraft((prev) => ({ ...prev, slides: next }))}
            attachments={draft.attachments}
            onAttachmentsChange={(next) => setDraft((prev) => ({ ...prev, attachments: next }))}
            isArabic={isArabic}
          />

          <div className="grid-2" style={{ gap: 8 }}>
            {lessons.length > 0 ? (
              <label className="stack-xs">
                <span className="xs strong">{isArabic ? 'ربط بدرس (اختياري)' : 'Link Lesson (optional)'}</span>
                <select
                  className="field"
                  value={draft.lessonId}
                  onChange={(e) => setDraft((prev) => ({ ...prev, lessonId: e.target.value }))}
                >
                  <option value="">{isArabic ? 'بدون ربط بدرس' : 'General (no lesson)'}</option>
                  {lessons.map((l) => (
                    <option key={l.id} value={l.id}>{l.title}</option>
                  ))}
                </select>
              </label>
            ) : null}
            <label className="stack-xs">
              <span className="xs strong">{isArabic ? 'مرحلة الجلسة' : 'Session Phase'}</span>
              <select
                className="field"
                value={draft.stepTag}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    stepTag: e.target.value as ClassroomPlaylistStepTag | '',
                  }))
                }
              >
                <option value="">{isArabic ? 'تلقائي حسب النوع' : 'Auto from item type'}</option>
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
          </div>

          {renderRefPicker()}

          {draft.kind === 'TRANSCRIPT' ? (
            <label className="stack-xs">
              <span className="xs strong">{isArabic ? 'المتحدث (اختياري)' : 'Speaker (optional)'}</span>
              <input
                className="field"
                dir="auto"
                maxLength={MAX_PLAYLIST_SPEAKER_LENGTH}
                value={draft.speaker}
                onChange={(e) => setDraft((prev) => ({ ...prev, speaker: e.target.value }))}
                placeholder={isArabic ? 'مثال: المعلم / سارة' : 'e.g. Tutor / Sarah'}
              />
            </label>
          ) : null}

          {draft.kind === 'SPEAKING' ? (
            <label className="stack-xs">
              <span className="xs strong">{isArabic ? 'صلاحية التحدث للطلاب' : 'Student Speaking Access'}</span>
              <select
                className="field"
                value={draft.speakingAccess}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    speakingAccess: e.target.value === 'OPEN' ? 'OPEN' : 'APPROVED_ONLY',
                  }))
                }
              >
                <option value="APPROVED_ONLY">
                  {isArabic ? 'الطلاب المسموح لهم فقط (بموافقة المعلم)' : 'Approved speakers only (tutor decides)'}
                </option>
                <option value="OPEN">
                  {isArabic ? 'مفتوح لجميع الطلاب' : 'Open to all students'}
                </option>
              </select>
            </label>
          ) : null}

          <label className="stack-xs">
            <span className="xs strong">
              {draft.kind === 'TRANSCRIPT'
                ? (isArabic ? 'النص الصوتي (إنجليزي لربط القاموس)' : 'Transcript Text (tap words for 19K+ dictionary)')
                : (isArabic ? 'المحتوى / التعليمات' : 'Content / Instructions')}
            </span>
            <textarea
              className="field"
              dir="auto"
              rows={draft.kind === 'TRANSCRIPT' ? 4 : 3}
              maxLength={MAX_PLAYLIST_BODY_LENGTH}
              data-testid="playlist-body-input"
              value={draft.body}
              onChange={(e) => setDraft((prev) => ({ ...prev, body: e.target.value }))}
              placeholder={
                draft.kind === 'TRANSCRIPT'
                  ? (isArabic ? 'الصق أو اكتب ما قيل في الجلسة الصوتية...' : 'Paste or type the spoken English transcript...')
                  : (isArabic ? 'اكتب تعليمات التمرين أو النقاط الرئيسية...' : 'Write instructions, prompt, or notes...')
              }
            />
          </label>

          <label className="row small" style={{ gap: 8, cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={draft.visibleToStudents}
              onChange={(e) => setDraft((prev) => ({ ...prev, visibleToStudents: e.target.checked }))}
            />
            <span>
              {isArabic ? 'مرئي للطلاب فور الحفظ' : 'Visible to students immediately'}
            </span>
          </label>

          <div className="row" style={{ gap: 8, justifyContent: 'flex-end' }}>
            <button
              type="button"
              className="btn btn-outline"
              onClick={() => {
                setEditorOpen(false);
                setDraft(BLANK_DRAFT);
              }}
            >
              {isArabic ? 'إلغاء' : 'Cancel'}
            </button>
            <button type="submit" className="btn btn-primary" data-testid="playlist-save-btn">
              {isArabic ? 'حفظ في القائمة' : 'Save Item'}
            </button>
          </div>
        </form>
      ) : null}

      {visibleItems.length === 0 ? (
        <div
          className="surface-soft stack-xs"
          style={{ padding: '22px 16px', borderRadius: 12, textAlign: 'center', alignItems: 'center' }}
        >
          <Layers size={26} style={{ color: 'var(--primary)', opacity: 0.85 }} aria-hidden="true" />
          <strong className="small">
            {isManager
              ? (isArabic ? 'قائمة الجلسة فارغة حالياً' : 'Your session playlist is empty')
              : (isArabic ? 'بانتظار الأنشطة من المعلم' : 'Waiting for tutor activities')}
          </strong>
          <span className="xs muted" style={{ maxWidth: 420, lineHeight: 1.6 }}>
            {isManager
              ? (isArabic
                  ? 'أضف شرائح عرض أو نصاً صوتياً مباشراً أو اختر درساً لتوليد خطة متكاملة مع تمثيل الأدوار والألعاب والاختبارات.'
                  : 'Add slides, a live transcript, or generate a full flow from a lesson with roleplays, games, and quizzes.')
              : (isArabic
                  ? 'سيشارك المعلم الشرائح والنصوص والأنشطة هنا عندما يحين وقتها.'
                  : 'Your tutor will reveal slides, transcripts, and activities here as the session progresses.')}
          </span>
          {isManager && lessons.length > 0 ? (
            <button
              type="button"
              className="btn btn-primary"
              style={{ minHeight: 36, fontSize: 12, marginTop: 4 }}
              onClick={() => {
                setSelectedBundleLessonId((prev) => prev || lessons[0]?.id || '');
                setFromLessonOpen(true);
              }}
            >
              <Layers size={14} aria-hidden="true" />
              <span>{isArabic ? 'توليد من درس' : 'Generate from Lesson'}</span>
            </button>
          ) : null}
        </div>
      ) : (
        <div className="stack-xs" style={{ gap: 10 }}>
          {visibleItems.map((item, idx) => {
            const { label, Icon } = kindMeta(item.kind, isArabic);
            const isSpotlight = spotlightItemId === item.id;
            const linkedQuiz = item.kind === 'QUIZ' && item.refId ? quizzes.find((q) => q.id === item.refId) : undefined;
            const linkedRoleplay = item.kind === 'ROLEPLAY' && item.refId ? roleplays.find((r) => r.id === item.refId) : undefined;
            const linkedGame = item.kind === 'GAME' && item.refId ? games.find((g) => g.id === item.refId) : undefined;
            const linkedLesson =
              (item.lessonId ? lessonById.get(item.lessonId) : undefined) ||
              (linkedQuiz?.linkedLessonId ? lessonById.get(linkedQuiz.linkedLessonId) : undefined);
            const phaseMeta = getStepTagMeta(inferStepTagFromKind(item));
            const speakingLocked =
              item.kind === 'SPEAKING' &&
              item.speakingAccess !== 'OPEN' &&
              !canSpeak;

            return (
              <article
                key={item.id}
                className={`playlist-card kind-${item.kind}${!item.visibleToStudents ? ' is-hidden' : ''}${isSpotlight ? ' is-spotlight' : ''}`}
                data-testid={`playlist-item-${item.id}`}
              >
                <div className="row-between" style={{ gap: 8, flexWrap: 'wrap', alignItems: 'flex-start' }}>
                  <div className="stack-xs" style={{ gap: 3, minWidth: 0, flex: '1 1 200px' }}>
                    <div className="row" style={{ gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                      {phaseMeta ? (
                        <span className={`playlist-phase-pill tone-${phaseMeta.tone}`}>
                          {isArabic ? phaseMeta.labelAr : phaseMeta.labelEn}
                        </span>
                      ) : null}
                      <span className="tutor-meta-chip" style={{ gap: 4 }}>
                        <Icon size={12} aria-hidden="true" />
                        <span>{label}</span>
                      </span>
                      {linkedLesson ? (
                        <button
                          type="button"
                          className="tutor-meta-chip tutor-meta-chip-action"
                          onClick={() => setPeekLesson(linkedLesson)}
                        >
                          <BookOpen size={11} aria-hidden="true" />
                          <span dir="auto">{linkedLesson.title}</span>
                        </button>
                      ) : null}
                      {item.speaker ? (
                        <span className="tutor-meta-chip" dir="auto">{item.speaker}</span>
                      ) : null}
                      {isSpotlight ? (
                        <span className="playlist-spotlight-badge">
                          <Sparkles size={10} aria-hidden="true" />
                          <span>{isArabic ? 'تركيز' : 'Spotlight'}</span>
                        </span>
                      ) : null}
                      {!item.visibleToStudents && isManager ? (
                        <span className="badge-pill" style={{ background: 'var(--surface-variant)', color: 'var(--muted)' }}>
                          {isArabic ? 'مخفي عن الطلاب' : 'Hidden'}
                        </span>
                      ) : null}
                    </div>
                    <strong className="small" dir="auto">{item.title}</strong>
                  </div>

                  {isManager ? (
                    <div className="row" style={{ gap: 2, flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        className="btn-icon"
                        disabled={idx === 0}
                        aria-label={isArabic ? 'تحريك للأعلى' : 'Move up'}
                        onClick={() => sendWs({ type: 'playlist:reorder', itemId: item.id, direction: 'UP' })}
                      >
                        <ArrowUp size={14} />
                      </button>
                      <button
                        type="button"
                        className="btn-icon"
                        disabled={idx === visibleItems.length - 1}
                        aria-label={isArabic ? 'تحريك للأسفل' : 'Move down'}
                        onClick={() => sendWs({ type: 'playlist:reorder', itemId: item.id, direction: 'DOWN' })}
                      >
                        <ArrowDown size={14} />
                      </button>
                      <button
                        type="button"
                        className="btn-icon"
                        aria-pressed={item.visibleToStudents}
                        aria-label={
                          item.visibleToStudents
                            ? (isArabic ? 'إخفاء عن الطلاب' : 'Hide from students')
                            : (isArabic ? 'إظهار للطلاب' : 'Show to students')
                        }
                        title={
                          item.visibleToStudents
                            ? (isArabic ? 'إخفاء عن الطلاب' : 'Hide from students')
                            : (isArabic ? 'إظهار للطلاب' : 'Show to students')
                        }
                        onClick={() =>
                          sendWs({
                            type: 'playlist:visibility',
                            itemId: item.id,
                            visible: !item.visibleToStudents,
                          })
                        }
                      >
                        {item.visibleToStudents ? <Eye size={14} /> : <EyeOff size={14} />}
                      </button>
                      <button
                        type="button"
                        className={isSpotlight ? 'btn btn-primary' : 'btn-icon'}
                        style={isSpotlight ? { minHeight: 36, padding: '2px 10px', fontSize: 11 } : undefined}
                        aria-pressed={isSpotlight}
                        aria-label={isArabic ? 'تثبيت في وضع التركيز' : 'Toggle Spotlight'}
                        title={isArabic ? 'تثبيت في وضع التركيز' : 'Toggle Spotlight'}
                        onClick={() =>
                          sendWs({
                            type: 'playlist:spotlight',
                            itemId: isSpotlight ? '' : item.id,
                          })
                        }
                      >
                        <Sparkles size={14} />
                      </button>
                      <button
                        type="button"
                        className="btn-icon"
                        aria-label={isArabic ? 'تعديل' : 'Edit'}
                        onClick={() => openEditItem(item)}
                      >
                        <Pencil size={14} />
                      </button>
                      <button
                        type="button"
                        className="btn-icon"
                        style={{ color: 'var(--secondary)' }}
                        aria-label={isArabic ? 'حذف' : 'Delete'}
                        onClick={() => sendWs({ type: 'playlist:delete', itemId: item.id })}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  ) : null}
                </div>

                {item.kind === 'TRANSCRIPT' && item.body ? (
                  <div
                    className="surface-soft"
                    style={{
                      marginTop: 8,
                      padding: '10px 12px',
                      borderRadius: 10,
                      lineHeight: 1.8,
                      fontSize: '0.96rem',
                    }}
                    dir="ltr"
                  >
                    <TranslatableText
                      text={item.body}
                      bindFullDictionary
                      allowSaveUnknown
                      sourceSessionTitle={sessionTitle}
                    />
                  </div>
                ) : null}

                {item.kind !== 'TRANSCRIPT' && item.body ? (
                  <p className="small" style={{ margin: '8px 0 0', lineHeight: 1.6 }} dir="auto">
                    {item.kind === 'SPEAKING' || item.kind === 'NOTE' ? (
                      <TranslatableText
                        text={item.body}
                        bindFullDictionary
                        allowSaveUnknown
                        sourceSessionTitle={sessionTitle}
                      />
                    ) : (
                      item.body
                    )}
                  </p>
                ) : null}

                <PlaylistMediaViewer
                  item={item}
                  isManager={isManager}
                  isArabic={isArabic}
                  sessionTitle={sessionTitle}
                />

                {item.kind === 'SPEAKING' ? (
                  <div className="stack-xs" style={{ marginTop: 10, gap: 6 }}>
                    {speakingLocked ? (
                      <div
                        className="surface-soft row-between"
                        style={{ padding: '8px 12px', borderRadius: 10, gap: 8, flexWrap: 'wrap' }}
                      >
                        <span className="xs muted row" style={{ gap: 6 }}>
                          <Lock size={13} aria-hidden="true" />
                          <span>
                            {isArabic
                              ? 'الوصول للتحدث يتطلب موافقة المعلم.'
                              : 'Tutor approval is required to speak on this item.'}
                          </span>
                        </span>
                        <button
                          type="button"
                          className={myHandRaised ? 'btn btn-primary' : 'btn btn-outline'}
                          style={{ minHeight: 36, fontSize: 12 }}
                          onClick={onToggleHand}
                        >
                          <Hand size={13} aria-hidden="true" />
                          <span>
                            {myHandRaised
                              ? (isArabic ? 'تم رفع اليد' : 'Hand Raised')
                              : (isArabic ? 'اطلب التحدث' : 'Request to Speak')}
                          </span>
                        </button>
                      </div>
                    ) : (
                      <span className="xs strong" style={{ color: 'var(--tertiary)' }}>
                        {isArabic ? 'مسموح لك بالتحدث الآن' : 'You have speaking access'}
                      </span>
                    )}

                    {isManager ? (
                      <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                        {raisedStudents.map((st) => (
                          <button
                            key={st.uid}
                            type="button"
                            className="btn btn-primary"
                            style={{ minHeight: 36, padding: '4px 10px', fontSize: 12 }}
                            onClick={() => sendWs({ type: 'speaker:promote', targetUid: st.uid })}
                          >
                            <Mic size={13} aria-hidden="true" />
                            <span>
                              {isArabic ? `السماح لـ ${st.displayName}` : `Approve ${st.displayName}`}
                            </span>
                          </button>
                        ))}
                        {allowedSpeakers.map((uid) => {
                          const p = presence.find((x) => x.uid === uid);
                          return (
                            <button
                              key={uid}
                              type="button"
                              className="btn btn-outline"
                              style={{ minHeight: 36, padding: '4px 10px', fontSize: 12 }}
                              onClick={() => sendWs({ type: 'speaker:revoke', targetUid: uid })}
                            >
                              <MicOff size={13} aria-hidden="true" />
                              <span>
                                {isArabic
                                  ? `إيقاف ${p?.displayName || 'طالب'}`
                                  : `Revoke ${p?.displayName || 'Student'}`}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    ) : null}
                  </div>
                ) : null}

                {linkedQuiz ? (
                  <div className="row" style={{ marginTop: 10, gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                    <button
                      type="button"
                      className="btn btn-primary"
                      style={{ minHeight: 38 }}
                      onClick={() => onLaunchQuiz(linkedQuiz)}
                    >
                      <Play size={14} aria-hidden="true" />
                      <span>
                        {isManager
                          ? (isArabic ? 'تشغيل الاختبار' : 'Launch Quiz')
                          : (isArabic ? 'فتح الاختبار' : 'Open Quiz')}
                      </span>
                    </button>
                    <span className="xs muted">
                      {linkedQuiz.questions.length} {isArabic ? 'سؤال' : 'questions'}
                      {linkedQuiz.language !== 'AR' ? ` · ${linkedQuiz.cefrLevel}` : ''}
                    </span>
                  </div>
                ) : null}

                {linkedRoleplay && isManager ? (
                  <div className="row" style={{ marginTop: 10 }}>
                    <button
                      type="button"
                      className="btn btn-primary"
                      style={{ minHeight: 38 }}
                      onClick={() => onLaunchRoleplay(linkedRoleplay)}
                    >
                      <Play size={14} aria-hidden="true" />
                      <span>{isArabic ? 'تشغيل المشهد' : 'Launch Roleplay'}</span>
                    </button>
                  </div>
                ) : null}

                {linkedGame && isManager ? (
                  <div className="row" style={{ marginTop: 10 }}>
                    <button
                      type="button"
                      className="btn btn-primary"
                      style={{ minHeight: 38 }}
                      onClick={() => onLaunchGame(linkedGame)}
                    >
                      <Play size={14} aria-hidden="true" />
                      <span>{isArabic ? 'فتح اللعبة' : 'Launch Game'}</span>
                    </button>
                  </div>
                ) : null}
              </article>
            );
          })}
        </div>
      )}

      {packModalOpen ? (
        <Suspense fallback={null}>
          <TutorPackIOModal
            mode="PLAYLIST"
            isArabic={isArabic}
            authorUid={currentUid}
            playlistItems={items}
            onNotify={onNotify}
            onClose={() => setPackModalOpen(false)}
            onImportPlaylist={(importedItems, replaceExisting) => {
              if (replaceExisting) {
                if (spotlightItemId) {
                  sendWs({ type: 'playlist:spotlight', itemId: '' });
                }
                for (const existing of items) {
                  sendWs({ type: 'playlist:delete', itemId: existing.id });
                }
              }
              const baseOrder = replaceExisting ? 0 : items.length;
              importedItems.forEach((item, idx) => {
                sendWs({
                  type: 'playlist:upsert',
                  item: {
                    ...item,
                    order: baseOrder + idx,
                  },
                });
              });
            }}
          />
        </Suspense>
      ) : null}
      {peekLesson
        ? createPortal(
            <div
              className="modal-root"
              role="dialog"
              aria-modal="true"
              dir={isArabic ? 'rtl' : 'ltr'}
              onClick={() => setPeekLesson(null)}
            >
              <div
                className="modal-card tutor-modal-card stack-md"
                style={{ maxWidth: 680 }}
                onClick={(e) => e.stopPropagation()}
              >
                <div className="row-between" style={{ gap: 10 }}>
                  <div className="stack-xs" style={{ gap: 2 }}>
                    <span className="xs muted">{isArabic ? 'معاينة سريعة للدرس' : 'Lesson Quick Reference'}</span>
                    <h3 className="card-title" style={{ margin: 0 }} dir="auto">{peekLesson.title}</h3>
                  </div>
                  <button
                    type="button"
                    className="btn-icon"
                    aria-label={isArabic ? 'إغلاق' : 'Close'}
                    onClick={() => setPeekLesson(null)}
                  >
                    <X size={18} />
                  </button>
                </div>

                {peekLesson.summary ? (
                  <p className="small surface-soft" style={{ margin: 0, padding: '10px 12px', borderRadius: 10, lineHeight: 1.55 }} dir="auto">
                    {peekLesson.summary}
                  </p>
                ) : null}

                {peekLesson.bodyEn || peekLesson.bodyAr ? (
                  <div className={peekLesson.bodyEn && peekLesson.bodyAr ? 'grid-2' : 'stack-xs'} style={{ gap: 10 }}>
                    {peekLesson.bodyEn ? (
                      <div className="surface-soft stack-xs" style={{ padding: 12, borderRadius: 10 }} dir="ltr">
                        <span className="xs muted strong">English</span>
                        <p className="xs" style={{ margin: 0, whiteSpace: 'pre-wrap', lineHeight: 1.65 }}>
                          <TranslatableText
                            text={peekLesson.bodyEn}
                            bindFullDictionary
                            allowSaveUnknown
                            sourceSessionTitle={sessionTitle}
                          />
                        </p>
                      </div>
                    ) : null}
                    {peekLesson.bodyAr ? (
                      <div className="surface-soft stack-xs arabic-text" style={{ padding: 12, borderRadius: 10 }} dir="rtl">
                        <span className="xs muted strong">العربية</span>
                        <p className="xs" style={{ margin: 0, whiteSpace: 'pre-wrap', lineHeight: 1.75 }}>
                          {peekLesson.bodyAr}
                        </p>
                      </div>
                    ) : null}
                  </div>
                ) : null}

                {peekLesson.vocab.length > 0 ? (
                  <div className="stack-xs">
                    <span className="xs strong">
                      {isArabic ? `المفردات (${peekLesson.vocab.length})` : `Key Vocabulary (${peekLesson.vocab.length})`}
                    </span>
                    <div className="grid-2" style={{ gap: 6 }}>
                      {peekLesson.vocab.map((v, i) => (
                        <div
                          key={`${v.term}_${i}`}
                          className="row-between"
                          style={{ padding: '7px 10px', borderRadius: 10, border: '1px solid var(--outline)', gap: 6 }}
                        >
                          <div className="stack-xs" style={{ gap: 1, minWidth: 0 }}>
                            <strong className="xs" dir="auto">{v.term}</strong>
                            {v.meaningAr ? <span className="xs muted arabic-text" dir="rtl">{v.meaningAr}</span> : null}
                          </div>
                          <button
                            type="button"
                            className="btn-icon"
                            aria-label={`${isArabic ? 'نطق' : 'Pronounce'} ${v.term}`}
                            onClick={() => speakPreviewWord(v.term)}
                          >
                            <Volume2 size={14} />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : null}
              </div>
            </div>,
            document.body,
          )
        : null}
    </section>
  );
};
