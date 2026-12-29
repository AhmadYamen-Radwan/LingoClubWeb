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
  Eye,
  EyeOff,
  Focus,
  Highlighter,
  ImagePlus,
  Layers,
  Loader2,
  Lock,
  Maximize2,
  Minimize2,
  Minus,
  Pen,
  Pin,
  Plus,
  Redo2,
  Square,
  Trash2,
  Type,
  Undo2,
  Users,
  Wand2,
  X,
} from 'lucide-react';
import type { BoardPage, BoardTool } from '../../types/tutor';
import {
  MAX_BOARD_PAGES,
  MAX_BOARD_TEXT_LENGTH,
  type HandwritingBounds,
} from '../../utils/tutorChamber';
import { SWATCHES, WHITEBOARD_TEXT_SIZES } from './whiteboardUtils';
import { OVERLAY_COLORS, type OverlayTool } from '../../utils/whiteboardOverlay';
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
  studentsCount?: number;
  raisedCount?: number;
  studentsOpen?: boolean;
  hasStudentsPopup?: boolean;
  overlayActive?: boolean;
  overlayCount?: number;
  onToggleOverlay?: () => void;
  onToggleStudents?: () => void;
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
  studentsCount = 0,
  raisedCount = 0,
  studentsOpen = false,
  hasStudentsPopup = false,
  overlayActive = false,
  overlayCount = 0,
  onToggleOverlay,
  onToggleStudents,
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

  const studentsPopupBtn =
    isFullscreen && hasStudentsPopup && onToggleStudents ? (
      <button
        type="button"
        className={`btn ${studentsOpen || raisedCount > 0 ? 'btn-primary' : 'btn-outline'} wb-toolbar-btn`}
        aria-expanded={studentsOpen}
        aria-label={
          isArabic
            ? `الطلاب وطلبات المايك (${studentsCount})`
            : `Students & mic approval (${studentsCount})`
        }
        data-testid="wb-fullscreen-students-btn"
        style={{
          minHeight: 34,
          padding: '4px 10px',
          fontSize: 12,
          gap: 6,
          position: 'relative',
        }}
        onClick={onToggleStudents}
      >
        <Users size={15} />
        <span>{isArabic ? 'الطلاب' : 'Students'}</span>
        <bdi dir="ltr" className="mono tabular-nums" style={{ opacity: 0.9 }}>
          {studentsCount}
        </bdi>
        {raisedCount > 0 ? (
          <span
            className="wb-raised-badge mono tabular-nums"
            data-testid="wb-fullscreen-raised-badge"
          >
            ✋ {raisedCount}
          </span>
        ) : null}
      </button>
    ) : null;

  const fullscreenToggleBtn = (
    <button
      type="button"
      className={isFullscreen ? 'btn btn-primary wb-toolbar-btn' : 'btn btn-outline wb-toolbar-btn'}
      aria-label={isFullscreen ? copy.exitFullscreen : copy.fullscreen}
      title={isFullscreen ? copy.exitFullscreen : copy.fullscreen}
      data-testid="tutor-whiteboard-fullscreen-toggle"
      style={{ minHeight: 34, padding: '4px 10px', fontSize: 12, gap: 5 }}
      onClick={onToggleFullscreen}
    >
      {isFullscreen ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
      <span>{isFullscreen ? copy.exitFullscreen : copy.fullscreen}</span>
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
              const isTextTool = item.id === 'text';
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`${isTextTool ? 'btn btn-outline' : 'btn-icon'} wb-toolbar-btn ${active ? 'is-active' : ''}`}
                  aria-label={item.label}
                  title={item.label}
                  aria-pressed={active}
                  data-testid={isTextTool ? 'tutor-whiteboard-text-tool' : undefined}
                  style={{
                    ...(isTextTool
                      ? { minHeight: 34, padding: '4px 9px', fontSize: 12, gap: 4, fontWeight: 700 }
                      : undefined),
                    ...(active
                      ? {
                          background: item.id === 'laser' ? 'rgba(255, 90, 95, 0.14)' : 'var(--primary-soft)',
                          color: item.id === 'laser' ? 'var(--secondary)' : 'var(--primary)',
                          borderColor: item.id === 'laser' ? 'var(--secondary)' : 'var(--primary)',
                        }
                      : undefined),
                  }}
                  onClick={() => onToolChange(item.id)}
                >
                  {item.icon}
                  {isTextTool ? <span>{isArabic ? 'كتابة' : 'Type'}</span> : null}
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

            <BrushThicknessControl
              width={width}
              color={color}
              isEraser={tool === 'eraser'}
              isArabic={isArabic}
              onWidthChange={onWidthChange}
              testId="wb-brush-size-slider"
            />
          </div>

          <div className="row" style={{ gap: 3 }}>
            {onToggleOverlay ? (
              <button
                type="button"
                className={`btn ${overlayActive ? 'btn-primary' : 'btn-outline'} wb-toolbar-btn`}
                aria-pressed={overlayActive}
                title={
                  isArabic
                    ? 'طبقة إبراز المفاهيم فوق السبورة'
                    : 'Toggle concept highlight drawing overlay'
                }
                data-testid="wb-overlay-toggle-btn"
                style={{ minHeight: 34, padding: '4px 9px', fontSize: 12, gap: 5, fontWeight: 700 }}
                onClick={onToggleOverlay}
              >
                <Layers size={14} />
                <span>{isArabic ? 'طبقة إبراز' : 'Overlay'}</span>
                {overlayCount > 0 ? (
                  <bdi dir="ltr" className="wb-overlay-badge mono tabular-nums">
                    {overlayCount}
                  </bdi>
                ) : null}
              </button>
            ) : null}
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
            {studentsPopupBtn}
            {fullscreenToggleBtn}
          </div>
        </>
      ) : (
        <div className="row-between" style={{ width: '100%', gap: 8, minHeight: 36, flexWrap: 'wrap' }}>
          <div className="row small muted" style={{ gap: 6 }}>
            <Lock size={15} />
            <span>
              {isArabic
                ? 'وضع القراءة فقط — يمكن للمعلم تفعيل الرسم لك.'
                : 'View-only board — ask your tutor for write permission.'}
            </span>
          </div>
          <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
            {downloadBtn}
            {studentsPopupBtn}
            {fullscreenToggleBtn}
          </div>
        </div>
      )}
    </div>
  );
};

