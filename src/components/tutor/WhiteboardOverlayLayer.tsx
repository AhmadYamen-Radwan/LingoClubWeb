import React from 'react';
import {
  Ellipse as KonvaEllipse,
  Group as KonvaGroup,
  Layer,
  Line,
  Rect as KonvaRect,
  Shape as KonvaShape,
} from 'react-konva';
import { BOARD_VIRTUAL_HEIGHT, BOARD_VIRTUAL_WIDTH } from '../../utils/tutorChamber';
import {
  OVERLAY_DIM_OPACITY,
  OVERLAY_FILL_OPACITY,
  OVERLAY_MARKER_OPACITY,
  normalizeOverlayEllipse,
  normalizeOverlayRect,
  type OverlayAnnotation,
} from '../../utils/whiteboardOverlay';

function drawRoundedRectPath(
  ctx: { beginPath(): void; moveTo(x: number, y: number): void; quadraticCurveTo(cpx: number, cpy: number, x: number, y: number): void; lineTo(x: number, y: number): void; closePath(): void },
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number,
) {
  const r = Math.max(0, Math.min(radius, w / 2, h / 2));
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function renderOverlayItem(item: OverlayAnnotation, keyPrefix = ''): React.ReactNode {
  const key = `${keyPrefix}${item.id}`;

  if (item.tool === 'marker' && item.points.length >= 2) {
    return (
      <KonvaGroup key={key} listening={false}>
        <Line
          points={item.points}
          stroke={item.color}
          strokeWidth={Math.max(20, item.width * 1.45)}
          opacity={OVERLAY_MARKER_OPACITY * 0.45}
          tension={0.4}
          lineCap="round"
          lineJoin="round"
        />
        <Line
          points={item.points}
          stroke={item.color}
          strokeWidth={Math.max(12, item.width)}
          opacity={OVERLAY_MARKER_OPACITY}
          tension={0.4}
          lineCap="round"
          lineJoin="round"
        />
      </KonvaGroup>
    );
  }

  if (item.tool === 'box' && item.points.length >= 4) {
    const rect = normalizeOverlayRect(item.points);
    if (rect.width < 2 || rect.height < 2) return null;
    return (
      <KonvaRect
        key={key}
        x={rect.x}
        y={rect.y}
        width={rect.width}
        height={rect.height}
        shadowColor={item.color}
        shadowBlur={10}
        shadowOpacity={0.32}
        listening={false}
        sceneFunc={(ctx, shape) => {
          const w = shape.width();
          const h = shape.height();
          ctx.save();
          ctx.beginPath();
          drawRoundedRectPath(ctx, 0, 0, w, h, 12);
          ctx.save();
          ctx.globalAlpha = OVERLAY_FILL_OPACITY;
          ctx.fillStyle = item.color;
          ctx.fill();
          ctx.restore();
          ctx.strokeStyle = item.color;
          ctx.lineWidth = 4;
          ctx.setLineDash([10, 6]);
          ctx.stroke();
          ctx.restore();
        }}
      />
    );
  }

  if (item.tool === 'ring' && item.points.length >= 4) {
    const ell = normalizeOverlayEllipse(item.points);
    if (ell.rx < 2 || ell.ry < 2) return null;
    return (
      <KonvaEllipse
        key={key}
        x={ell.cx}
        y={ell.cy}
        radiusX={ell.rx}
        radiusY={ell.ry}
        shadowColor={item.color}
        shadowBlur={12}
        shadowOpacity={0.3}
        listening={false}
        sceneFunc={(ctx) => {
          ctx.save();
          ctx.beginPath();
          ctx.ellipse(0, 0, ell.rx, ell.ry, 0, 0, Math.PI * 2);
          ctx.save();
          ctx.globalAlpha = OVERLAY_FILL_OPACITY;
          ctx.fillStyle = item.color;
          ctx.fill();
          ctx.restore();
          ctx.strokeStyle = item.color;
          ctx.lineWidth = 4;
          ctx.setLineDash([8, 4]);
          ctx.stroke();
          ctx.restore();
        }}
      />
    );
  }

  return null;
}

export const WhiteboardOverlayLayer: React.FC<{
  items: readonly OverlayAnnotation[];
  draftItem: OverlayAnnotation | null;
  visible: boolean;
}> = ({ items, draftItem, visible }) => {
  if (!visible) return null;

  const allItems = draftItem ? [...items, draftItem] : items;
  if (allItems.length === 0) return null;

  const spotlights = allItems.filter((item) => {
    if (item.tool !== 'spotlight' || item.points.length < 4) return false;
    const r = normalizeOverlayRect(item.points);
    return r.width >= 6 && r.height >= 6;
  });
  const regularItems = allItems.filter((item) => item.tool !== 'spotlight');

  return (
    <Layer listening={false}>
      {spotlights.length > 0 ? (
        <KonvaShape
          listening={false}
          sceneFunc={(ctx) => {
            ctx.save();
            ctx.beginPath();
            ctx.rect(0, 0, BOARD_VIRTUAL_WIDTH, BOARD_VIRTUAL_HEIGHT);
            for (const sp of spotlights) {
              const r = normalizeOverlayRect(sp.points);
              drawRoundedRectPath(ctx, r.x, r.y, r.width, r.height, 16);
            }
            ctx.fillStyle = `rgba(15, 23, 42, ${OVERLAY_DIM_OPACITY})`;
            ctx.fill('evenodd');
            ctx.restore();

            for (const sp of spotlights) {
              const r = normalizeOverlayRect(sp.points);
              ctx.save();
              ctx.beginPath();
              drawRoundedRectPath(ctx, r.x, r.y, r.width, r.height, 16);
              ctx.strokeStyle = sp.color;
              ctx.lineWidth = 4;
              ctx.shadowColor = sp.color;
              ctx.shadowBlur = 16;
              ctx.stroke();
              ctx.restore();
            }
          }}
        />
      ) : null}
      {regularItems.map((item) => renderOverlayItem(item, 'ov_'))}
    </Layer>
  );
};
