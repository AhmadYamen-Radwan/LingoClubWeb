import type { BoardPage, BoardStroke, BoardTool, LaserPointerState } from '../../types/tutor';
import {
  BOARD_VIRTUAL_HEIGHT,
  BOARD_VIRTUAL_WIDTH,
  MAX_BOARD_IMAGE_DATA_URL_LEN,
  type HandwritingBounds,
} from '../../utils/tutorChamber';

export const SWATCHES = ['#1E293B', '#563AE4', '#0E9F6E', '#F59E0B', '#FF5A5F', '#0EA5E9'];

export const SHAPE_TOOLS = new Set<BoardTool>(['line', 'arrow', 'rect', 'ellipse']);

export interface WhiteboardTextSizePreset {
  id: 'S' | 'M' | 'L' | 'XL';
  label: string;
  width: number;
  previewPx: number;
}

export const WHITEBOARD_TEXT_SIZES: readonly WhiteboardTextSizePreset[] = [
  { id: 'S', label: 'S', width: 3, previewPx: 12 },
  { id: 'M', label: 'M', width: 5, previewPx: 14 },
  { id: 'L', label: 'L', width: 7, previewPx: 16 },
  { id: 'XL', label: 'XL', width: 9, previewPx: 18 },
] as const;

export function getTextSizeFontPx(strokeWidth: number): number {
  return Math.max(18, Math.min(48, Math.round(strokeWidth * 5.2)));
}

/**
 * Compute a tidy non-overlapping virtual coordinate for quick-typed text added
 * via the typing toolbar bar, stacking below previous text lines on the page.
 */
export function getNextTextInsertPoint(
  strokes: readonly BoardStroke[],
  strokeWidth: number,
  isRtlText = false,
): { x: number; y: number } {
  const baseX = isRtlText ? 80 : 64;
  const lineStep = Math.max(40, Math.round(getTextSizeFontPx(strokeWidth) * 1.45));
  const textStrokes = strokes.filter((s) => s.tool === 'text' && s.points.length >= 2);
  if (textStrokes.length === 0) {
    return { x: baseX, y: 68 };
  }
  const maxY = textStrokes.reduce((acc, s) => Math.max(acc, s.points[1] || 0), 68);
  const nextY = maxY + lineStep;
  if (nextY > BOARD_VIRTUAL_HEIGHT - 84) {
    // Wrap gracefully back near the top with slight horizontal offset
    return { x: Math.min(BOARD_VIRTUAL_WIDTH - 280, baseX + 44), y: 76 };
  }
  return { x: baseX, y: nextY };
}

export interface WhiteboardCanvasProps {
  strokes: BoardStroke[];
  canWrite: boolean;
  canClear: boolean;
  isArabic: boolean;
  authorUid: string;
  authorName: string;
  onCommitStroke: (stroke: BoardStroke) => void;
  onUndo: () => void;
  onRedo: () => void;
  canUndo: boolean;
  canRedo: boolean;
  onClear: () => void;
  readOnly?: boolean;
  compact?: boolean;
  /** Multi-page slide support (optional for lesson previews) */
  pages?: BoardPage[];
  activePageId?: string;
  canManageSlides?: boolean;
  onSelectPage?: (pageId: string) => void;
  onAddPage?: () => void;
  onDeletePage?: (pageId: string) => void;
  onUpdatePageBackground?: (pageId: string, backgroundImageUrl: string) => void;
  onClearPageBackground?: (pageId: string) => void;
  onOpenLessonCardPicker?: () => void;
  /** Ephemeral laser pointer collaboration */
  remoteLasers?: LaserPointerState[];
  onLaserMove?: (point: { x: number; y: number; color: string; pageId: string; active: boolean }) => void;
  /** Replace handwritten strokes with a recognized typed text stroke */
  onReplaceStrokesWithText?: (strokeIds: string[], textStroke: BoardStroke) => void;
  onNotify?: (msg: string, kind?: 'info' | 'badge' | 'error') => void;
  /** Optional floating students & mic approval popup content shown inside fullscreen mode */
  fullscreenStudentsSlot?: React.ReactNode;
  fullscreenStudentsCount?: number;
  fullscreenRaisedCount?: number;
  /** Optional student notes layer toggled via a floating pill anchored on the whiteboard */
  studentNotesSlot?: React.ReactNode;
  defaultLayer?: 'CANVAS' | 'NOTES';
}

