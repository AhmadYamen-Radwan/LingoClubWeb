import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronUp,
  Copy,
  Paperclip,
  Plus,
  Presentation,
  Trash2,
} from 'lucide-react';
import type { SlideAccent, SlideLayout } from '../../types';
import type {
  ClassroomPlaylistAttachment,
  ClassroomPlaylistAttachmentType,
  ClassroomPlaylistSlide,
} from '../../types/tutor';
import {
  MAX_PLAYLIST_ATTACHMENTS,
  MAX_PLAYLIST_SLIDES,
  createEmptySlide,
  formatSlideBulletsText,
  moveItemInArray,
  parseSlideBulletsText,
  sanitizeMediaUrl,
} from '../../utils/classroomPlaylist';

const ATTACHMENT_TYPES: ClassroomPlaylistAttachmentType[] = [
  'SLIDES',
  'PDF',
  'AUDIO',
  'VIDEO',
  'IMAGE',
  'DOC',
  'LINK',
  'FILE',
];

const SLIDE_LAYOUTS: Array<{ value: SlideLayout; labelEn: string; labelAr: string }> = [
  { value: 'SPOTLIGHT', labelEn: 'Spotlight', labelAr: 'تركيز' },
  { value: 'KEY_TAKEAWAY', labelEn: 'Key Takeaway', labelAr: 'خلاصة' },
  { value: 'VOCAB_CARD', labelEn: 'Vocab Card', labelAr: 'مفردات' },
  { value: 'QUOTE', labelEn: 'Quote', labelAr: 'اقتباس' },
];

const SLIDE_ACCENTS: Array<{ value: SlideAccent; labelEn: string; labelAr: string }> = [
  { value: 'INDIGO', labelEn: 'Indigo', labelAr: 'نيلي' },
  { value: 'MINT', labelEn: 'Mint', labelAr: 'نعناعي' },
  { value: 'AMBER', labelEn: 'Amber', labelAr: 'كهرماني' },
  { value: 'CORAL', labelEn: 'Coral', labelAr: 'مرجاني' },
];

