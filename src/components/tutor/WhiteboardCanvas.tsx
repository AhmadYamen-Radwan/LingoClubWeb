import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Arrow as KonvaArrow,
  Circle as KonvaCircle,
  Ellipse as KonvaEllipse,
  Group as KonvaGroup,
  Image as KonvaImage,
  Layer,
  Line,
  Rect as KonvaRect,
  Stage,
  Text as KonvaText,
} from 'react-konva';
import type Konva from 'konva';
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
import type { BoardPage, BoardStroke, BoardTool, LaserPointerState } from '../../types/tutor';
import {
  BOARD_VIRTUAL_HEIGHT,
  BOARD_VIRTUAL_WIDTH,
  DEFAULT_BOARD_PAGE_ID,
  MAX_BOARD_IMAGE_DATA_URL_LEN,
  MAX_BOARD_PAGES,
  MAX_BOARD_TEXT_LENGTH,
  MAX_STROKE_POINTS,
  getHandwritingStrokesBounds,
  type HandwritingBounds,
} from '../../utils/tutorChamber';
import { getTutorCopy } from './tutorCopy';

const SWATCHES = ['#1E293B', '#563AE4', '#0E9F6E', '#F59E0B', '#FF5A5F', '#0EA5E9'];

interface WhiteboardCanvasProps {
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
}

const SHAPE_TOOLS = new Set<BoardTool>(['line', 'arrow', 'rect', 'ellipse']);

