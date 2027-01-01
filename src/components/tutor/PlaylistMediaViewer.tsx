import React, { useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  FileText,
  Film,
  Headphones,
  Image as ImageIcon,
  Link2,
  Paperclip,
  Presentation,
} from 'lucide-react';
import type {
  ClassroomPlaylistAttachment,
  ClassroomPlaylistAttachmentType,
  ClassroomPlaylistItem,
} from '../../types/tutor';
import type { SlideAccent } from '../../types';
import { sanitizeMediaUrl } from '../../utils/classroomPlaylist';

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

export const PlaylistMediaViewer: React.FC<{
  item: ClassroomPlaylistItem;
  isManager: boolean;
  isArabic: boolean;
}> = ({ item, isManager, isArabic }) => {
  const [slideIdx, setSlideIdx] = useState(0);
  const [imgFailed, setImgFailed] = useState(false);
  const [slideImgFailedIdx, setSlideImgFailedIdx] = useState<number | null>(null);

  const safeImageUrl = sanitizeMediaUrl(item.imageUrl);
  const slides = item.slides || [];
  const attachments: ClassroomPlaylistAttachment[] = item.attachments || [];

  const boundedIdx = slides.length > 0 ? Math.min(slideIdx, slides.length - 1) : 0;
  const activeSlide = slides[boundedIdx];
  const activeSlideImg = activeSlide ? sanitizeMediaUrl(activeSlide.imageUrl) : '';

  if (!safeImageUrl && slides.length === 0 && attachments.length === 0) {
    return null;
  }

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

      {activeSlide ? (
        <div
          className={`playlist-slide-card ${slideAccentClass(activeSlide.accent)}`}
          data-testid={`playlist-slide-viewer-${item.id}`}
        >
          <div className="row-between" style={{ gap: 8, flexWrap: 'wrap' }}>
            <span className="xs strong muted" style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <Presentation size={13} aria-hidden="true" />
              <span>
                {isArabic
                  ? `شريحة ${boundedIdx + 1} من ${slides.length}`
                  : `Slide ${boundedIdx + 1} / ${slides.length}`}
              </span>
            </span>
            {slides.length > 1 ? (
              <div className="row" style={{ gap: 4 }}>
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
              </div>
            ) : null}
          </div>

          {activeSlide.title ? (
            <h4 className="playlist-slide-title" dir="auto">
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
            <p className="small" dir="auto" style={{ margin: 0, lineHeight: 1.65 }}>
              {activeSlide.body}
            </p>
          ) : null}

          {activeSlide.bullets && activeSlide.bullets.length > 0 ? (
            <ul className="playlist-slide-bullets" dir="auto">
              {activeSlide.bullets.map((bullet, idx) => (
                <li key={idx} className="small">{bullet}</li>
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
        </div>
      ) : null}

      {attachments.length > 0 ? (
        <div className="playlist-attachments-row" data-testid={`playlist-attachments-${item.id}`}>
          {attachments.map((att, idx) => {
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
    </div>
  );
};