export const PlaylistSlideAndAttachmentBuilder: React.FC<{
  showSlides: boolean;
  slides: ClassroomPlaylistSlide[];
  onSlidesChange: (next: ClassroomPlaylistSlide[]) => void;
  attachments: ClassroomPlaylistAttachment[];
  onAttachmentsChange: (next: ClassroomPlaylistAttachment[]) => void;
  isArabic: boolean;
}> = ({
  showSlides,
  slides,
  onSlidesChange,
  attachments,
  onAttachmentsChange,
  isArabic,
}) => {
  const [expandedSlideIdx, setExpandedSlideIdx] = useState<number | null>(
    slides.length > 0 ? 0 : null,
  );

  const updateSlide = (idx: number, patch: Partial<ClassroomPlaylistSlide>) => {
    const next = slides.map((s, i) => (i === idx ? { ...s, ...patch } : s));
    onSlidesChange(next);
  };

  const handleAddSlide = () => {
    if (slides.length >= MAX_PLAYLIST_SLIDES) return;
    const accents: SlideAccent[] = ['INDIGO', 'MINT', 'AMBER', 'CORAL'];
    const nextSlide = createEmptySlide(accents[slides.length % accents.length]);
    const next = [...slides, nextSlide];
    onSlidesChange(next);
    setExpandedSlideIdx(next.length - 1);
  };

  const handleDuplicateSlide = (idx: number) => {
    if (slides.length >= MAX_PLAYLIST_SLIDES) return;
    const copy: ClassroomPlaylistSlide = {
      ...slides[idx],
      bullets: slides[idx].bullets ? [...slides[idx].bullets] : undefined,
    };
    const next = [...slides.slice(0, idx + 1), copy, ...slides.slice(idx + 1)];
    onSlidesChange(next);
    setExpandedSlideIdx(idx + 1);
  };

  const handleRemoveSlide = (idx: number) => {
    const next = slides.filter((_, i) => i !== idx);
    onSlidesChange(next);
    if (expandedSlideIdx === idx) setExpandedSlideIdx(null);
    else if (expandedSlideIdx !== null && expandedSlideIdx > idx) {
      setExpandedSlideIdx(expandedSlideIdx - 1);
    }
  };

  const handleMoveSlide = (idx: number, dir: 'UP' | 'DOWN') => {
    const target = dir === 'UP' ? idx - 1 : idx + 1;
    if (target < 0 || target >= slides.length) return;
    onSlidesChange(moveItemInArray(slides, idx, dir));
    if (expandedSlideIdx === idx) setExpandedSlideIdx(target);
    else if (expandedSlideIdx === target) setExpandedSlideIdx(idx);
  };

  const handleAddAttachment = () => {
    if (attachments.length >= MAX_PLAYLIST_ATTACHMENTS) return;
    onAttachmentsChange([...attachments, { label: '', url: '', type: 'LINK' }]);
  };

  const updateAttachment = (idx: number, patch: Partial<ClassroomPlaylistAttachment>) => {
    onAttachmentsChange(attachments.map((a, i) => (i === idx ? { ...a, ...patch } : a)));
  };

  const removeAttachment = (idx: number) => {
    onAttachmentsChange(attachments.filter((_, i) => i !== idx));
  };

  return (
    <div className="stack-sm" style={{ gap: 12 }}>
      {showSlides ? (
        <div className="builder-section stack-xs" data-testid="playlist-slide-builder">
          <div className="row-between" style={{ gap: 8, flexWrap: 'wrap' }}>
            <span className="xs strong" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <Presentation size={14} style={{ color: 'var(--primary)' }} aria-hidden="true" />
              <span>
                {isArabic
                  ? `منشئ الشرائح (${slides.length} / ${MAX_PLAYLIST_SLIDES})`
                  : `Slide Deck Builder (${slides.length} / ${MAX_PLAYLIST_SLIDES})`}
              </span>
            </span>
            <button
              type="button"
              className="btn btn-outline"
              style={{ minHeight: 36, padding: '3px 10px', fontSize: 12 }}
              disabled={slides.length >= MAX_PLAYLIST_SLIDES}
              data-testid="add-slide-btn"
              onClick={handleAddSlide}
            >
              <Plus size={14} aria-hidden="true" />
              <span>{isArabic ? 'شريحة جديدة' : 'Add Slide'}</span>
            </button>
          </div>

          {slides.length === 0 ? (
            <div className="xs muted" style={{ padding: '6px 2px' }}>
              {isArabic
                ? 'لا توجد شرائح بعد. اضغط "شريحة جديدة" لإضافة شريحة بنقاط وملاحظات للمعلم وصورة.'
                : 'No slides yet. Tap "Add Slide" to build slides with bullets, images, Arabic notes, and tutor hints.'}
            </div>
          ) : (
            <div className="stack-xs" style={{ gap: 8 }}>
              {slides.map((slide, idx) => {
                const isExpanded = expandedSlideIdx === idx;
                const badImg = Boolean(slide.imageUrl?.trim() && !sanitizeMediaUrl(slide.imageUrl));
                return (
                  <div
                    key={idx}
                    className="builder-card stack-xs"
                    data-testid={`slide-editor-card-${idx}`}
                  >
                    <div className="row-between" style={{ gap: 6, flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        className="row"
                        style={{
                          gap: 6,
                          flex: 1,
                          minWidth: 0,
                          background: 'transparent',
                          border: 'none',
                          padding: '4px 0',
                          cursor: 'pointer',
                          textAlign: 'start',
                          color: 'var(--ink)',
                        }}
                        aria-expanded={isExpanded}
                        onClick={() => setExpandedSlideIdx(isExpanded ? null : idx)}
                      >
                        {isExpanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                        <span className="xs strong mono muted">#{idx + 1}</span>
                        <span
                          className="small strong"
                          dir="auto"
                          style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                        >
                          {slide.emoji ? `${slide.emoji} ` : ''}
                          {slide.title?.trim() || (isArabic ? 'شريحة بدون عنوان' : 'Untitled Slide')}
                        </span>
                      </button>

                      <div className="row" style={{ gap: 2 }}>
                        <button
                          type="button"
                          className="btn-icon"
                          disabled={idx === 0}
                          aria-label={isArabic ? 'نقل لأعلى' : 'Move slide up'}
                          onClick={() => handleMoveSlide(idx, 'UP')}
                        >
                          <ArrowUp size={14} />
                        </button>
                        <button
                          type="button"
                          className="btn-icon"
                          disabled={idx === slides.length - 1}
                          aria-label={isArabic ? 'نقل لأسفل' : 'Move slide down'}
                          onClick={() => handleMoveSlide(idx, 'DOWN')}
                        >
                          <ArrowDown size={14} />
                        </button>
                        <button
                          type="button"
                          className="btn-icon"
                          disabled={slides.length >= MAX_PLAYLIST_SLIDES}
                          aria-label={isArabic ? 'نسخ الشريحة' : 'Duplicate slide'}
                          onClick={() => handleDuplicateSlide(idx)}
                        >
                          <Copy size={14} />
                        </button>
                        <button
                          type="button"
                          className="btn-icon"
                          style={{ color: 'var(--secondary)' }}
                          aria-label={isArabic ? 'حذف الشريحة' : 'Delete slide'}
                          onClick={() => handleRemoveSlide(idx)}
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>

                    {isExpanded ? (
                      <div className="stack-xs" style={{ paddingTop: 6, gap: 8 }}>
                        <div className="grid-2" style={{ gap: 8 }}>
                          <label className="stack-xs">
                            <span className="xs strong">{isArabic ? 'عنوان الشريحة' : 'Slide Title'}</span>
                            <input
                              className="field"
                              dir="auto"
                              maxLength={120}
                              value={slide.title || ''}
                              onChange={(e) => updateSlide(idx, { title: e.target.value })}
                              placeholder={isArabic ? 'مثال: التحيات اليومية' : 'e.g. Polite Requests'}
                            />
                          </label>
                          <label className="stack-xs">
                            <span className="xs strong">{isArabic ? 'عنوان فرعي' : 'Subtitle'}</span>
                            <input
                              className="field"
                              dir="auto"
                              maxLength={180}
                              value={slide.subtitle || ''}
                              onChange={(e) => updateSlide(idx, { subtitle: e.target.value })}
                              placeholder={isArabic ? 'اختياري...' : 'Optional...'}
                            />
                          </label>
                        </div>

                        <div className="grid-3" style={{ gap: 8 }}>
                          <label className="stack-xs">
                            <span className="xs strong">{isArabic ? 'التصميم' : 'Layout'}</span>
                            <select
                              className="field"
                              value={slide.layout || 'SPOTLIGHT'}
                              onChange={(e) => updateSlide(idx, { layout: e.target.value as SlideLayout })}
                            >
                              {SLIDE_LAYOUTS.map((l) => (
                                <option key={l.value} value={l.value}>
                                  {isArabic ? l.labelAr : l.labelEn}
                                </option>
                              ))}
                            </select>
                          </label>
                          <label className="stack-xs">
                            <span className="xs strong">{isArabic ? 'اللون' : 'Accent'}</span>
                            <select
                              className="field"
                              value={slide.accent || 'INDIGO'}
                              onChange={(e) => updateSlide(idx, { accent: e.target.value as SlideAccent })}
                            >
                              {SLIDE_ACCENTS.map((a) => (
                                <option key={a.value} value={a.value}>
                                  {isArabic ? a.labelAr : a.labelEn}
                                </option>
                              ))}
                            </select>
                          </label>
                          <label className="stack-xs">
                            <span className="xs strong">{isArabic ? 'رمز' : 'Emoji'}</span>
                            <input
                              className="field"
                              maxLength={12}
                              value={slide.emoji || ''}
                              onChange={(e) => updateSlide(idx, { emoji: e.target.value })}
                              placeholder="🛫"
                            />
                          </label>
                        </div>

                        <label className="stack-xs">
                          <span className="xs strong">{isArabic ? 'النص الرئيسي' : 'Body'}</span>
                          <textarea
                            className="field"
                            dir="auto"
                            rows={2}
                            maxLength={4000}
                            value={slide.body || ''}
                            onChange={(e) => updateSlide(idx, { body: e.target.value })}
                            placeholder={isArabic ? 'شرح مختصر...' : 'Short explanation...'}
                          />
                        </label>

                        <label className="stack-xs">
                          <span className="xs strong">
                            {isArabic ? 'النقاط (نقطة في كل سطر)' : 'Bullet Points (one per line)'}
                          </span>
                          <textarea
                            className="field"
                            dir="auto"
                            rows={3}
                            value={formatSlideBulletsText(slide.bullets)}
                            onChange={(e) =>
                              updateSlide(idx, { bullets: parseSlideBulletsText(e.target.value) })
                            }
                            placeholder={
                              isArabic
                                ? 'بطاقة صعود الطائرة\nحقيبة اليد'
                                : 'Could I have a window seat?\nWhere is gate 12?'
                            }
                          />
                        </label>

                        <div className="grid-2" style={{ gap: 8 }}>
                          <label className="stack-xs">
                            <span className="xs strong">{isArabic ? 'رابط صورة الشريحة' : 'Slide Image URL'}</span>
                            <input
                              className="field mono"
                              dir="ltr"
                              type="url"
                              value={slide.imageUrl || ''}
                              onChange={(e) => updateSlide(idx, { imageUrl: e.target.value })}
                              placeholder="https://example.com/slide.png"
                            />
                            {badImg ? (
                              <span className="xs" style={{ color: 'var(--secondary)', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                                <AlertTriangle size={12} aria-hidden="true" />
                                {isArabic ? 'رابط غير مدعوم' : 'Use https://, http://, or /path'}
                              </span>
                            ) : null}
                          </label>
                          <label className="stack-xs">
                            <span className="xs strong">{isArabic ? 'تعليق الصورة' : 'Image Caption'}</span>
                            <input
                              className="field"
                              dir="auto"
                              maxLength={180}
                              value={slide.imageCaption || ''}
                              onChange={(e) => updateSlide(idx, { imageCaption: e.target.value })}
                            />
                          </label>
                        </div>

                        <label className="stack-xs">
                          <span className="xs strong">{isArabic ? 'ملاحظة بالعربية للطلاب' : 'Arabic Note (shown to students)'}</span>
                          <input
                            className="field"
                            dir="rtl"
                            maxLength={800}
                            value={slide.arabicNote || ''}
                            onChange={(e) => updateSlide(idx, { arabicNote: e.target.value })}
                            placeholder="راجع المصطلحات قبل البدء..."
                          />
                        </label>

                        <label className="stack-xs">
                          <span className="xs strong">
                            {isArabic ? 'ملاحظات المعلم (مخفية عن الطلاب)' : 'Tutor Speaker Notes (hidden from students)'}
                          </span>
                          <textarea
                            className="field"
                            dir="auto"
                            rows={2}
                            maxLength={1500}
                            value={slide.notes || ''}
                            onChange={(e) => updateSlide(idx, { notes: e.target.value })}
                            placeholder={isArabic ? 'تلميح لإدارة الشرح...' : 'Prompt students to repeat each phrase...'}
                          />
                        </label>
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : null}

      <div className="builder-section stack-xs" data-testid="playlist-attachment-builder">
        <div className="row-between" style={{ gap: 8, flexWrap: 'wrap' }}>
          <span className="xs strong" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <Paperclip size={14} style={{ color: 'var(--primary)' }} aria-hidden="true" />
            <span>
              {isArabic
                ? `المرفقات والروابط (${attachments.length} / ${MAX_PLAYLIST_ATTACHMENTS})`
                : `Materials & Attachments (${attachments.length} / ${MAX_PLAYLIST_ATTACHMENTS})`}
            </span>
          </span>
          <button
            type="button"
            className="btn btn-outline"
            style={{ minHeight: 36, padding: '3px 10px', fontSize: 12 }}
            disabled={attachments.length >= MAX_PLAYLIST_ATTACHMENTS}
            data-testid="add-attachment-btn"
            onClick={handleAddAttachment}
          >
            <Plus size={14} aria-hidden="true" />
            <span>{isArabic ? 'إضافة مرفق' : 'Add Material'}</span>
          </button>
        </div>

        {attachments.length === 0 ? (
          <span className="xs muted" style={{ padding: '4px 2px' }}>
            {isArabic
              ? 'أضف روابط لشرائح Google Slides أو PDF أو مقاطع صوتية (.mp3/.wav تُشغّل مباشرة) أو فيديو أو مستندات.'
              : 'Attach links to Google Slides, PDFs, audio clips (.mp3/.wav play inline), videos, images, or docs.'}
          </span>
        ) : (
          <div className="stack-xs" style={{ gap: 6 }}>
            {attachments.map((att, idx) => {
              const badUrl = Boolean(att.url.trim() && !sanitizeMediaUrl(att.url));
              return (
                <div
                  key={idx}
                  className="builder-card stack-xs"
                  data-testid={`attachment-editor-row-${idx}`}
                >
                  <div className="row" style={{ gap: 6, flexWrap: 'wrap', alignItems: 'flex-start' }}>
                    <input
                      className="field"
                      dir="auto"
                      maxLength={80}
                      style={{ flex: '1 1 120px', minWidth: 110 }}
                      value={att.label}
                      onChange={(e) => updateAttachment(idx, { label: e.target.value })}
                      placeholder={isArabic ? 'اسم الملف / الرابط' : 'Label (e.g. Listening Clip 1)'}
                    />
                    <select
                      className="field"
                      style={{ flex: '0 0 120px' }}
                      value={att.type || 'LINK'}
                      aria-label={isArabic ? 'نوع المرفق' : 'Attachment type'}
                      onChange={(e) =>
                        updateAttachment(idx, { type: e.target.value as ClassroomPlaylistAttachmentType })
                      }
                    >
                      {ATTACHMENT_TYPES.map((t) => (
                        <option key={t} value={t}>
                          {t === 'AUDIO' && isArabic ? 'صوت (AUDIO)' : t}
                        </option>
                      ))}
                    </select>
                    <div className="row" style={{ gap: 2 }}>
                      <button
                        type="button"
                        className="btn-icon"
                        disabled={idx === 0}
                        aria-label={isArabic ? 'نقل لأعلى' : 'Move up'}
                        onClick={() => onAttachmentsChange(moveItemInArray(attachments, idx, 'UP'))}
                      >
                        <ArrowUp size={14} />
                      </button>
                      <button
                        type="button"
                        className="btn-icon"
                        disabled={idx === attachments.length - 1}
                        aria-label={isArabic ? 'نقل لأسفل' : 'Move down'}
                        onClick={() => onAttachmentsChange(moveItemInArray(attachments, idx, 'DOWN'))}
                      >
                        <ArrowDown size={14} />
                      </button>
                      <button
                        type="button"
                        className="btn-icon"
                        style={{ color: 'var(--secondary)' }}
                        aria-label={isArabic ? 'حذف المرفق' : 'Remove material'}
                        onClick={() => removeAttachment(idx)}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                  <input
                    className="field mono"
                    dir="ltr"
                    type="url"
                    value={att.url}
                    onChange={(e) => updateAttachment(idx, { url: e.target.value })}
                    placeholder="https://docs.google.com/presentation/..."
                  />
                  {badUrl ? (
                    <span className="xs" style={{ color: 'var(--secondary)', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      <AlertTriangle size={12} aria-hidden="true" />
                      {isArabic ? 'رابط غير مدعوم — استخدم https:// أو http:// أو /path' : 'Unsupported URL — use https://, http://, or /path'}
                    </span>
                  ) : null}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
