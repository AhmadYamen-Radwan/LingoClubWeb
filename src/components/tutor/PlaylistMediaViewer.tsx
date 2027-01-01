import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  FileText,
  Film,
  Headphones,
  Image as ImageIcon,
  Link2,
  Maximize2,
  Minimize2,
  Paperclip,
  Presentation,
  Volume2,
  X,
} from 'lucide-react';
import type {
  ClassroomPlaylistAttachment,
  ClassroomPlaylistAttachmentType,
  ClassroomPlaylistItem,
  ClassroomPlaylistSlide,
} from '../../types/tutor';
import type { SlideAccent } from '../../types';
import { sanitizeMediaUrl } from '../../utils/classroomPlaylist';
import { isDirectAudioUrl } from '../../utils/lessonPlaylistLinks';
import { TranslatableText } from '../TranslatableText';

function attachmentIcon(type?: ClassroomPlaylistAttachmentType) {
  switch (type) {
    case 'SLIDES':
      return Presentation;
    case 'PDF':
    case 'DOC':
      return FileText;
    case 'AUDIO':
      return Headphones;
    case 'VIDEO':
      return Film;
    case 'IMAGE':
      return ImageIcon;
    case 'FILE':
      return Paperclip;
    default:
      return Link2;
  }
}

function slideAccentClass(accent?: SlideAccent): string {
  switch (accent) {
    case 'MINT':
      return 'accent-mint';
    case 'AMBER':
      return 'accent-amber';
    case 'CORAL':
      return 'accent-coral';
    default:
      return 'accent-indigo';
  }
}

function speakSlideText(slide: ClassroomPlaylistSlide): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  const parts = [
    slide.title,
    slide.subtitle,
    slide.body,
    ...(slide.bullets || []),
  ].filter(Boolean);
  const text = parts.join('. ').trim();
  if (!text) return;
  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = /[\u0600-\u06FF]/.test(text) ? 'ar-SA' : 'en-US';
    utter.rate = 0.94;
    window.speechSynthesis.speak(utter);
  } catch {
    // ignore speech errors
  }
}