async function compressImageToDataUrl(file: File): Promise<string> {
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

function renderHandwritingToBase64(strokes: BoardStroke[], bounds: HandwritingBounds): { base64: string; mimeType: 'image/png' } {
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

function renderStrokeShape(s: BoardStroke, keyPrefix = '') {
  const opacity = s.tool === 'highlighter' ? 0.34 : 1;
  const key = `${keyPrefix}${s.id}`;

  if (s.tool === 'text' && s.text && s.points.length >= 2) {
    return (
      <KonvaText
        key={key}
        x={s.points[0]}
        y={s.points[1]}
        text={s.text}
        fontSize={Math.max(18, Math.min(48, Math.round(s.width * 5.2)))}
        fontFamily="system-ui, -apple-system, sans-serif"
        fontStyle="600"
        fill={s.color}
        width={Math.max(180, BOARD_VIRTUAL_WIDTH - s.points[0] - 24)}
        wrap="word"
        listening={false}
      />
    );
  }

  if (s.tool === 'line' && s.points.length >= 4) {
    return (
      <Line
        key={key}
        points={s.points.slice(0, 4)}
        stroke={s.color}
        strokeWidth={s.width}
        lineCap="round"
        listening={false}
      />
    );
  }

  if (s.tool === 'arrow' && s.points.length >= 4) {
    return (
      <KonvaArrow
        key={key}
        points={s.points.slice(0, 4)}
        stroke={s.color}
        fill={s.color}
        strokeWidth={s.width}
        pointerLength={Math.max(12, s.width * 3.2)}
        pointerWidth={Math.max(10, s.width * 2.8)}
        lineCap="round"
        lineJoin="round"
        listening={false}
      />
    );
  }

  if (s.tool === 'rect' && s.points.length >= 4) {
    const [x1, y1, x2, y2] = s.points;
    return (
      <KonvaRect
        key={key}
        x={Math.min(x1, x2)}
        y={Math.min(y1, y2)}
        width={Math.max(2, Math.abs(x2 - x1))}
        height={Math.max(2, Math.abs(y2 - y1))}
        stroke={s.color}
        strokeWidth={s.width}
        cornerRadius={6}
        listening={false}
      />
    );
  }

  if (s.tool === 'ellipse' && s.points.length >= 4) {
    const [x1, y1, x2, y2] = s.points;
    return (
      <KonvaEllipse
        key={key}
        x={(x1 + x2) / 2}
        y={(y1 + y2) / 2}
        radiusX={Math.max(2, Math.abs(x2 - x1) / 2)}
        radiusY={Math.max(2, Math.abs(y2 - y1) / 2)}
        stroke={s.color}
        strokeWidth={s.width}
        listening={false}
      />
    );
  }

  return (
    <Line
      key={key}
      points={s.points}
      stroke={s.tool === 'eraser' ? '#FFFFFF' : s.color}
      strokeWidth={s.width}
      opacity={opacity}
      tension={0.4}
      lineCap="round"
      lineJoin="round"
      globalCompositeOperation={s.tool === 'eraser' ? 'destination-out' : 'source-over'}
      listening={false}
    />
  );
}

export const WhiteboardCanvas: React.FC<WhiteboardCanvasProps> = ({
  strokes,
  canWrite,
  canClear,
  isArabic,
  authorUid,
  authorName,
  onCommitStroke,
  onUndo,
  onRedo,
  canUndo,
  canRedo,
  onClear,
  readOnly = false,
  compact = false,
  pages,
  activePageId = DEFAULT_BOARD_PAGE_ID,
  canManageSlides = false,
  onSelectPage,
  onAddPage,
  onDeletePage,
  onUpdatePageBackground,
  onClearPageBackground,
  onOpenLessonCardPicker,
  remoteLasers = [],
  onLaserMove,
  onReplaceStrokesWithText,
  onNotify,
}) => {
  const copy = getTutorCopy(isArabic);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<Konva.Stage | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [size, setSize] = useState({ width: 640, height: 373 });
  const [tool, setTool] = useState<BoardTool>('pen');
  const [color, setColor] = useState('#563AE4');
  const [width, setWidth] = useState(4);
  const [draftPoints, setDraftPoints] = useState<number[] | null>(null);
  const [textDraft, setTextDraft] = useState<{ x: number; y: number; value: string } | null>(null);
  const [localLaser, setLocalLaser] = useState<{ x: number; y: number } | null>(null);
  const [bgImageEl, setBgImageEl] = useState<HTMLImageElement | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [recognizing, setRecognizing] = useState(false);
  const [recognizedDraft, setRecognizedDraft] = useState<{ text: string; bounds: HandwritingBounds } | null>(null);

  const drawingRef = useRef(false);
  const draftRef = useRef<number[]>([]);
  const lastLaserEmitRef = useRef(0);
  const laserFadeTimerRef = useRef<number | null>(null);

  const activePage = useMemo(() => {
    if (!pages || pages.length === 0) return null;
    return pages.find((p) => p.id === activePageId) || pages[0];
  }, [pages, activePageId]);

  const activePageIndex = useMemo(() => {
    if (!pages || !activePage) return 0;
    const idx = pages.findIndex((p) => p.id === activePage.id);
    return idx >= 0 ? idx : 0;
  }, [pages, activePage]);

  const hasSlideBackground = Boolean(activePage?.backgroundImageUrl || activePage?.lessonCard);

  useEffect(() => {
    const src = activePage?.backgroundImageUrl || '';
    if (!src) {
      setBgImageEl(null);
      return;
    }
    let alive = true;
    const img = new Image();
    img.onload = () => {
      if (alive) setBgImageEl(img);
    };
    img.onerror = () => {
      if (alive) setBgImageEl(null);
    };
    img.src = src;
    return () => {
      alive = false;
    };
  }, [activePage?.backgroundImageUrl]);

  useEffect(() => {
    if (!isFullscreen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !textDraft) {
        setIsFullscreen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isFullscreen, textDraft]);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      if (isFullscreen) {
        const availW = Math.max(240, Math.floor(rect.width));
        const availH = Math.max(180, Math.floor(rect.height));
        const fitScale = Math.min(availW / BOARD_VIRTUAL_WIDTH, availH / BOARD_VIRTUAL_HEIGHT);
        setSize({
          width: Math.max(240, Math.floor(BOARD_VIRTUAL_WIDTH * fitScale)),
          height: Math.max(180, Math.floor(BOARD_VIRTUAL_HEIGHT * fitScale)),
        });
        return;
      }
      const w = Math.max(240, Math.floor(rect.width));
      const h = Math.max(180, Math.floor(w * (BOARD_VIRTUAL_HEIGHT / BOARD_VIRTUAL_WIDTH)));
      setSize({ width: w, height: compact ? Math.min(h, 260) : h });
    };
    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    window.addEventListener('resize', updateSize);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', updateSize);
    };
  }, [compact, isFullscreen]);

  useEffect(() => {
    // Cancel pending text/recognition drafts when switching slides or losing write access
    setTextDraft(null);
    setDraftPoints(null);
    setRecognizedDraft(null);
    drawingRef.current = false;
  }, [activePageId, canWrite]);

  useEffect(() => {
    return () => {
      if (laserFadeTimerRef.current) window.clearTimeout(laserFadeTimerRef.current);
    };
  }, []);

  const scaleX = size.width / BOARD_VIRTUAL_WIDTH;
  const scaleY = size.height / BOARD_VIRTUAL_HEIGHT;

  const getVirtualPoint = (): { x: number; y: number } | null => {
    const stage = stageRef.current;
    if (!stage) return null;
    const pos = stage.getPointerPosition();
    if (!pos) return null;
    return {
      x: Math.max(0, Math.min(BOARD_VIRTUAL_WIDTH, Math.round((pos.x / scaleX) * 10) / 10)),
      y: Math.max(0, Math.min(BOARD_VIRTUAL_HEIGHT, Math.round((pos.y / scaleY) * 10) / 10)),
    };
  };

  const emitLaser = (pt: { x: number; y: number }, active: boolean) => {
    if (active) {
      setLocalLaser(pt);
      if (laserFadeTimerRef.current) window.clearTimeout(laserFadeTimerRef.current);
      laserFadeTimerRef.current = window.setTimeout(() => setLocalLaser(null), 1400);
    } else {
      setLocalLaser(null);
    }
    if (!onLaserMove) return;
    const now = Date.now();
    if (active && now - lastLaserEmitRef.current < 48) return;
    lastLaserEmitRef.current = now;
    onLaserMove({
      x: pt.x,
      y: pt.y,
      color: '#FF5A5F',
      pageId: activePage?.id || activePageId,
      active,
    });
  };

  const commitTextDraft = () => {
    if (!textDraft) return;
    const clean = textDraft.value.trim().slice(0, MAX_BOARD_TEXT_LENGTH);
    const { x, y } = textDraft;
    setTextDraft(null);
    if (!clean) return;
    onCommitStroke({
      id: `st_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
      authorUid,
      authorName,
      tool: 'text',
      color,
      width,
      points: [x, y],
      text: clean,
      pageId: activePage?.id || activePageId,
      createdAtMs: Date.now(),
    });
  };

  const handlePointerDown = () => {
    if (readOnly || !canWrite) return;
    const pt = getVirtualPoint();
    if (!pt) return;

    if (tool === 'laser') {
      drawingRef.current = true;
      emitLaser(pt, true);
      return;
    }

    if (tool === 'text') {
      setTextDraft({ x: pt.x, y: pt.y, value: '' });
      return;
    }

    drawingRef.current = true;
    if (SHAPE_TOOLS.has(tool)) {
      draftRef.current = [pt.x, pt.y, pt.x, pt.y];
      setDraftPoints([pt.x, pt.y, pt.x, pt.y]);
      return;
    }
    draftRef.current = [pt.x, pt.y];
    setDraftPoints([pt.x, pt.y]);
  };

  const handlePointerMove = () => {
    if (readOnly || !canWrite) return;
    const pt = getVirtualPoint();
    if (!pt) return;

    if (tool === 'laser') {
      if (drawingRef.current) {
        emitLaser(pt, true);
      }
      return;
    }

    if (!drawingRef.current) return;
    if (SHAPE_TOOLS.has(tool)) {
      const next = [draftRef.current[0], draftRef.current[1], pt.x, pt.y];
      draftRef.current = next;
      setDraftPoints(next);
      return;
    }

    if (draftRef.current.length >= MAX_STROKE_POINTS) return;
    const lastX = draftRef.current[draftRef.current.length - 2];
    const lastY = draftRef.current[draftRef.current.length - 1];
    if (Math.hypot(pt.x - lastX, pt.y - lastY) < 2) return;
    draftRef.current.push(pt.x, pt.y);
    setDraftPoints([...draftRef.current]);
  };

  const finishStroke = () => {
    if (tool === 'laser') {
      if (drawingRef.current) {
        drawingRef.current = false;
        emitLaser(localLaser || { x: 0, y: 0 }, false);
      }
      return;
    }
    if (!drawingRef.current) return;
    drawingRef.current = false;
    const pts = draftRef.current;
    draftRef.current = [];
    setDraftPoints(null);
    if (pts.length < 2) return;
    const effectiveWidth =
      tool === 'highlighter' ? width * 3.5 : tool === 'eraser' ? width * 4 : width;
    const finalPts =
      SHAPE_TOOLS.has(tool) && pts.length >= 4
        ? pts.slice(0, 4)
        : pts.length === 2
        ? [pts[0], pts[1], pts[0] + 0.5, pts[1] + 0.5]
        : pts;
    if (SHAPE_TOOLS.has(tool) && Math.hypot(finalPts[2] - finalPts[0], finalPts[3] - finalPts[1]) < 4) {
      return;
    }
    onCommitStroke({
      id: `st_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
      authorUid,
      authorName,
      tool,
      color: tool === 'eraser' ? '#FFFFFF' : color,
      width: effectiveWidth,
      points: finalPts,
      pageId: activePage?.id || activePageId,
      createdAtMs: Date.now(),
    });
  };

  const effectiveDraftWidth = useMemo(() => {
    if (tool === 'highlighter') return width * 3.5;
    if (tool === 'eraser') return width * 4;
    return width;
  }, [tool, width]);

  const draftPreviewStroke = useMemo<BoardStroke | null>(() => {
    if (!draftPoints || draftPoints.length < 2) return null;
    return {
      id: 'draft',
      authorUid,
      authorName,
      tool,
      color: tool === 'eraser' ? '#FFFFFF' : color,
      width: effectiveDraftWidth,
      points: draftPoints,
      createdAtMs: 0,
    };
  }, [draftPoints, authorUid, authorName, tool, color, effectiveDraftWidth]);

  const handwritingBounds = useMemo(() => getHandwritingStrokesBounds(strokes), [strokes]);

  const handleConvertHandwriting = async () => {
    if (recognizing || !canWrite) return;
    const bounds = getHandwritingStrokesBounds(strokes);
    if (!bounds) {
      onNotify?.(
        isArabic ? 'اكتب شيئاً بالقلم أولاً ثم اضغط تحويل لنص.' : 'Write something with the pen first, then tap To text.',
        'info',
      );
      return;
    }

    setRecognizing(true);
    try {
      const { base64, mimeType } = renderHandwritingToBase64(strokes, bounds);
      const res = await fetch('/api/ai/recognize-handwriting', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64: base64,
          mimeType,
          languageHint: isArabic ? 'AUTO' : 'AUTO',
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { text?: string; error?: string };
      if (!res.ok) {
        onNotify?.(data.error || (isArabic ? 'تعذّرت قراءة الكتابة اليدوية.' : 'Could not read handwriting right now.'), 'error');
        return;
      }
      const text = String(data.text || '').trim();
      if (!text) {
        onNotify?.(
          isArabic ? 'لم يُعثر على كتابة يدوية واضحة على هذه الشريحة.' : 'No readable handwriting found on this slide.',
          'info',
        );
        return;
      }
      setRecognizedDraft({ text, bounds });
    } catch {
      onNotify?.(isArabic ? 'حدث خطأ في الاتصال أثناء قراءة الكتابة.' : 'Network error while reading handwriting.', 'error');
    } finally {
      setRecognizing(false);
    }
  };

  const applyRecognizedText = (replaceStrokes: boolean) => {
    if (!recognizedDraft) return;
    const clean = recognizedDraft.text.trim().slice(0, MAX_BOARD_TEXT_LENGTH);
    const { bounds } = recognizedDraft;
    setRecognizedDraft(null);
    if (!clean) return;
    const textStroke: BoardStroke = {
      id: `st_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
      authorUid,
      authorName,
      tool: 'text',
      color: bounds.color || color,
      width: Math.max(4, Math.min(8, Math.round(bounds.height / 24))),
      points: [
        bounds.x + 8,
        replaceStrokes ? bounds.y + 8 : Math.min(BOARD_VIRTUAL_HEIGHT - 64, bounds.y + bounds.height + 8),
      ],
      text: clean,
      pageId: activePage?.id || activePageId,
      createdAtMs: Date.now(),
    };
    if (replaceStrokes && onReplaceStrokesWithText) {
      onReplaceStrokesWithText(bounds.strokeIds, textStroke);
    } else {
      onCommitStroke(textStroke);
    }
    onNotify?.(isArabic ? 'تم تحويل الكتابة إلى نص!' : 'Converted handwriting to text!', 'badge');
  };

  const handleDownloadPng = () => {
    const stage = stageRef.current;
    if (!stage) return;
    try {
      const dataUrl = stage.toDataURL({ pixelRatio: 2, mimeType: 'image/png' });
      const link = document.createElement('a');
      link.download = `lingoclub-slide-${activePageIndex + 1}.png`;
      link.href = dataUrl;
      document.body.appendChild(link);
      link.click();
      link.remove();
      onNotify?.(isArabic ? 'تم حفظ صورة السبورة!' : 'Whiteboard PNG downloaded!', 'badge');
    } catch {
      onNotify?.(isArabic ? 'تعذّر حفظ الصورة.' : 'Could not export PNG.', 'error');
    }
  };

  const handleImageFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !onUpdatePageBackground || !activePage) return;
    if (!file.type.startsWith('image/')) {
      onNotify?.(isArabic ? 'اختر ملف صورة صالح.' : 'Please choose an image file.', 'error');
      return;
    }
    try {
      const dataUrl = await compressImageToDataUrl(file);
      onUpdatePageBackground(activePage.id, dataUrl);
      onNotify?.(isArabic ? 'تمت إضافة صورة الخلفية!' : 'Slide background updated!', 'badge');
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'Failed to load image.', 'error');
    }
  };

  const activeImageRect = useMemo(() => {
    if (!bgImageEl) return null;
    const fit = Math.min(BOARD_VIRTUAL_WIDTH / bgImageEl.width, BOARD_VIRTUAL_HEIGHT / bgImageEl.height);
    const w = bgImageEl.width * fit;
    const h = bgImageEl.height * fit;
    return {
      x: (BOARD_VIRTUAL_WIDTH - w) / 2,
      y: (BOARD_VIRTUAL_HEIGHT - h) / 2,
      width: w,
      height: h,
    };
  }, [bgImageEl]);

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
      className="btn-icon"
      aria-label={copy.downloadPng}
      title={copy.downloadPng}
      data-testid="tutor-whiteboard-download"
      onClick={handleDownloadPng}
    >
      <Download size={15} />
    </button>
  );

  const fullscreenToggleBtn = (
    <button
      type="button"
      className={isFullscreen ? 'btn btn-outline' : 'btn-icon'}
      aria-label={isFullscreen ? copy.exitFullscreen : copy.fullscreen}
      title={isFullscreen ? copy.exitFullscreen : copy.fullscreen}
      data-testid="tutor-whiteboard-fullscreen-toggle"
      style={isFullscreen ? { minHeight: 34, padding: '4px 10px', fontSize: 12 } : undefined}
      onClick={() => setIsFullscreen((prev) => !prev)}
    >
      {isFullscreen ? <Minimize2 size={15} /> : <Maximize2 size={16} />}
      {isFullscreen ? <span>{copy.exitFullscreen}</span> : null}
    </button>
  );

  const visibleRemoteLasers = useMemo(
    () => remoteLasers.filter((l) => l.pageId === (activePage?.id || activePageId)),
    [remoteLasers, activePage?.id, activePageId],
  );

  const slideBar =
    !readOnly && pages && pages.length > 0 && onSelectPage ? (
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
        <div className="row" style={{ gap: 4 }}>
          <button
            type="button"
            className="btn-icon"
            style={{ width: 30, height: 30, minHeight: 30 }}
            aria-label={copy.prevSlide}
            disabled={activePageIndex <= 0}
            onClick={() => onSelectPage(pages[Math.max(0, activePageIndex - 1)].id)}
          >
            {isArabic ? <ChevronRight size={15} /> : <ChevronLeft size={15} />}
          </button>
          <span className="xs strong mono tabular-nums" data-testid="tutor-whiteboard-page-indicator">
            {activePageIndex + 1} / {pages.length}
          </span>
          <button
            type="button"
            className="btn-icon"
            style={{ width: 30, height: 30, minHeight: 30 }}
            aria-label={copy.nextSlide}
            disabled={activePageIndex >= pages.length - 1}
            onClick={() => onSelectPage(pages[Math.min(pages.length - 1, activePageIndex + 1)].id)}
          >
            {isArabic ? <ChevronLeft size={15} /> : <ChevronRight size={15} />}
          </button>
          {canManageSlides && onAddPage ? (
            <button
              type="button"
              className="btn btn-outline"
              style={{ minHeight: 28, padding: '2px 8px', fontSize: 11 }}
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
              className="btn-icon"
              style={{ width: 28, height: 28, minHeight: 28, color: 'var(--secondary)' }}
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
                  onChange={(e) => void handleImageFileChange(e)}
                />
                <button
                  type="button"
                  className="btn btn-outline"
                  style={{ minHeight: 28, padding: '2px 8px', fontSize: 11 }}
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
                className="btn btn-outline"
                style={{ minHeight: 28, padding: '2px 8px', fontSize: 11 }}
                onClick={onOpenLessonCardPicker}
              >
                <BookOpen size={12} />
                <span>{copy.lessonCard}</span>
              </button>
            ) : null}
            {hasSlideBackground && onClearPageBackground ? (
              <button
                type="button"
                className="btn btn-outline"
                style={{ minHeight: 28, padding: '2px 8px', fontSize: 11 }}
                onClick={() => onClearPageBackground(activePage.id)}
              >
                <X size={12} />
                <span>{copy.clearBg}</span>
              </button>
            ) : null}
          </div>
        ) : null}
      </div>
    ) : null;

  const boardContent = (
    <div
      className="stack-xs"
      dir={isArabic ? 'rtl' : 'ltr'}
      data-testid={isFullscreen ? 'tutor-whiteboard-fullscreen' : undefined}
      style={
        isFullscreen
          ? {
              position: 'fixed',
              inset: 0,
              zIndex: 1000,
              width: '100vw',
              height: '100dvh',
              padding: 12,
              background: 'var(--bg)',
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
              boxSizing: 'border-box',
            }
          : { width: '100%' }
      }
    >
      {!readOnly ? (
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
                      className={`btn-icon ${active ? 'active' : ''}`}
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
                      onClick={() => setTool(item.id)}
                    >
                      {item.icon}
                    </button>
                  );
                })}

                <span aria-hidden="true" style={{ width: 1, height: 22, background: 'var(--outline)', margin: '0 4px' }} />

                {SWATCHES.map((sw) => (
                  <button
                    key={sw}
                    type="button"
                    aria-label={`${isArabic ? 'لون' : 'Color'} ${sw}`}
                    onClick={() => {
                      setColor(sw);
                      if (tool === 'eraser' || tool === 'laser') setTool('pen');
                    }}
                    style={{
                      width: 22,
                      height: 22,
                      borderRadius: '50%',
                      border: color === sw && tool !== 'eraser' && tool !== 'laser' ? '2px solid var(--ink)' : '1px solid var(--outline)',
                      background: sw,
                      cursor: 'pointer',
                      padding: 0,
                    }}
                  />
                ))}

                <input
                  type="range"
                  min={2}
                  max={10}
                  value={width}
                  aria-label={isArabic ? 'سُمك الخط' : 'Brush size'}
                  onChange={(e) => setWidth(Number(e.target.value))}
                  style={{ width: 58, accentColor: 'var(--primary)', marginInlineStart: 4 }}
                />
              </div>

              <div className="row" style={{ gap: 3 }}>
                <button
                  type="button"
                  className="btn btn-outline"
                  style={{ minHeight: 30, padding: '2px 8px', fontSize: 11 }}
                  disabled={recognizing || !handwritingBounds}
                  aria-label={copy.handwritingToText}
                  title={copy.handwritingToText}
                  data-testid="tutor-whiteboard-to-text"
                  onClick={() => void handleConvertHandwriting()}
                >
                  {recognizing ? <Loader2 size={13} className="animate-spin" /> : <Wand2 size={13} />}
                  <span>{recognizing ? copy.convertingHandwriting : copy.handwritingToText}</span>
                </button>
                <button type="button" className="btn-icon" aria-label={copy.undo} title={copy.undo} disabled={!canUndo} onClick={onUndo}>
                  <Undo2 size={15} />
                </button>
                <button type="button" className="btn-icon" aria-label={copy.redo} title={copy.redo} disabled={!canRedo} onClick={onRedo}>
                  <Redo2 size={15} />
                </button>
                {downloadBtn}
                {canClear ? (
                  <button
                    type="button"
                    className="btn-icon"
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
                <span>{isArabic ? 'وضع القراءة فقط — يمكن للمعلم تفعيل الرسم لك.' : 'View-only board — ask your tutor for write permission.'}</span>
              </div>
              <div className="row" style={{ gap: 4 }}>
                {downloadBtn}
                {fullscreenToggleBtn}
              </div>
            </div>
          )}
        </div>
      ) : null}

      {slideBar}

      {recognizedDraft ? (
        <div
          className="row-between"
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
            value={recognizedDraft.text}
            onChange={(e) => setRecognizedDraft({ ...recognizedDraft, text: e.target.value })}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                applyRecognizedText(true);
              } else if (e.key === 'Escape') {
                e.stopPropagation();
                setRecognizedDraft(null);
              }
            }}
            style={{ flex: '1 1 200px', minHeight: 34, padding: '4px 10px', background: 'var(--surface)' }}
          />
          <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-primary"
              style={{ minHeight: 32, padding: '4px 10px', fontSize: 12 }}
              onClick={() => applyRecognizedText(true)}
            >
              <Check size={13} />
              <span>{copy.replaceWithText}</span>
            </button>
            <button
              type="button"
              className="btn btn-outline"
              style={{ minHeight: 32, padding: '4px 10px', fontSize: 12 }}
              onClick={() => applyRecognizedText(false)}
            >
              <span>{copy.keepBoth}</span>
            </button>
            <button
              type="button"
              className="btn-icon"
              aria-label={copy.cancel}
              style={{ width: 32, height: 32, minHeight: 32 }}
              onClick={() => setRecognizedDraft(null)}
            >
              <X size={14} />
            </button>
          </div>
        </div>
      ) : null}

      <div
        ref={wrapRef}
        data-testid="tutor-whiteboard-surface"
        style={
          isFullscreen
            ? {
                flex: 1,
                minHeight: 0,
                width: '100%',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                background: 'var(--surface-variant)',
                borderRadius: 14,
                border: '1px solid var(--outline)',
                overflow: 'hidden',
              }
            : {
                position: 'relative',
                width: '100%',
                backgroundColor: '#FFFFFF',
                borderRadius: 14,
                border: '1px solid var(--outline)',
                overflow: 'hidden',
                touchAction: canWrite && !readOnly ? 'none' : 'auto',
                cursor:
                  canWrite && !readOnly
                    ? tool === 'text'
                      ? 'text'
                      : tool === 'laser'
                      ? 'none'
                      : 'crosshair'
                    : 'default',
                lineHeight: 0,
              }
        }
      >
        <div
          style={{
            position: 'relative',
            width: size.width,
            height: size.height,
            backgroundColor: '#FFFFFF',
            borderRadius: isFullscreen ? 12 : undefined,
            border: isFullscreen ? '1px solid var(--outline)' : undefined,
            overflow: 'hidden',
            touchAction: canWrite && !readOnly ? 'none' : 'auto',
            cursor:
              canWrite && !readOnly
                ? tool === 'text'
                  ? 'text'
                  : tool === 'laser'
                  ? 'none'
                  : 'crosshair'
                : 'default',
            lineHeight: 0,
          }}
        >
          <Stage
            ref={stageRef}
            width={size.width}
            height={size.height}
            scaleX={scaleX}
            scaleY={scaleY}
            onMouseDown={handlePointerDown}
            onMouseMove={handlePointerMove}
            onMouseUp={finishStroke}
            onMouseLeave={finishStroke}
            onTouchStart={handlePointerDown}
            onTouchMove={handlePointerMove}
            onTouchEnd={finishStroke}
          >
            {/* Separate background layer so eraser destination-out never erases the slide image or card */}
            <Layer listening={false}>
              <KonvaRect x={0} y={0} width={BOARD_VIRTUAL_WIDTH} height={BOARD_VIRTUAL_HEIGHT} fill="#FFFFFF" />
              {bgImageEl && activeImageRect ? (
                <KonvaImage
                  image={bgImageEl}
                  x={activeImageRect.x}
                  y={activeImageRect.y}
                  width={activeImageRect.width}
                  height={activeImageRect.height}
                />
              ) : null}
              {!bgImageEl && activePage?.lessonCard ? (
                <KonvaGroup x={70} y={56}>
                  <KonvaRect
                    width={BOARD_VIRTUAL_WIDTH - 140}
                    height={BOARD_VIRTUAL_HEIGHT - 112}
                    fill="#F8F7FF"
                    stroke="#C7BEFB"
                    strokeWidth={3}
                    cornerRadius={22}
                  />
                  <KonvaRect
                    x={0}
                    y={0}
                    width={BOARD_VIRTUAL_WIDTH - 140}
                    height={14}
                    fill="#563AE4"
                    cornerRadius={[22, 22, 0, 0]}
                  />
                  <KonvaText
                    x={48}
                    y={44}
                    width={BOARD_VIRTUAL_WIDTH - 236}
                    text={activePage.lessonCard.title}
                    fontSize={38}
                    fontStyle="bold"
                    fontFamily="system-ui, -apple-system, sans-serif"
                    fill="#1E1B4B"
                    wrap="word"
                  />
                  {activePage.lessonCard.subtitle ? (
                    <KonvaText
                      x={48}
                      y={104}
                      width={BOARD_VIRTUAL_WIDTH - 236}
                      text={activePage.lessonCard.subtitle}
                      fontSize={22}
                      fontFamily="system-ui, -apple-system, sans-serif"
                      fill="#563AE4"
                      wrap="word"
                    />
                  ) : null}
                  {activePage.lessonCard.body ? (
                    <KonvaText
                      x={48}
                      y={activePage.lessonCard.subtitle ? 156 : 114}
                      width={BOARD_VIRTUAL_WIDTH - 236}
                      height={BOARD_VIRTUAL_HEIGHT - 300}
                      text={activePage.lessonCard.body}
                      fontSize={24}
                      lineHeight={1.45}
                      fontFamily="system-ui, -apple-system, sans-serif"
                      fill="#334155"
                      wrap="word"
                    />
                  ) : null}
                </KonvaGroup>
              ) : null}
            </Layer>

            {/* Annotations & drawings layer */}
            <Layer>
              {strokes.map((s) => renderStrokeShape(s))}
              {draftPreviewStroke ? renderStrokeShape(draftPreviewStroke, 'draft_') : null}
            </Layer>

            {/* Ephemeral laser pointers layer */}
            <Layer listening={false}>
              {localLaser ? (
                <KonvaGroup x={localLaser.x} y={localLaser.y}>
                  <KonvaCircle radius={20} fill="rgba(255,90,95,0.22)" />
                  <KonvaCircle radius={8} fill="#FF5A5F" stroke="#FFFFFF" strokeWidth={2} />
                </KonvaGroup>
              ) : null}
              {visibleRemoteLasers.map((laser) => (
                <KonvaGroup key={laser.uid} x={laser.x} y={laser.y}>
                  <KonvaCircle radius={22} fill="rgba(255,90,95,0.24)" />
                  <KonvaCircle radius={8} fill={laser.color || '#FF5A5F'} stroke="#FFFFFF" strokeWidth={2} />
                  <KonvaText
                    x={14}
                    y={-12}
                    text={laser.authorName}
                    fontSize={16}
                    fontStyle="bold"
                    fontFamily="system-ui, -apple-system, sans-serif"
                    fill="#B91C1C"
                  />
                </KonvaGroup>
              ))}
            </Layer>
          </Stage>

          {textDraft ? (
            <div
              style={{
                position: 'absolute',
                left: Math.max(6, Math.min(size.width - 210, textDraft.x * scaleX)),
                top: Math.max(6, Math.min(size.height - 46, textDraft.y * scaleY)),
                zIndex: 10,
                display: 'flex',
                alignItems: 'center',
                gap: 4,
                padding: 4,
                borderRadius: 10,
                background: 'var(--surface)',
                border: '1px solid var(--primary)',
                boxShadow: '0 6px 20px rgba(0,0,0,0.12)',
              }}
            >
              <input
                type="text"
                autoFocus
                dir="auto"
                maxLength={MAX_BOARD_TEXT_LENGTH}
                value={textDraft.value}
                placeholder={isArabic ? 'اكتب هنا...' : 'Type text...'}
                onChange={(e) => setTextDraft({ ...textDraft, value: e.target.value })}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    commitTextDraft();
                  } else if (e.key === 'Escape') {
                    e.stopPropagation();
                    setTextDraft(null);
                  }
                }}
                style={{
                  width: 150,
                  border: 'none',
                  outline: 'none',
                  background: 'transparent',
                  color: 'var(--ink)',
                  fontSize: 13,
                  padding: '2px 4px',
                }}
              />
              <button
                type="button"
                className="btn-icon"
                style={{ width: 26, height: 26, minHeight: 26, background: 'var(--primary)', color: '#fff' }}
                aria-label={copy.save}
                onClick={commitTextDraft}
              >
                <Check size={13} />
              </button>
              <button
                type="button"
                className="btn-icon"
                style={{ width: 26, height: 26, minHeight: 26 }}
                aria-label={copy.cancel}
                onClick={() => setTextDraft(null)}
              >
                <X size={13} />
              </button>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );

  if (isFullscreen) {
    return createPortal(boardContent, document.body);
  }
  return boardContent;
};