const BrushThicknessControl: React.FC<{
  width: number;
  color: string;
  isEraser: boolean;
  isArabic: boolean;
  onWidthChange: (width: number) => void;
  testId: string;
  compact?: boolean;
}> = ({ width, color, isEraser, isArabic, onWidthChange, testId, compact = false }) => {
  const safeWidth = Math.max(2, Math.min(10, Math.round(width)));
  const previewDotSize = Math.max(5, Math.min(16, safeWidth + 4));

  return (
    <label className={`wb-thickness-control ${compact ? 'is-compact' : ''}`}>
      <span className="xs muted strong" style={{ whiteSpace: 'nowrap' }}>
        {isArabic ? 'السُمك' : 'Stroke'}
      </span>
      <span className="wb-thickness-preview-slot" aria-hidden="true">
        <span
          className={`wb-thickness-dot ${isEraser ? 'is-eraser' : ''}`}
          style={{
            width: previewDotSize,
            height: previewDotSize,
            background: isEraser ? 'var(--surface)' : color,
          }}
        />
      </span>
      <input
        type="range"
        min={2}
        max={10}
        step={1}
        value={safeWidth}
        aria-label={isArabic ? 'سُمك الخط' : 'Brush stroke thickness'}
        data-testid={testId}
        onChange={(e) => onWidthChange(Number(e.target.value))}
        className="wb-thickness-slider"
      />
      <bdi dir="ltr" className="xs mono tabular-nums strong wb-thickness-readout">
        {safeWidth}px
      </bdi>
    </label>
  );
};

