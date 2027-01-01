import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Layer, Stage } from 'react-konva';
import type Konva from 'konva';
import { Check, NotebookPen, PenTool, X } from 'lucide-react';
import type { BoardStroke, BoardTool } from '../../types/tutor';
import {
  BOARD_VIRTUAL_HEIGHT,
  BOARD_VIRTUAL_WIDTH,
  DEFAULT_BOARD_PAGE_ID,
  MAX_BOARD_TEXT_LENGTH,
  MAX_STROKE_POINTS,
  getHandwritingStrokesBounds,
  type HandwritingBounds,
} from '../../utils/tutorChamber';
import {
  playBoardClearChime,
  playBoardConvertChime,
  playBoardSlideChime,
  playBoardUndoChime,
} from './classroomCues';
import {
  SHAPE_TOOLS,
  compressImageToDataUrl,
  getNextTextInsertPoint,
  getTextSizeFontPx,
  renderHandwritingToBase64,
  type WhiteboardCanvasProps,
} from './whiteboardUtils';
import {
  WhiteboardBackgroundLayer,
  WhiteboardLaserLayer,
  renderStrokeShape,
} from './WhiteboardShapes';
import {
  WhiteboardRecognitionBar,
  WhiteboardSlideBar,
  WhiteboardToolbar,
  WhiteboardTypingBar,
  WhiteboardOverlayBar,
} from './WhiteboardToolbar';
import { WhiteboardOverlayLayer } from './WhiteboardOverlayLayer';
import {
  MAX_OVERLAY_ITEMS_PER_SLIDE,
  OVERLAY_COLORS,
  filterOverlayByPage,
  isValidOverlayAnnotation,
  overlayHasPinnableItems,
  overlayToBoardStroke,
  type OverlayAnnotation,
  type OverlayTool,
} from '../../utils/whiteboardOverlay';
import { getTutorCopy } from './tutorCopy';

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
  fullscreenStudentsSlot,
  fullscreenStudentsCount = 0,
  fullscreenRaisedCount = 0,
  studentNotesSlot,
  defaultLayer = 'CANVAS',
}) => {
  const copy = getTutorCopy(isArabic);
  const shellRef = useRef<HTMLDivElement | null>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<Konva.Stage | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [size, setSize] = useState({ width: 640, height: 373 });
  const [tool, setTool] = useState<BoardTool>('pen');
  const [color, setColor] = useState('#563AE4');
  const [width, setWidth] = useState(4);
  const [draftPoints, setDraftPoints] = useState<number[] | null>(null);
  const [textDraft, setTextDraft] = useState<{ x: number; y: number; value: string } | null>(null);
  const [quickTextDraft, setQuickTextDraft] = useState('');
  const [localLaser, setLocalLaser] = useState<{ x: number; y: number } | null>(null);
  const [bgImageEl, setBgImageEl] = useState<HTMLImageElement | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [studentsOpen, setStudentsOpen] = useState(false);
  const [recognizing, setRecognizing] = useState(false);
  const [recognizedDraft, setRecognizedDraft] = useState<{ text: string; bounds: HandwritingBounds } | null>(null);
  const [overlayActive, setOverlayActive] = useState(false);
  const [overlayVisible, setOverlayVisible] = useState(true);
  const [overlayTool, setOverlayTool] = useState<OverlayTool>('marker');
  const [overlayColor, setOverlayColor] = useState<string>(OVERLAY_COLORS[0]);
  const [overlayItems, setOverlayItems] = useState<OverlayAnnotation[]>([]);
  const [overlayDraftPoints, setOverlayDraftPoints] = useState<number[] | null>(null);
  const [activeLayer, setActiveLayer] = useState<'CANVAS' | 'NOTES'>(defaultLayer);

  useEffect(() => {
    if (!studentNotesSlot && activeLayer === 'NOTES') {
      setActiveLayer('CANVAS');
    }
  }, [studentNotesSlot, activeLayer]);

  const drawingRef = useRef(false);
  const draftRef = useRef<number[]>([]);
  const overlayDrawingRef = useRef(false);
  const overlayDraftRef = useRef<number[]>([]);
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

  const textDraftRef = useRef(textDraft);
  textDraftRef.current = textDraft;
  const studentsOpenRef = useRef(studentsOpen);
  studentsOpenRef.current = studentsOpen;
  const nativeFsEnteredRef = useRef(false);

  const toggleFullscreen = () => {
    setIsFullscreen((prev) => {
      const next = !prev;
      if (!next) {
        setStudentsOpen(false);
        nativeFsEnteredRef.current = false;
        if (document.fullscreenElement) {
          void document.exitFullscreen?.().catch(() => undefined);
        }
      }
      return next;
    });
  };

  useEffect(() => {
    if (!isFullscreen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const shellEl = shellRef.current;

    const onFullscreenChange = () => {
      if (!document.fullscreenElement && nativeFsEnteredRef.current) {
        nativeFsEnteredRef.current = false;
        setIsFullscreen(false);
        setStudentsOpen(false);
      } else if (document.fullscreenElement) {
        nativeFsEnteredRef.current = true;
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !textDraftRef.current) {
        if (studentsOpenRef.current) {
          setStudentsOpen(false);
          return;
        }
        nativeFsEnteredRef.current = false;
        setIsFullscreen(false);
        if (document.fullscreenElement) {
          void document.exitFullscreen?.().catch(() => undefined);
        }
      }
    };
    document.addEventListener('fullscreenchange', onFullscreenChange);
    window.addEventListener('keydown', onKeyDown);

    if (shellEl && !document.fullscreenElement && typeof shellEl.requestFullscreen === 'function') {
      void shellEl.requestFullscreen().catch(() => undefined);
    }

    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener('fullscreenchange', onFullscreenChange);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isFullscreen]);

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
    setTextDraft(null);
    setDraftPoints(null);
    setOverlayDraftPoints(null);
    setRecognizedDraft(null);
    drawingRef.current = false;
    overlayDrawingRef.current = false;
  }, [activePageId, canWrite]);

  useEffect(() => {
    return () => {
      if (laserFadeTimerRef.current) window.clearTimeout(laserFadeTimerRef.current);
      if (document.fullscreenElement) {
        void document.exitFullscreen?.().catch(() => undefined);
      }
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

  const commitQuickText = () => {
    if (!canWrite || readOnly) return;
    const clean = quickTextDraft.trim().slice(0, MAX_BOARD_TEXT_LENGTH);
    if (!clean) return;
    const isRtlText = /[\u0600-\u06FF]/.test(clean);
    const effectiveWidth = Math.max(3, Math.min(9, width));
    const pt = getNextTextInsertPoint(strokes, effectiveWidth, isRtlText);
    onCommitStroke({
      id: `st_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
      authorUid,
      authorName,
      tool: 'text',
      color,
      width: effectiveWidth,
      points: [pt.x, pt.y],
      text: clean,
      pageId: activePage?.id || activePageId,
      createdAtMs: Date.now(),
    });
    setQuickTextDraft('');
    setTool('text');
  };

  const handlePointerDown = () => {
    if (readOnly || !canWrite) return;
    const pt = getVirtualPoint();
    if (!pt) return;

    if (overlayActive) {
      if (!overlayVisible) setOverlayVisible(true);
      overlayDrawingRef.current = true;
      if (overlayTool === 'marker') {
        overlayDraftRef.current = [pt.x, pt.y];
        setOverlayDraftPoints([pt.x, pt.y]);
      } else {
        overlayDraftRef.current = [pt.x, pt.y, pt.x, pt.y];
        setOverlayDraftPoints([pt.x, pt.y, pt.x, pt.y]);
      }
      return;
    }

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

    if (overlayActive) {
      if (!overlayDrawingRef.current) return;
      if (overlayTool === 'marker') {
        if (overlayDraftRef.current.length >= MAX_STROKE_POINTS) return;
        const lastX = overlayDraftRef.current[overlayDraftRef.current.length - 2];
        const lastY = overlayDraftRef.current[overlayDraftRef.current.length - 1];
        if (Math.hypot(pt.x - lastX, pt.y - lastY) < 2) return;
        overlayDraftRef.current.push(pt.x, pt.y);
        setOverlayDraftPoints([...overlayDraftRef.current]);
      } else {
        const next = [overlayDraftRef.current[0], overlayDraftRef.current[1], pt.x, pt.y];
        overlayDraftRef.current = next;
        setOverlayDraftPoints(next);
      }
      return;
    }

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
    if (overlayDrawingRef.current) {
      overlayDrawingRef.current = false;
      const pts = overlayDraftRef.current;
      overlayDraftRef.current = [];
      setOverlayDraftPoints(null);
      if (!isValidOverlayAnnotation(overlayTool, pts)) return;
      const pageKey = activePage?.id || activePageId;
      const finalPts =
        overlayTool === 'marker'
          ? pts.length === 2
            ? [pts[0], pts[1], pts[0] + 0.5, pts[1] + 0.5]
            : pts
          : pts.slice(0, 4);
      const nextItem: OverlayAnnotation = {
        id: `ov_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
        pageId: pageKey,
        tool: overlayTool,
        color: overlayColor,
        width: overlayTool === 'marker' ? Math.max(14, width * 4) : 4,
        points: finalPts,
        createdAtMs: Date.now(),
      };
      setOverlayItems((prev) => {
        const samePage = prev.filter((item) => item.pageId === pageKey);
        const others = prev.filter((item) => item.pageId !== pageKey);
        const capped = [...samePage, nextItem].slice(-MAX_OVERLAY_ITEMS_PER_SLIDE);
        return [...others, ...capped];
      });
      return;
    }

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
          languageHint: 'AUTO',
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
      playBoardConvertChime();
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
      playBoardSlideChime();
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
      playBoardSlideChime();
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

  const visibleRemoteLasers = useMemo(
    () => remoteLasers.filter((l) => l.pageId === (activePage?.id || activePageId)),
    [remoteLasers, activePage?.id, activePageId],
  );

  const pageIdKey = activePage?.id || activePageId;
  const pageOverlayItems = useMemo(
    () => filterOverlayByPage(overlayItems, pageIdKey),
    [overlayItems, pageIdKey],
  );
  const overlayDraftItem = useMemo<OverlayAnnotation | null>(() => {
    if (!overlayDraftPoints || overlayDraftPoints.length < 2) return null;
    return {
      id: 'ov_draft',
      pageId: pageIdKey,
      tool: overlayTool,
      color: overlayColor,
      width: overlayTool === 'marker' ? Math.max(14, width * 4) : 4,
      points: overlayDraftPoints,
      createdAtMs: 0,
    };
  }, [overlayDraftPoints, pageIdKey, overlayTool, overlayColor, width]);

  const handleUndoOverlay = () => {
    setOverlayItems((prev) => {
      for (let i = prev.length - 1; i >= 0; i--) {
        if (prev[i].pageId === pageIdKey) {
          return [...prev.slice(0, i), ...prev.slice(i + 1)];
        }
      }
      return prev;
    });
  };

  const handleClearOverlay = () => {
    setOverlayItems((prev) => prev.filter((item) => item.pageId !== pageIdKey));
    onNotify?.(isArabic ? 'تم مسح طبقة الإبراز.' : 'Highlight overlay cleared.', 'info');
  };

  const handlePinOverlayToBoard = () => {
    let pinned = 0;
    const remaining: OverlayAnnotation[] = [];
    for (const item of overlayItems) {
      if (item.pageId !== pageIdKey) {
        remaining.push(item);
        continue;
      }
      const stroke = overlayToBoardStroke(item, authorUid, authorName);
      if (stroke) {
        onCommitStroke(stroke);
        pinned += 1;
      } else {
        remaining.push(item);
      }
    }
    if (pinned > 0) {
      setOverlayItems(remaining);
      onNotify?.(
        isArabic
          ? `تم تثبيت ${pinned} علامة إبراز على السبورة!`
          : `Pinned ${pinned} highlight(s) to the shared board!`,
        'badge',
      );
    }
  };

  const boardCursor =
    canWrite && !readOnly
      ? overlayActive
        ? 'crosshair'
        : tool === 'text'
        ? 'text'
        : tool === 'laser'
        ? 'none'
        : 'crosshair'
      : 'default';

  const showTypingBar = !readOnly && canWrite && !overlayActive && (tool === 'text' || isFullscreen);

  const boardContent = (
    <div
      ref={shellRef}
      className={`stack-xs wb-stage-shell ${isFullscreen ? 'wb-fullscreen-shell' : ''}`}
      dir={isArabic ? 'rtl' : 'ltr'}
      data-testid={isFullscreen ? 'tutor-whiteboard-fullscreen' : undefined}
      style={
        isFullscreen
          ? {
              position: 'fixed',
              inset: 0,
              zIndex: 1150,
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
        <WhiteboardToolbar
          tool={tool}
          color={color}
          width={width}
          canWrite={canWrite}
          canClear={canClear}
          canUndo={canUndo}
          canRedo={canRedo}
          isArabic={isArabic}
          isFullscreen={isFullscreen}
          recognizing={recognizing}
          hasHandwriting={Boolean(handwritingBounds)}
          studentsCount={fullscreenStudentsCount}
          raisedCount={fullscreenRaisedCount}
          studentsOpen={studentsOpen}
          hasStudentsPopup={Boolean(fullscreenStudentsSlot)}
          overlayActive={overlayActive}
          overlayCount={pageOverlayItems.length}
          onToggleOverlay={() => {
            setOverlayActive((prev) => {
              const next = !prev;
              if (next) setOverlayVisible(true);
              return next;
            });
          }}
          onToggleStudents={() => setStudentsOpen((prev) => !prev)}
          onToolChange={(nextTool) => {
            setOverlayActive(false);
            setTool(nextTool);
          }}
          onColorChange={setColor}
          onWidthChange={setWidth}
          onConvertHandwriting={() => void handleConvertHandwriting()}
          onUndo={() => {
            playBoardUndoChime();
            onUndo();
          }}
          onRedo={() => {
            playBoardUndoChime();
            onRedo();
          }}
          onDownloadPng={handleDownloadPng}
          onClear={() => {
            playBoardClearChime();
            onClear();
          }}
          onToggleFullscreen={toggleFullscreen}
        />
      ) : null}

      {!readOnly && canWrite && overlayActive ? (
        <WhiteboardOverlayBar
          overlayTool={overlayTool}
          overlayColor={overlayColor}
          overlayVisible={overlayVisible}
          overlayCount={pageOverlayItems.length}
          hasPinnable={overlayHasPinnableItems(pageOverlayItems)}
          isArabic={isArabic}
          onToolChange={(nextTool) => {
            setOverlayTool(nextTool);
            setOverlayVisible(true);
          }}
          onColorChange={setOverlayColor}
          onToggleVisible={() => setOverlayVisible((v) => !v)}
          onUndo={handleUndoOverlay}
          onPinToBoard={handlePinOverlayToBoard}
          onClear={handleClearOverlay}
          onClose={() => setOverlayActive(false)}
        />
      ) : null}

      {showTypingBar ? (
        <WhiteboardTypingBar
          draft={quickTextDraft}
          width={width}
          color={color}
          isArabic={isArabic}
          onDraftChange={setQuickTextDraft}
          onWidthChange={setWidth}
          onPlaceText={commitQuickText}
          onActivateTextTool={() => setTool('text')}
        />
      ) : null}

      {!readOnly && pages && pages.length > 0 && onSelectPage ? (
        <WhiteboardSlideBar
          pages={pages}
          activePage={activePage}
          activePageIndex={activePageIndex}
          canManageSlides={canManageSlides}
          hasSlideBackground={hasSlideBackground}
          isArabic={isArabic}
          fileInputRef={fileInputRef}
          onSelectPage={(pageId) => {
            playBoardSlideChime();
            onSelectPage(pageId);
          }}
          onAddPage={
            onAddPage
              ? () => {
                  playBoardSlideChime();
                  onAddPage();
                }
              : undefined
          }
          onDeletePage={onDeletePage}
          onUpdatePageBackground={onUpdatePageBackground}
          onClearPageBackground={onClearPageBackground}
          onOpenLessonCardPicker={onOpenLessonCardPicker}
          onImageFileChange={(e) => void handleImageFileChange(e)}
        />
      ) : null}

      {recognizedDraft ? (
        <WhiteboardRecognitionBar
          draft={recognizedDraft}
          isArabic={isArabic}
          onChange={(text) => setRecognizedDraft({ ...recognizedDraft, text })}
          onApply={applyRecognizedText}
          onCancel={() => setRecognizedDraft(null)}
        />
      ) : null}

      <div
        ref={wrapRef}
        data-testid="tutor-whiteboard-surface"
        style={
          isFullscreen
            ? {
                position: 'relative',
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
                cursor: boardCursor,
                lineHeight: 0,
              }
        }
      >
        <div
          key={activePage?.id || activePageId}
          className="wb-slide-frame"
          style={{
            position: 'relative',
            width: size.width,
            height: size.height,
            backgroundColor: '#FFFFFF',
            borderRadius: isFullscreen ? 12 : undefined,
            border: isFullscreen ? '1px solid var(--outline)' : undefined,
            overflow: 'hidden',
            touchAction: canWrite && !readOnly && activeLayer === 'CANVAS' ? 'none' : 'auto',
            cursor: activeLayer === 'CANVAS' ? boardCursor : 'default',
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
            <WhiteboardBackgroundLayer
              bgImageEl={bgImageEl}
              activeImageRect={activeImageRect}
              activePage={activePage}
            />
            <Layer>
              {strokes.map((s) => renderStrokeShape(s))}
              {draftPreviewStroke ? renderStrokeShape(draftPreviewStroke, 'draft_') : null}
            </Layer>
            <WhiteboardOverlayLayer
              items={pageOverlayItems}
              draftItem={overlayDraftItem}
              visible={overlayVisible}
            />
            <WhiteboardLaserLayer
              localLaser={localLaser}
              visibleRemoteLasers={visibleRemoteLasers}
            />
          </Stage>

          {textDraft ? (
            <div
              className="wb-text-draft-pop"
              style={{
                position: 'absolute',
                left: Math.max(6, Math.min(size.width - 216, textDraft.x * scaleX)),
                top: Math.max(6, Math.min(size.height - 48, textDraft.y * scaleY)),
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
                  width: isFullscreen ? 210 : 165,
                  border: 'none',
                  outline: 'none',
                  background: 'transparent',
                  color: 'var(--ink)',
                  fontSize: Math.max(13, Math.min(20, Math.round(getTextSizeFontPx(width) * 0.5))),
                  fontWeight: 600,
                  padding: '2px 6px',
                }}
              />
              <button
                type="button"
                className="btn-icon wb-toolbar-btn"
                style={{ width: 28, height: 28, minHeight: 28, background: 'var(--primary)', color: '#fff' }}
                aria-label={copy.save}
                onClick={commitTextDraft}
              >
                <Check size={13} />
              </button>
              <button
                type="button"
                className="btn-icon wb-toolbar-btn"
                style={{ width: 28, height: 28, minHeight: 28 }}
                aria-label={copy.cancel}
                onClick={() => setTextDraft(null)}
              >
                <X size={13} />
              </button>
            </div>
          ) : null}
        </div>

        {studentNotesSlot && activeLayer === 'NOTES' ? (
          <div
            className="wb-notes-layer"
            data-testid="wb-student-notes-layer"
            role="region"
            aria-label={isArabic ? 'ملاحظات الطلاب' : 'Student Notes'}
          >
            {studentNotesSlot}
          </div>
        ) : null}

        {studentNotesSlot ? (
          <div
            className="wb-floating-layer-toggle"
            role="tablist"
            aria-label={isArabic ? 'التبديل بين السبورة والملاحظات' : 'Switch whiteboard layer'}
            data-testid="wb-floating-layer-toggle"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeLayer === 'CANVAS'}
              data-testid="wb-layer-canvas-btn"
              className={`wb-floating-layer-btn ${activeLayer === 'CANVAS' ? 'is-active' : ''}`}
              onClick={() => setActiveLayer('CANVAS')}
            >
              <PenTool size={14} aria-hidden="true" />
              <span>{isArabic ? 'السبورة' : 'Canvas'}</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeLayer === 'NOTES'}
              data-testid="wb-layer-notes-btn"
              className={`wb-floating-layer-btn ${activeLayer === 'NOTES' ? 'is-active' : ''}`}
              onClick={() => setActiveLayer('NOTES')}
            >
              <NotebookPen size={14} aria-hidden="true" />
              <span>{isArabic ? 'ملاحظات الطلاب' : 'Notes'}</span>
            </button>
          </div>
        ) : null}

        {isFullscreen && studentsOpen && fullscreenStudentsSlot ? (
          <div
            className="wb-students-popover card stack-xs"
            data-testid="wb-fullscreen-students-popup"
            role="dialog"
            aria-label={isArabic ? 'الطلاب وطلبات المايك' : 'Students & Mic Approval'}
          >
            <div className="row-between" style={{ gap: 8, paddingBottom: 4, borderBottom: '1px solid var(--outline-soft)' }}>
              <strong className="small">
                {isArabic ? 'الطلاب والموافقة على المايك' : 'Students & Mic Approval'}
                {fullscreenRaisedCount > 0 ? ` · ✋ ${fullscreenRaisedCount}` : ''}
              </strong>
              <button
                type="button"
                className="btn-icon wb-toolbar-btn"
                style={{ width: 28, height: 28, minHeight: 28 }}
                aria-label={isArabic ? 'إغلاق' : 'Close'}
                onClick={() => setStudentsOpen(false)}
              >
                <X size={14} />
              </button>
            </div>
            {fullscreenStudentsSlot}
          </div>
        ) : null}
      </div>
    </div>
  );

  if (isFullscreen) {
    return createPortal(boardContent, document.body);
  }
  return boardContent;
};
