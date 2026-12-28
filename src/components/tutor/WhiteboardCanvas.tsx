import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Layer, Line, Stage } from 'react-konva';
import type Konva from 'konva';
import { Eraser, Highlighter, Pen, Redo2, Trash2, Undo2, Lock } from 'lucide-react';
import type { BoardStroke, BoardTool } from '../../types/tutor';
import {
  BOARD_VIRTUAL_HEIGHT,
  BOARD_VIRTUAL_WIDTH,
  MAX_STROKE_POINTS,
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
}) => {
  const copy = getTutorCopy(isArabic);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<Konva.Stage | null>(null);
  const [size, setSize] = useState({ width: 640, height: 373 });
  const [tool, setTool] = useState<BoardTool>('pen');
  const [color, setColor] = useState('#563AE4');
  const [width, setWidth] = useState(4);
  const [draftPoints, setDraftPoints] = useState<number[] | null>(null);
  const drawingRef = useRef(false);
  const draftRef = useRef<number[]>([]);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      const w = Math.max(240, Math.floor(rect.width));
      const h = Math.max(180, Math.floor(w * (BOARD_VIRTUAL_HEIGHT / BOARD_VIRTUAL_WIDTH)));
      setSize({ width: w, height: compact ? Math.min(h, 260) : h });
    };
    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, [compact]);

  const scaleX = size.width / BOARD_VIRTUAL_WIDTH;
  const scaleY = size.height / BOARD_VIRTUAL_HEIGHT;

  const getVirtualPoint = (): { x: number; y: number } | null => {
    const stage = stageRef.current;
    if (!stage) return null;
    const pos = stage.getPointerPosition();
    if (!pos) return null;
    return {
      x: Math.round((pos.x / scaleX) * 10) / 10,
      y: Math.round((pos.y / scaleY) * 10) / 10,
    };
  };

  const handlePointerDown = () => {
    if (readOnly || !canWrite) return;
    const pt = getVirtualPoint();
    if (!pt) return;
    drawingRef.current = true;
    draftRef.current = [pt.x, pt.y];
    setDraftPoints([pt.x, pt.y]);
  };

  const handlePointerMove = () => {
    if (!drawingRef.current || readOnly || !canWrite) return;
    if (draftRef.current.length >= MAX_STROKE_POINTS) return;
    const pt = getVirtualPoint();
    if (!pt) return;
    const lastX = draftRef.current[draftRef.current.length - 2];
    const lastY = draftRef.current[draftRef.current.length - 1];
    if (Math.hypot(pt.x - lastX, pt.y - lastY) < 2) return;
    draftRef.current.push(pt.x, pt.y);
    setDraftPoints([...draftRef.current]);
  };

  const finishStroke = () => {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    const pts = draftRef.current;
    draftRef.current = [];
    setDraftPoints(null);
    if (pts.length < 2) return;
    const stroke: BoardStroke = {
      id: `st_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
      authorUid,
      authorName,
      tool,
      color: tool === 'eraser' ? '#FFFFFF' : color,
      width: tool === 'highlighter' ? width * 3.5 : tool === 'eraser' ? width * 4 : width,
      points: pts.length === 2 ? [pts[0], pts[1], pts[0] + 0.5, pts[1] + 0.5] : pts,
      createdAtMs: Date.now(),
    };
    onCommitStroke(stroke);
  };

  const effectiveDraftWidth = useMemo(() => {
    if (tool === 'highlighter') return width * 3.5;
    if (tool === 'eraser') return width * 4;
    return width;
  }, [tool, width]);

  return (
    <div className="stack-xs" style={{ width: '100%' }}>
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
          }}
        >
          {canWrite ? (
            <>
              <div className="row" style={{ gap: 4, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className={`btn-icon ${tool === 'pen' ? 'active' : ''}`}
                  aria-label={isArabic ? 'قلم' : 'Pen'}
                  aria-pressed={tool === 'pen'}
                  style={tool === 'pen' ? { background: 'var(--primary-soft)', color: 'var(--primary)' } : undefined}
                  onClick={() => setTool('pen')}
                >
                  <Pen size={16} />
                </button>
                <button
                  type="button"
                  className={`btn-icon ${tool === 'highlighter' ? 'active' : ''}`}
                  aria-label={isArabic ? 'قلم تحديد' : 'Highlighter'}
                  aria-pressed={tool === 'highlighter'}
                  style={tool === 'highlighter' ? { background: 'var(--primary-soft)', color: 'var(--primary)' } : undefined}
                  onClick={() => setTool('highlighter')}
                >
                  <Highlighter size={16} />
                </button>
                <button
                  type="button"
                  className={`btn-icon ${tool === 'eraser' ? 'active' : ''}`}
                  aria-label={isArabic ? 'ممحاة' : 'Eraser'}
                  aria-pressed={tool === 'eraser'}
                  style={tool === 'eraser' ? { background: 'var(--primary-soft)', color: 'var(--primary)' } : undefined}
                  onClick={() => setTool('eraser')}
                >
                  <Eraser size={16} />
                </button>

                <span aria-hidden="true" style={{ width: 1, height: 22, background: 'var(--outline)', margin: '0 4px' }} />

                {SWATCHES.map((sw) => (
                  <button
                    key={sw}
                    type="button"
                    aria-label={`${isArabic ? 'لون' : 'Color'} ${sw}`}
                    onClick={() => {
                      setColor(sw);
                      if (tool === 'eraser') setTool('pen');
                    }}
                    style={{
                      width: 24,
                      height: 24,
                      borderRadius: '50%',
                      border: color === sw && tool !== 'eraser' ? '2px solid var(--ink)' : '1px solid var(--outline)',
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
                  style={{ width: 64, accentColor: 'var(--primary)', marginInlineStart: 6 }}
                />
              </div>

              <div className="row" style={{ gap: 4 }}>
                <button type="button" className="btn-icon" aria-label={copy.undo} title={copy.undo} disabled={!canUndo} onClick={onUndo}>
                  <Undo2 size={16} />
                </button>
                <button type="button" className="btn-icon" aria-label={copy.redo} title={copy.redo} disabled={!canRedo} onClick={onRedo}>
                  <Redo2 size={16} />
                </button>
                {canClear ? (
                  <button
                    type="button"
                    className="btn-icon"
                    aria-label={copy.clearBoard}
                    title={copy.clearBoard}
                    style={{ color: 'var(--secondary)' }}
                    onClick={onClear}
                  >
                    <Trash2 size={16} />
                  </button>
                ) : null}
              </div>
            </>
          ) : (
            <div className="row small muted" style={{ gap: 6, minHeight: 36 }}>
              <Lock size={15} />
              <span>{isArabic ? 'وضع القراءة فقط — يمكن للمعلم تفعيل الرسم للطلاب.' : 'View-only board — ask your tutor to enable student drawing.'}</span>
            </div>
          )}
        </div>
      ) : null}

      <div
        ref={wrapRef}
        data-testid="tutor-whiteboard-surface"
        style={{
          width: '100%',
          backgroundColor: '#FFFFFF',
          backgroundImage: 'radial-gradient(rgba(86, 58, 228, 0.12) 1px, transparent 1px)',
          backgroundSize: '20px 20px',
          borderRadius: 14,
          border: '1px solid var(--outline)',
          overflow: 'hidden',
          touchAction: canWrite && !readOnly ? 'none' : 'auto',
          cursor: canWrite && !readOnly ? 'crosshair' : 'default',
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
          <Layer>
            {strokes.map((s) => (
              <Line
                key={s.id}
                points={s.points}
                stroke={s.tool === 'eraser' ? '#FFFFFF' : s.color}
                strokeWidth={s.width}
                opacity={s.tool === 'highlighter' ? 0.34 : 1}
                tension={0.4}
                lineCap="round"
                lineJoin="round"
                globalCompositeOperation={s.tool === 'eraser' ? 'destination-out' : 'source-over'}
                listening={false}
              />
            ))}
            {draftPoints && draftPoints.length >= 2 ? (
              <Line
                points={draftPoints}
                stroke={tool === 'eraser' ? '#FFFFFF' : color}
                strokeWidth={effectiveDraftWidth}
                opacity={tool === 'highlighter' ? 0.34 : 1}
                tension={0.4}
                lineCap="round"
                lineJoin="round"
                globalCompositeOperation={tool === 'eraser' ? 'destination-out' : 'source-over'}
                listening={false}
              />
            ) : null}
          </Layer>
        </Stage>
      </div>
    </div>
  );
};