export const WhiteboardTypingBar: React.FC<{
  draft: string;
  width: number;
  color: string;
  isArabic: boolean;
  onDraftChange: (value: string) => void;
  onWidthChange: (width: number) => void;
  onPlaceText: () => void;
  onActivateTextTool: () => void;
}> = ({
  draft,
  width,
  color,
  isArabic,
  onDraftChange,
  onWidthChange,
  onPlaceText,
  onActivateTextTool,
}) => {
  const activeSizeId =
    WHITEBOARD_TEXT_SIZES.reduce((best, item) =>
      Math.abs(item.width - width) < Math.abs(best.width - width) ? item : best,
    WHITEBOARD_TEXT_SIZES[1]).id;

  return (
    <form
      className="wb-typing-bar"
      data-testid="tutor-whiteboard-typing-bar"
      onSubmit={(e) => {
        e.preventDefault();
        onPlaceText();
      }}
    >
      <div className="row" style={{ gap: 5, alignItems: 'center', flexShrink: 0 }}>
        <Type size={14} style={{ color: 'var(--primary)' }} />
        <span className="xs strong">
          {isArabic ? 'أدوات الكتابة:' : 'Typing:'}
        </span>
        <div className="row" style={{ gap: 3 }}>
          {WHITEBOARD_TEXT_SIZES.map((preset) => {
            const active = activeSizeId === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                className={`wb-size-chip mono ${active ? 'is-active' : ''}`}
                aria-pressed={active}
                title={isArabic ? `حجم النص ${preset.label}` : `Text size ${preset.label}`}
                data-testid={`wb-text-size-${preset.id}`}
                onClick={() => {
                  onWidthChange(preset.width);
                  onActivateTextTool();
                }}
              >
                {preset.label}
              </button>
            );
          })}
        </div>
        <span
          aria-hidden="true"
          className="wb-color-dot"
          style={{ background: color }}
        />
        <BrushThicknessControl
          width={width}
          color={color}
          isEraser={false}
          isArabic={isArabic}
          onWidthChange={onWidthChange}
          testId="wb-typing-stroke-slider"
          compact
        />
      </div>

      <input
        type="text"
        dir="auto"
        className="field"
        maxLength={MAX_BOARD_TEXT_LENGTH}
        value={draft}
        data-testid="tutor-whiteboard-quick-type-input"
        placeholder={
          isArabic
            ? 'اكتب نصاً وأضفه للسبورة، أو انقر في أي مكان للكتابة...'
            : 'Type text to add to the board, or click anywhere to place...'
        }
        onFocus={onActivateTextTool}
        onChange={(e) => onDraftChange(e.target.value)}
        style={{
          flex: '1 1 200px',
          minHeight: 34,
          padding: '4px 10px',
          fontSize: 13,
          background: 'var(--surface)',
        }}
      />

      <button
        type="submit"
        className="btn btn-primary wb-toolbar-btn"
        disabled={!draft.trim()}
        data-testid="tutor-whiteboard-quick-type-add"
        style={{ minHeight: 34, padding: '4px 12px', fontSize: 12, whiteSpace: 'nowrap' }}
      >
        <Plus size={14} />
        <span>{isArabic ? 'إضافة نص' : 'Add Text'}</span>
      </button>
    </form>
  );
};

