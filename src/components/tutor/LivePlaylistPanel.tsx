import React, { Suspense, lazy, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  BookMarked,
  Captions,
  Eye,
  EyeOff,
  FileJson,
  FileText,
  Gamepad2,
  Hand,
  Image as ImageIcon,
  ListChecks,
  Lock,
  Mic,
  MicOff,
  Pencil,
  Play,
  Plus,
  Presentation,
  Sparkles,
  Theater,
  Trash2,
  X,
} from 'lucide-react';
import type {
  ClassroomPlaylistAttachment,
  ClassroomPlaylistItem,
  ClassroomPlaylistItemKind,
  ClassroomPlaylistSlide,
  ClassroomPresenceUser,
  ClassroomSpeakingAccess,
  TutorGamePack,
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
import { TranslatableText } from '../TranslatableText';
import { useUnknownWords } from '../../services/unknownWordsService';
import { PlaylistMediaViewer } from './PlaylistMediaViewer';
import { PlaylistSlideAndAttachmentBuilder } from './PlaylistSlideAndAttachmentBuilder';

const TutorPackIOModal = lazy(() =>
  import('./TutorPackIOModal').then((m) => ({ default: m.TutorPackIOModal })),
);

interface PlaylistEditorDraft {
  id?: string;
  kind: ClassroomPlaylistItemKind;
  title: string;
  speaker: string;
  body: string;
  refId: string;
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
  quizzes: TutorQuiz[];
  roleplays: TutorRoleplay[];
  games: TutorGamePack[];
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
  quizzes,
  roleplays,
  games,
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

  const visibleItems = useMemo(
    () => filterPlaylistForViewer(items, spotlightItemId, isManager).visibleItems,
    [items, spotlightItemId, isManager],
  );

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
              }));
            }}
          >
            <option value="">{isArabic ? 'اختياري...' : 'Optional...'}</option>
            {quizzes.map((q) => (
              <option key={q.id} value={q.id}>{q.title}</option>
            ))}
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
              }));
            }}
          >
            <option value="">{isArabic ? 'اختياري...' : 'Optional...'}</option>
            {games.map((g) => (
              <option key={g.id} value={g.id}>{g.title}</option>
            ))}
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
              : 'Tap any word in a live transcript for instant 18K dictionary translation, pronunciation, and Unknown Words saving.'}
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
                ? (isArabic ? 'النص الصوتي (إنجليزي لربط القاموس)' : 'Transcript Text (tap words for 18K dictionary)')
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
          className="surface-soft"
          style={{ padding: '16px 14px', borderRadius: 12, textAlign: 'center' }}
        >
          <span className="xs muted">
            {isManager
              ? (isArabic
                  ? 'لا توجد عناصر بعد — أضف نصاً صوتياً مباشراً أو اختباراً أو مهمة تحدث لبناء تسلسل الجلسة.'
                  : 'No session items yet — add a live transcript, quiz, speaking prompt, or note to build your mixed session flow.')
              : (isArabic
                  ? 'سيشارك المعلم النصوص والأنشطة هنا عندما يحين وقتها.'
                  : 'Your tutor will reveal transcripts and activities here as the session progresses.')}
          </span>
        </div>
      ) : (
        <div className="stack-xs" style={{ gap: 10 }}>
          {visibleItems.map((item, idx) => {
            const { label, Icon } = kindMeta(item.kind, isArabic);
            const isSpotlight = spotlightItemId === item.id;
            const linkedQuiz = item.kind === 'QUIZ' && item.refId ? quizzes.find((q) => q.id === item.refId) : undefined;
            const linkedRoleplay = item.kind === 'ROLEPLAY' && item.refId ? roleplays.find((r) => r.id === item.refId) : undefined;
            const linkedGame = item.kind === 'GAME' && item.refId ? games.find((g) => g.id === item.refId) : undefined;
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
                      <span className="tutor-meta-chip" style={{ gap: 4 }}>
                        <Icon size={12} aria-hidden="true" />
                        <span>{label}</span>
                      </span>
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

                <PlaylistMediaViewer item={item} isManager={isManager} isArabic={isArabic} />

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
                  <div className="row" style={{ marginTop: 10 }}>
                    <button
                      type="button"
                      className="btn btn-primary"
                      style={{ minHeight: 38 }}
                      onClick={() => onLaunchQuiz(linkedQuiz)}
                    >
                      <Play size={14} aria-hidden="true" />
                      <span>{isManager ? (isArabic ? 'تشغيل الاختبار' : 'Launch Quiz') : (isArabic ? 'فتح الاختبار' : 'Open Quiz')}</span>
                    </button>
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
    </section>
  );
};