export async function compressImageToDataUrl(file: File): Promise<string> {
  const rawUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Unsupported image format.'));
    el.src = rawUrl;
  });

  const maxDims = [960, 760, 620, 480];
  const qualities = [0.72, 0.56, 0.44, 0.34];

  for (const maxW of maxDims) {
    const ratio = Math.min(1, maxW / img.width, (maxW * (BOARD_VIRTUAL_HEIGHT / BOARD_VIRTUAL_WIDTH)) / img.height);
    const w = Math.max(1, Math.round(img.width * ratio));
    const h = Math.max(1, Math.round(img.height * ratio));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) break;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    for (const q of qualities) {
      const dataUrl = canvas.toDataURL('image/jpeg', q);
      if (dataUrl.length <= MAX_BOARD_IMAGE_DATA_URL_LEN - 2000) {
        return dataUrl;
      }
    }
  }
  throw new Error('Image is too large even after compression. Try a simpler image.');
}

export function renderHandwritingToBase64(
  strokes: BoardStroke[],
  bounds: HandwritingBounds,
): { base64: string; mimeType: 'image/png' } {
  const maxDim = 960;
  const scale = Math.min(2, Math.max(0.5, maxDim / Math.max(bounds.width, bounds.height)));
  const outW = Math.max(64, Math.round(bounds.width * scale));
  const outH = Math.max(64, Math.round(bounds.height * scale));

  // Render pen/highlighter/eraser strokes onto an isolated transparent layer first so erasers never paint white over nearby ink incorrectly
  const inkCanvas = document.createElement('canvas');
  inkCanvas.width = outW;
  inkCanvas.height = outH;
  const inkCtx = inkCanvas.getContext('2d');
  if (inkCtx) {
    inkCtx.scale(scale, scale);
    inkCtx.translate(-bounds.x, -bounds.y);
    inkCtx.lineCap = 'round';
    inkCtx.lineJoin = 'round';
    for (const s of strokes) {
      if ((s.tool !== 'pen' && s.tool !== 'highlighter' && s.tool !== 'eraser') || s.points.length < 2) {
        continue;
      }
      inkCtx.save();
      inkCtx.globalCompositeOperation = s.tool === 'eraser' ? 'destination-out' : 'source-over';
      inkCtx.globalAlpha = s.tool === 'highlighter' ? 0.4 : 1;
      inkCtx.strokeStyle = s.tool === 'eraser' ? '#000000' : s.color;
      inkCtx.lineWidth = Math.max(2, s.width);
      inkCtx.beginPath();
      inkCtx.moveTo(s.points[0], s.points[1]);
      for (let i = 2; i + 1 < s.points.length; i += 2) {
        inkCtx.lineTo(s.points[i], s.points[i + 1]);
      }
      inkCtx.stroke();
      inkCtx.restore();
    }
  }

  const outCanvas = document.createElement('canvas');
  outCanvas.width = outW;
  outCanvas.height = outH;
  const outCtx = outCanvas.getContext('2d');
  if (outCtx) {
    outCtx.fillStyle = '#FFFFFF';
    outCtx.fillRect(0, 0, outW, outH);
    outCtx.drawImage(inkCanvas, 0, 0);
  }

  const dataUrl = outCanvas.toDataURL('image/png');
  return { base64: dataUrl.split(',')[1] || '', mimeType: 'image/png' };
}