export const PlaylistMediaViewer: React.FC<{
  item: ClassroomPlaylistItem;
  isManager: boolean;
  isArabic: boolean;
  sessionTitle?: string;
}> = ({ item, isManager, isArabic, sessionTitle }) => {
  const [slideIdx, setSlideIdx] = useState(0);
  const [imgFailed, setImgFailed] = useState(false);
  const [slideImgFailedIdx, setSlideImgFailedIdx] = useState<number | null>(null);
  const [expanded, setExpanded] = useState(false);

  const safeImageUrl = sanitizeMediaUrl(item.imageUrl);
  const slides = item.slides || [];
  const attachments: ClassroomPlaylistAttachment[] = item.attachments || [];

  const audioAttachments = attachments.filter((att) => {
    const safeUrl = sanitizeMediaUrl(att.url);
    return Boolean(safeUrl && (att.type === 'AUDIO' || isDirectAudioUrl(safeUrl)));
  });
  const otherAttachments = attachments.filter((att) => !audioAttachments.includes(att));

  const boundedIdx = slides.length > 0 ? Math.min(slideIdx, slides.length - 1) : 0;
  const activeSlide = slides[boundedIdx];
  const activeSlideImg = activeSlide ? sanitizeMediaUrl(activeSlide.imageUrl) : '';

  useEffect(() => {
    if (!expanded) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setExpanded(false);
      } else if (e.key === 'ArrowRight') {
        setSlideIdx((i) =>
          isArabic ? Math.max(0, i - 1) : Math.min(Math.max(0, slides.length - 1), i + 1),
        );
      } else if (e.key === 'ArrowLeft') {
        setSlideIdx((i) =>
          isArabic ? Math.min(Math.max(0, slides.length - 1), i + 1) : Math.max(0, i - 1),
        );
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [expanded, isArabic, slides.length]);

  if (!safeImageUrl && slides.length === 0 && attachments.length === 0) {
    return null;
  }

  const renderSlideBody = (isModalView: boolean) => {
    if (!activeSlide) return null;
    const pct = slides.length > 0 ? Math.round(((boundedIdx + 1) / slides.length) * 100) : 0;
    return (
      <div
        className={`playlist-slide-card ${slideAccentClass(activeSlide.accent)}${isModalView ? ' is-expanded' : ''}`}
        data-testid={isModalView ? `playlist-slide-expanded-${item.id}` : `playlist-slide-viewer-${item.id}`}
        tabIndex={0}
        onKeyDown={(e) => {
          if (slides.length <= 1) return;
          if (e.key === 'ArrowRight') {
            e.preventDefault();
            setSlideIdx((i) => (isArabic ? Math.max(0, i - 1) : Math.min(slides.length - 1, i + 1)));
          } else if (e.key === 'ArrowLeft') {
            e.preventDefault();
            setSlideIdx((i) => (isArabic ? Math.min(slides.length - 1, i + 1) : Math.max(0, i - 1)));
          }
        }}
      >
        <div className="row-between" style={{ gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <span className="xs strong muted" style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <Presentation size={13} aria-hidden="true" />
            <span className="mono tabular-nums">
              {isArabic
                ? `شريحة ${boundedIdx + 1} من ${slides.length}`
                : `Slide ${boundedIdx + 1} / ${slides.length}`}
            </span>
          </span>

          <div className="row" style={{ gap: 4, alignItems: 'center' }}>
            <button
              type="button"
              className="btn-icon"
              aria-label={isArabic ? 'قراءة الشريحة بصوت عالٍ' : 'Read slide aloud'}
              title={isArabic ? 'قراءة الشريحة بصوت عالٍ' : 'Read slide aloud'}
              onClick={() => speakSlideText(activeSlide)}
            >
              <Volume2 size={15} />
            </button>
            {slides.length > 1 ? (
              <>
                <button
                  type="button"
                  className="btn-icon"
                  disabled={boundedIdx === 0}
                  aria-label={isArabic ? 'الشريحة السابقة' : 'Previous slide'}
                  onClick={() => setSlideIdx((i) => Math.max(0, i - 1))}
                >
                  {isArabic ? <ChevronRight size={15} /> : <ChevronLeft size={15} />}
                </button>
                <button
                  type="button"
                  className="btn-icon"
                  disabled={boundedIdx >= slides.length - 1}
                  aria-label={isArabic ? 'الشريحة التالية' : 'Next slide'}
                  onClick={() => setSlideIdx((i) => Math.min(slides.length - 1, i + 1))}
                >
                  {isArabic ? <ChevronLeft size={15} /> : <ChevronRight size={15} />}
                </button>
              </>
            ) : null}
            <button
              type="button"
              className="btn-icon"
              aria-label={
                isModalView
                  ? (isArabic ? 'تصغير الشريحة' : 'Exit full view')
                  : (isArabic ? 'توسيع الشريحة' : 'Expand slide')
              }
              title={
                isModalView
                  ? (isArabic ? 'تصغير الشريحة' : 'Exit full view')
                  : (isArabic ? 'توسيع الشريحة' : 'Expand slide')
              }
              onClick={() => setExpanded((v) => !v)}
            >
              {isModalView ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
            </button>
            {isModalView ? (
              <button
                type="button"
                className="btn-icon"
                aria-label={isArabic ? 'إغلاق' : 'Close'}
                onClick={() => setExpanded(false)}
              >
                <X size={16} />
              </button>
            ) : null}
          </div>
        </div>

        {slides.length > 1 ? (
          <div className="lesson-progress-track" style={{ height: 4 }} aria-hidden="true">
            <div className="lesson-progress-fill" style={{ width: `${pct}%` }} />
          </div>
        ) : null}

        {activeSlide.title ? (
          <h4 className={`playlist-slide-title${isModalView ? ' is-lg' : ''}`} dir="auto">
            {activeSlide.emoji ? <span style={{ marginInlineEnd: 6 }}>{activeSlide.emoji}</span> : null}
            {activeSlide.title}
          </h4>
        ) : null}

        {activeSlide.subtitle ? (
          <p className="xs strong muted" dir="auto" style={{ margin: 0 }}>
            {activeSlide.subtitle}
          </p>
        ) : null}

        {activeSlideImg && slideImgFailedIdx !== boundedIdx ? (
          <figure className="playlist-media-frame" style={{ margin: 0 }}>
            <img
              src={activeSlideImg}
              alt={activeSlide.imageCaption || activeSlide.title || item.title}
              loading="lazy"
              className="playlist-media-img"
              onError={() => setSlideImgFailedIdx(boundedIdx)}
            />
            {activeSlide.imageCaption ? (
              <figcaption className="xs muted" dir="auto" style={{ padding: '6px 10px' }}>
                {activeSlide.imageCaption}
              </figcaption>
            ) : null}
          </figure>
        ) : null}

        {activeSlide.body ? (
          <div className={isModalView ? 'body' : 'small'} dir="auto" style={{ margin: 0, lineHeight: 1.7, whiteSpace: 'pre-wrap' }}>
            <TranslatableText
              text={activeSlide.body}
              bindFullDictionary
              allowSaveUnknown
              sourceSessionTitle={sessionTitle || item.title}
            />
          </div>
        ) : null}

        {activeSlide.bullets && activeSlide.bullets.length > 0 ? (
          <ul className="playlist-slide-bullets" dir="auto">
            {activeSlide.bullets.map((bullet, idx) => (
              <li key={idx} className={isModalView ? 'body' : 'small'}>
                <TranslatableText
                  text={bullet}
                  bindFullDictionary
                  allowSaveUnknown
                  sourceSessionTitle={sessionTitle || item.title}
                />
              </li>
            ))}
          </ul>
        ) : null}

        {activeSlide.arabicNote ? (
          <div className="playlist-slide-ar-note" dir="rtl">
            {activeSlide.arabicNote}
          </div>
        ) : null}

        {isManager && activeSlide.notes ? (
          <div className="playlist-slide-tutor-notes" dir="auto">
            <strong className="xs">{isArabic ? 'ملاحظات المعلم (مخفية عن الطلاب): ' : 'Tutor notes (hidden from students): '}</strong>
            <span className="xs">{activeSlide.notes}</span>
          </div>
        ) : null}

        {slides.length > 1 ? (
          <div className="slide-dots" role="tablist" aria-label={isArabic ? 'شرائح العرض' : 'Slides'}>
            {slides.map((sl, idx) => (
              <button
                key={idx}
                type="button"
                role="tab"
                aria-selected={idx === boundedIdx}
                aria-label={
                  sl.title
                    ? `${isArabic ? 'شريحة' : 'Slide'} ${idx + 1}: ${sl.title}`
                    : `${isArabic ? 'شريحة' : 'Slide'} ${idx + 1}`
                }
                className={`slide-dot${idx === boundedIdx ? ' is-active' : ''}`}
                onClick={() => setSlideIdx(idx)}
              />
            ))}
          </div>
        ) : null}
      </div>
    );
  };

  return (
    <div className="stack-xs" style={{ marginTop: 10, gap: 10 }}>
      {safeImageUrl && !imgFailed ? (
        <figure className="playlist-media-frame" style={{ margin: 0 }}>
          <img
            src={safeImageUrl}
            alt={item.mediaCaption || item.title}
            loading="lazy"
            className="playlist-media-img"
            onError={() => setImgFailed(true)}
          />
          {item.mediaCaption ? (
            <figcaption className="xs muted" dir="auto" style={{ padding: '6px 10px' }}>
              {item.mediaCaption}
            </figcaption>
          ) : null}
        </figure>
      ) : null}

      {activeSlide ? renderSlideBody(false) : null}

      {/* Inline Audio Clip Players */}
      {audioAttachments.length > 0 ? (
        <div className="stack-xs" style={{ gap: 6 }}>
          {audioAttachments.map((att, idx) => {
            const safeUrl = sanitizeMediaUrl(att.url);
            if (!safeUrl) return null;
            const playableInline = isDirectAudioUrl(safeUrl);
            return (
              <div
                key={`audio-${safeUrl}-${idx}`}
                className="playlist-audio-card"
                data-testid={`playlist-audio-player-${item.id}-${idx}`}
              >
                <div className="row-between" style={{ gap: 8, alignItems: 'center' }}>
                  <span className="xs strong row" style={{ gap: 6, alignItems: 'center', minWidth: 0 }}>
                    <Headphones size={14} style={{ color: 'var(--primary)', flexShrink: 0 }} aria-hidden="true" />
                    <span dir="auto" style={{ overflowWrap: 'anywhere' }}>
                      {att.label || (isArabic ? 'مقطع صوتي' : 'Audio Clip')}
                    </span>
                  </span>
                  <a
                    href={safeUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="xs muted row"
                    style={{ gap: 4, textDecoration: 'none', flexShrink: 0 }}
                  >
                    <span>{isArabic ? 'فتح' : 'Open'}</span>
                    <ExternalLink size={11} aria-hidden="true" />
                  </a>
                </div>
                {playableInline ? (
                  <audio
                    controls
                    preload="metadata"
                    src={safeUrl}
                    className="playlist-audio-el"
                    aria-label={att.label || (isArabic ? 'مقطع صوتي للدرس' : 'Lesson audio clip')}
                  />
                ) : null}
              </div>
            );
          })}
        </div>
      ) : null}

      {otherAttachments.length > 0 ? (
        <div className="playlist-attachments-row" data-testid={`playlist-attachments-${item.id}`}>
          {otherAttachments.map((att, idx) => {
            const safeUrl = sanitizeMediaUrl(att.url);
            if (!safeUrl) return null;
            const Icon = attachmentIcon(att.type);
            return (
              <a
                key={`${safeUrl}-${idx}`}
                href={safeUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="playlist-attachment-chip"
                dir="auto"
              >
                <Icon size={13} aria-hidden="true" />
                <span>{att.label}</span>
                <ExternalLink size={11} aria-hidden="true" style={{ opacity: 0.72 }} />
              </a>
            );
          })}
        </div>
      ) : null}

      {expanded && activeSlide
        ? createPortal(
            <div
              className="modal-root slide-expanded-overlay"
              role="dialog"
              aria-modal="true"
              dir={isArabic ? 'rtl' : 'ltr'}
              onClick={() => setExpanded(false)}
            >
              <div
                className="slide-expanded-shell"
                onClick={(e) => e.stopPropagation()}
              >
                {renderSlideBody(true)}
              </div>
            </div>,
            document.body,
          )
        : null}
    </div>
  );
};
