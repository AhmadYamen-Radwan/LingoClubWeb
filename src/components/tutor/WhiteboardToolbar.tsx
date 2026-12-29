import React from 'react';
import {
  ArrowUpRight,
  BookOpen,
  Check,
  ChevronLeft,
  ChevronRight,
  Circle,
  Crosshair,
  Download,
  Eraser,
  Highlighter,
  ImagePlus,
  Loader2,
  Lock,
  Maximize2,
  Minimize2,
  Minus,
  Pen,
  Plus,
  Redo2,
  Square,
  Trash2,
  Type,
  Undo2,
  Wand2,
  X,
} from 'lucide-react';
import type { BoardPage, BoardTool } from '../../types/tutor';
import {
  MAX_BOARD_PAGES,
  MAX_BOARD_TEXT_LENGTH,
  type HandwritingBounds,
} from '../../utils/tutorChamber';
import { SWATCHES } from './whiteboardUtils';
import { getTutorCopy } from './tutorCopy';

export const WhiteboardSlideBar: React.FC<{
  pages: BoardPage[];
  activePage: BoardPage | null;
  activePageIndex: number;
  canManageSlides: boolean;
  hasSlideBackground: boolean;
  isArabic: boolean;
  fileInputRef: React.RefObject<HTMLInputElement | null>;
  onSelectPage: (pageId: string) => void;
  onAddPage?: () => void;
  onDeletePage?: (pageId: string) => void;
  onUpdatePageBackground?: (pageId: string, url: string) => void;
  onClearPageBackground?: (pageId: string) => void;
  onOpenLessonCardPicker?: () => void;
  onImageFileChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
}> = ({
  pages,
  activePage,
  activePageIndex,
  canManageSlides,
  hasSlideBackground,
  isArabic,
  fileInputRef,
  onSelectPage,
  onAddPage,
  onDeletePage,
  onUpdatePageBackground,
  onClearPageBackground,
  onOpenLessonCardPicker,
  onImageFileChange,
}) => {
  const copy = getTutorCopy(isArabic);
  return (
    <div
      className="row-between wb-scroll-rail"
      style={{
        flexWrap: 'wrap',
        gap: 6,
        padding: '6px 10px',
        borderRadius: 10,
        border: '1px solid var(--outline-soft)',
        background: 'var(--surface-variant)',
        flexShrink: 0,
      }}
    >
      <div className="row" style={{ gap: 4, alignItems: 'center' }}>
        <button
          type="button"
          className="btn-icon wb-toolbar-btn"
          style={{ width: 32, height: 32, minHeight: 32 }}
          aria-label={copy.prevSlide}
          disabled={activePageIndex <= 0}
          onClick={() => onSelectPage(pages[Math.max(0, activePageIndex - 1)].id)}
        >
          {isArabic ? <ChevronRight size={15} /> : <ChevronLeft size={15} />}
        </button>
        <bdi dir="ltr" className="xs strong mono tabular-nums" data-testid="tutor-whiteboard-page-indicator">
          {activePageIndex + 1} / {pages.length}
        </bdi>
        <button
          type="button"
          className="btn-icon wb-toolbar-btn"
          style={{ width: 32, height: 32, minHeight: 32 }}
          aria-label={copy.nextSlide}
          disabled={activePageIndex >= pages.length - 1}
          onClick={() => onSelectPage(pages[Math.min(pages.length - 1, activePageIndex + 1)].id)}
        >
          {isArabic ? <ChevronLeft size={15} /> : <ChevronRight size={15} />}
        </button>
        {canManageSlides && onAddPage ? (
          <button
            type="button"
            className="btn btn-outline wb-toolbar-btn"
            style={{ minHeight: 30, padding: '2px 9px', fontSize: 11 }}
            disabled={pages.length >= MAX_BOARD_PAGES}
            onClick={onAddPage}
          >
            <Plus size={12} />
            <span>{copy.addSlide}</span>
          </button>
        ) : null}
        {canManageSlides && onDeletePage && pages.length > 1 && activePage ? (
          <button
            type="button"
            className="btn-icon wb-toolbar-btn"
            style={{ width: 30, height: 30, minHeight: 30, color: 'var(--secondary)' }}
            aria-label={copy.delete}
            title={copy.delete}
            onClick={() => onDeletePage(activePage.id)}
          >
            <Trash2 size={13} />
          </button>
        ) : null}
      </div>

      {canManageSlides && activePage ? (
        <div className="row" style={{ gap: 4, flexWrap: 'wrap' }}>
          {onUpdatePageBackground ? (
            <>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                style={{ display: 'none' }}
                onChange={onImageFileChange}
              />
              <button
                type="button"
                className="btn btn-outline wb-toolbar-btn"
                style={{ minHeight: 30, padding: '2px 9px', fontSize: 11 }}
                onClick={() => fileInputRef.current?.click()}
              >
                <ImagePlus size={12} />
                <span>{copy.uploadBg}</span>
              </button>
            </>
          ) : null}
          {onOpenLessonCardPicker ? (
            <button
              type="button"
              className="btn btn-outline wb-toolbar-btn"
              style={{ minHeight: 30, padding: '2px 9px', fontSize: 11 }}
              onClick={onOpenLessonCardPicker}
            >
              <BookOpen size={12} />
              <span>{copy.lessonCard}</span>
            </button>
          ) : null}
          {hasSlideBackground && onClearPageBackground ? (
            <button
              type="button"
              className="btn btn-outline wb-toolbar-btn"
              style={{ minHeight: 30, padding: '2px 9px', fontSize: 11 }}
              onClick={() => onClearPageBackground(activePage.id)}
            >
              <X size={12} />
              <span>{copy.clearBg}</span>
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
};

export const WhiteboardToolbar: React.FC<{
  tool: BoardTool;
  color: string;
  width: number;
  canWrite: boolean;
  canClear: boolean;
  canUndo: boolean;
  canRedo: boolean;
  isArabic: boolean;
  isFullscreen: boolean;
  recognizing: boolean;
  hasHandwriting: boolean;
  onToolChange: (tool: BoardTool) => void;
  onColorChange: (color: string) => void;
  onWidthChange: (width: number) => void;
  onConvertHandwriting: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onDownloadPng: () => void;
  onClear: () => void;
  onToggleFullscreen: () => void;
}> = ({
  tool,
  color,
  width,
  canWrite,
  canClear,
  canUndo,
  canRedo,
  isArabic,
  isFullscreen,
  recognizing,
  hasHandwriting,
  onToolChange,
  onColorChange,
  onWidthChange,
  onConvertHandwriting,
  onUndo,
  onRedo,
  onDownloadPng,
  onClear,
  onToggleFullscreen,
}) => {
  const copy = getTutorCopy(isArabic);

  const toolItems: Array<{ id: BoardTool; label: string; icon: React.ReactNode }> = [
    { id: 'pen', label: isArabic ? 'قلم' : 'Pen', icon: <Pen size={15} /> },
    { id: 'highlighter', label: isArabic ? 'تحديد' : 'Highlighter', icon: <Highlighter size={15} /> },
    { id: 'line', label: isArabic ? 'خط' : 'Line', icon: <Minus size={15} /> },
    { id: 'arrow', label: isArabic ? 'سهم' : 'Arrow', icon: <ArrowUpRight size={15} /> },
    { id: 'rect', label: isArabic ? 'مربع' : 'Rectangle', icon: <Square size={14} /> },
    { id: 'ellipse', label: isArabic ? 'دائرة' : 'Circle', icon: <Circle size={14} /> },
    { id: 'text', label: isArabic ? 'نص' : 'Text', icon: <Type size={15} /> },
    { id: 'laser', label: isArabic ? 'مؤشر ليزر' : 'Laser pointer', icon: <Crosshair size={15} /> },
    { id: 'eraser', label: isArabic ? 'ممحاة' : 'Eraser', icon: <Eraser size={15} /> },
  ];

  const downloadBtn = (
    <button
      type="button"
      className="btn-icon wb-toolbar-btn"
      aria-label={copy.downloadPng}
      title={copy.downloadPng}
      data-testid="tutor-whiteboard-download"
      onClick={onDownloadPng}
    >
      <Download size={15} />
    </button>
  );

  const fullscreenToggleBtn = (
    <button
      type="button"
      className={isFullscreen ? 'btn btn-outline wb-toolbar-btn' : 'btn-icon wb-toolbar-btn'}
      aria-label={isFullscreen ? copy.exitFullscreen : copy.fullscreen}
      title={isFullscreen ? copy.exitFullscreen : copy.fullscreen}
      data-testid="tutor-whiteboard-fullscreen-toggle"
      style={isFullscreen ? { minHeight: 34, padding: '4px 10px', fontSize: 12 } : undefined}
      onClick={onToggleFullscreen}
    >
      {isFullscreen ? <Minimize2 size={15} /> : <Maximize2 size={16} />}
      {isFullscreen ? <span>{copy.exitFullscreen}</span> : null}
    </button>
  );

  return (
    <div
      className="row-between"
      style={{
        flexWrap: 'wrap',
        gap: 8,
        padding: '8px 10px',
        borderRadius: 12,
        border: '1px solid var(--outline)',
        background: 'var(--surface)',
        flexShrink: 0,
      }}
    >
      {canWrite ? (
        <>
          <div className="row wb-scroll-rail" style={{ gap: 3, flexWrap: 'wrap', maxWidth: '100%' }}>
            {toolItems.map((item) => {
              const active = tool === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`btn-icon wb-toolbar-btn ${active ? 'is-active' : ''}`}
                  aria-label={item.label}
                  title={item.label}
                  aria-pressed={active}
                  style={
                    active
                      ? {
                          background: item.id === 'laser' ? 'rgba(255, 90, 95, 0.14)' : 'var(--primary-soft)',
                          color: item.id === 'laser' ? 'var(--secondary)' : 'var(--primary)',
                        }
                      : undefined
                  }
                  onClick={() => onToolChange(item.id)}
                >
                  {item.icon}
                </button>
              );
            })}

            <span aria-hidden="true" style={{ width: 1, height: 22, background: 'var(--outline)', marginInline: 4 }} />

            {SWATCHES.map((sw) => {
              const selected = color === sw && tool !== 'eraser' && tool !== 'laser';
              return (
                <button
                  key={sw}
                  type="button"
                  className={`wb-swatch-btn ${selected ? 'is-selected' : ''}`}
                  aria-label={`${isArabic ? 'لون' : 'Color'} ${sw}`}
                  aria-pressed={selected}
                  onClick={() => {
                    onColorChange(sw);
                    if (tool === 'eraser' || tool === 'laser') onToolChange('pen');
                  }}
                  style={{
                    width: 24,
                    height: 24,
                    borderRadius: '50%',
                    border: selected ? '2px solid var(--ink)' : '1px solid var(--outline)',
                    background: sw,
                    cursor: 'pointer',
                    padding: 0,
                  }}
                />
              );
            })}

            <input
              type="range"
              min={2}
              max={10}
              value={width}
              aria-label={isArabic ? 'سُمك الخط' : 'Brush size'}
              onChange={(e) => onWidthChange(Number(e.target.value))}
              style={{ width: 58, accentColor: 'var(--primary)', marginInlineStart: 4 }}
            />
          </div>

          <div className="row" style={{ gap: 3 }}>
            <button
              type="button"
              className="btn btn-outline wb-toolbar-btn"
              style={{ minHeight: 32, padding: '2px 9px', fontSize: 11 }}
              disabled={recognizing || !hasHandwriting}
              aria-label={copy.handwritingToText}
              title={copy.handwritingToText}
              data-testid="tutor-whiteboard-to-text"
              onClick={onConvertHandwriting}
            >
              {recognizing ? <Loader2 size={13} className="animate-spin" /> : <Wand2 size={13} />}
              <span>{recognizing ? copy.convertingHandwriting : copy.handwritingToText}</span>
            </button>
            <button
              type="button"
              className="btn-icon wb-toolbar-btn"
              aria-label={copy.undo}
              title={copy.undo}
              disabled={!canUndo}
              onClick={onUndo}
            >
              <Undo2 size={15} />
            </button>
            <button
              type="button"
              className="btn-icon wb-toolbar-btn"
              aria-label={copy.redo}
              title={copy.redo}
              disabled={!canRedo}
              onClick={onRedo}
            >
              <Redo2 size={15} />
            </button>
            {downloadBtn}
            {canClear ? (
              <button
                type="button"
                className="btn-icon wb-toolbar-btn"
                aria-label={copy.clearBoard}
                title={copy.clearBoard}
                style={{ color: 'var(--secondary)' }}
                onClick={onClear}
              >
                <Trash2 size={15} />
              </button>
            ) : null}
            {fullscreenToggleBtn}
          </div>
        </>
      ) : (
        <div className="row-between" style={{ width: '100%', gap: 8, minHeight: 36 }}>
          <div className="row small muted" style={{ gap: 6 }}>
            <Lock size={15} />
            <span>
              {isArabic
                ? 'وضع القراءة فقط — يمكن للمعلم تفعيل الرسم لك.'
                : 'View-only board — ask your tutor for write permission.'}
            </span>
          </div>
          <div className="row" style={{ gap: 4 }}>
            {downloadBtn}
            {fullscreenToggleBtn}
          </div>
        </div>
      )}
    </div>
  );
};

export const WhiteboardRecognitionBar: React.FC<{
  draft: { text: string; bounds: HandwritingBounds };
  isArabic: boolean;
  onChange: (text: string) => void;
  onApply: (replaceStrokes: boolean) => void;
  onCancel: () => void;
}> = ({ draft, isArabic, onChange, onApply, onCancel }) => {
  const copy = getTutorCopy(isArabic);
  return (
    <div
      className="row-between wb-preview-bar"
      data-testid="handwriting-preview-bar"
      style={{
        flexWrap: 'wrap',
        gap: 8,
        padding: '8px 10px',
        borderRadius: 12,
        border: '1px solid var(--primary)',
        background: 'var(--primary-soft)',
        flexShrink: 0,
      }}
    >
      <input
        type="text"
        dir="auto"
        className="field"
        maxLength={MAX_BOARD_TEXT_LENGTH}
        value={draft.text}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            onApply(true);
          } else if (e.key === 'Escape') {
            e.stopPropagation();
            onCancel();
          }
        }}
        style={{ flex: '1 1 200px', minHeight: 36, padding: '4px 10px', background: 'var(--surface)' }}
      />
      <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
        <button
          type="button"
          className="btn btn-primary wb-toolbar-btn"
          style={{ minHeight: 34, padding: '4px 10px', fontSize: 12 }}
          onClick={() => onApply(true)}
        >
          <Check size={13} />
          <span>{copy.replaceWithText}</span>
        </button>
        <button
          type="button"
          className="btn btn-outline wb-toolbar-btn"
          style={{ minHeight: 34, padding: '4px 10px', fontSize: 12 }}
          onClick={() => onApply(false)}
        >
          <span>{copy.keepBoth}</span>
        </button>
        <button
          type="button"
          className="btn-icon wb-toolbar-btn"
          aria-label={copy.cancel}
          style={{ width: 34, height: 34, minHeight: 34 }}
          onClick={onCancel}
        >
          <X size={14} />
        </button>
      </div>
    </div>
  );
};