export const WhiteboardOverlayBar: React.FC<{
  overlayTool: OverlayTool;
  overlayColor: string;
  overlayVisible: boolean;
  overlayCount: number;
  hasPinnable: boolean;
  isArabic: boolean;
  onToolChange: (tool: OverlayTool) => void;
  onColorChange: (color: string) => void;
  onToggleVisible: () => void;
  onUndo: () => void;
  onPinToBoard: () => void;
  onClear: () => void;
  onClose: () => void;
}> = ({
  overlayTool,
  overlayColor,
  overlayVisible,
  overlayCount,
  hasPinnable,
  isArabic,
  onToolChange,
  onColorChange,
  onToggleVisible,
  onUndo,
  onPinToBoard,
  onClear,
  onClose,
}) => {
  const tools: Array<{ id: OverlayTool; label: string; icon: React.ReactNode }> = [
    { id: 'marker', label: isArabic ? 'قلم إبراز' : 'Glow Marker', icon: <Highlighter size={14} /> },
    { id: 'box', label: isArabic ? 'مربع مفهوم' : 'Concept Box', icon: <Square size={14} /> },
    { id: 'ring', label: isArabic ? 'دائرة تركيز' : 'Circle', icon: <Circle size={14} /> },
    { id: 'spotlight', label: isArabic ? 'إضاءة تركيز' : 'Spotlight', icon: <Focus size={14} /> },
  ];

  return (
    <div
      className="wb-overlay-bar"
      data-testid="wb-overlay-toolbar"
      role="region"
      aria-label={isArabic ? 'طبقة إبراز المفاهيم' : 'Concept highlight overlay'}
    >
      <div className="row" style={{ gap: 5, flexWrap: 'wrap', alignItems: 'center' }}>
        <span className="xs strong row" style={{ gap: 4, color: '#92400e', marginInlineEnd: 2 }}>
          <Layers size={14} />
          <span>{isArabic ? 'طبقة الإبراز:' : 'Highlight Overlay:'}</span>
        </span>
        {tools.map((item) => {
          const active = overlayTool === item.id;
          return (
            <button
              key={item.id}
              type="button"
              className={`wb-overlay-tool-btn ${active ? 'is-active' : ''}`}
              aria-pressed={active}
              data-testid={`wb-overlay-tool-${item.id}`}
              onClick={() => onToolChange(item.id)}
            >
              {item.icon}
              <span>{item.label}</span>
            </button>
          );
        })}

        <span aria-hidden="true" style={{ width: 1, height: 20, background: 'var(--outline)', marginInline: 2 }} />

        {OVERLAY_COLORS.map((sw) => {
          const selected = overlayColor === sw;
          return (
            <button
              key={sw}
              type="button"
              className={`wb-swatch-btn ${selected ? 'is-selected' : ''}`}
              aria-label={`${isArabic ? 'لون الإبراز' : 'Highlight color'} ${sw}`}
              aria-pressed={selected}
              onClick={() => onColorChange(sw)}
              style={{
                width: 22,
                height: 22,
                borderRadius: '50%',
                border: selected ? '2px solid var(--ink)' : '1px solid var(--outline)',
                background: sw,
                cursor: 'pointer',
                padding: 0,
              }}
            />
          );
        })}
      </div>

      <div className="row" style={{ gap: 4, flexWrap: 'wrap', alignItems: 'center' }}>
        <button
          type="button"
          className="btn btn-outline wb-toolbar-btn"
          style={{ minHeight: 30, padding: '2px 8px', fontSize: 11, gap: 4 }}
          aria-pressed={overlayVisible}
          data-testid="wb-overlay-visibility-btn"
          onClick={onToggleVisible}
        >
          {overlayVisible ? <Eye size={13} /> : <EyeOff size={13} />}
          <span>{overlayVisible ? (isArabic ? 'إخفاء' : 'Hide') : (isArabic ? 'إظهار' : 'Show')}</span>
        </button>
        <button
          type="button"
          className="btn-icon wb-toolbar-btn"
          style={{ width: 30, height: 30, minHeight: 30 }}
          aria-label={isArabic ? 'تراجع عن الإبراز' : 'Undo highlight'}
          title={isArabic ? 'تراجع عن الإبراز' : 'Undo highlight'}
          disabled={overlayCount === 0}
          data-testid="wb-overlay-undo-btn"
          onClick={onUndo}
        >
          <Undo2 size={14} />
        </button>
        <button
          type="button"
          className="btn btn-outline wb-toolbar-btn"
          style={{ minHeight: 30, padding: '2px 8px', fontSize: 11, gap: 4 }}
          disabled={!hasPinnable}
          title={
            isArabic
              ? 'تثبيت علامات الإبراز على السبورة المشتركة لكل الطلاب'
              : 'Pin marker, box & circle highlights permanently onto the shared board'
          }
          data-testid="wb-overlay-pin-btn"
          onClick={onPinToBoard}
        >
          <Pin size={13} />
          <span>{isArabic ? 'تثبيت للسبورة' : 'Pin to Board'}</span>
        </button>
        <button
          type="button"
          className="btn btn-outline wb-toolbar-btn"
          style={{ minHeight: 30, padding: '2px 8px', fontSize: 11, color: 'var(--secondary)' }}
          disabled={overlayCount === 0}
          data-testid="wb-overlay-clear-btn"
          onClick={onClear}
        >
          <Trash2 size={13} />
          <span>{isArabic ? 'مسح الطبقة' : 'Clear'}</span>
        </button>
        <button
          type="button"
          className="btn-icon wb-toolbar-btn"
          style={{ width: 30, height: 30, minHeight: 30 }}
          aria-label={isArabic ? 'إغلاق طبقة الإبراز' : 'Exit overlay mode'}
          title={isArabic ? 'إغلاق طبقة الإبراز' : 'Exit overlay mode'}
          onClick={onClose}
        >
          <X size={14} />
        </button>
      </div>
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
