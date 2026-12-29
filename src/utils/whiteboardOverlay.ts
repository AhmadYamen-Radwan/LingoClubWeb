import type { BoardStroke } from '../types/tutor';

export type OverlayTool = 'marker' | 'box' | 'ring' | 'spotlight';

export interface OverlayAnnotation {
  id: string;
  pageId: string;
  tool: OverlayTool;
  color: string;
  width: number;
  points: number[];
  createdAtMs: number;
}

export const OVERLAY_COLORS = [
  '#F59E0B', // Sunny Amber
  '#10B981', // Electric Mint
  '#FF5A5F', // Hot Coral
  '#7C3AED', // Vivid Violet
  '#0EA5E9', // Sky Blue
] as const;

export const OVERLAY_MARKER_OPACITY = 0.36;
export const OVERLAY_FILL_OPACITY = 0.16;
export const OVERLAY_DIM_OPACITY = 0.44;
export const MAX_OVERLAY_ITEMS_PER_SLIDE = 60;

export function normalizeOverlayRect(points: readonly number[]): {
  x: number;
  y: number;
  width: number;
  height: number;
} {
  if (points.length < 4) {
    return { x: points[0] || 0, y: points[1] || 0, width: 0, height: 0 };
  }
  const [x1, y1, x2, y2] = points;
  return {
    x: Math.min(x1, x2),
    y: Math.min(y1, y2),
    width: Math.abs(x2 - x1),
    height: Math.abs(y2 - y1),
  };
}

export function normalizeOverlayEllipse(points: readonly number[]): {
  cx: number;
  cy: number;
  rx: number;
  ry: number;
} {
  const rect = normalizeOverlayRect(points);
  return {
    cx: rect.x + rect.width / 2,
    cy: rect.y + rect.height / 2,
    rx: rect.width / 2,
    ry: rect.height / 2,
  };
}

export function isValidOverlayAnnotation(tool: OverlayTool, points: readonly number[]): boolean {
  if (tool === 'marker') {
    return points.length >= 2;
  }
  if (points.length < 4) return false;
  const rect = normalizeOverlayRect(points);
  return Math.hypot(rect.width, rect.height) >= 8;
}

export function filterOverlayByPage(
  items: readonly OverlayAnnotation[],
  pageId: string,
): OverlayAnnotation[] {
  return items.filter((item) => item.pageId === pageId);
}

export function overlayHasPinnableItems(items: readonly OverlayAnnotation[]): boolean {
  return items.some((item) => item.tool !== 'spotlight');
}

/**
 * Convert an ephemeral overlay annotation into a permanent shared BoardStroke
 * so tutors can pin key concept highlights to the live classroom board.
 */
export function overlayToBoardStroke(
  item: OverlayAnnotation,
  authorUid: string,
  authorName: string,
): BoardStroke | null {
  if (item.tool === 'spotlight') return null;
  if (!isValidOverlayAnnotation(item.tool, item.points)) return null;

  const tool =
    item.tool === 'marker'
      ? 'highlighter'
      : item.tool === 'box'
      ? 'rect'
      : 'ellipse';

  return {
    id: `st_ov_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
    authorUid,
    authorName,
    tool,
    color: item.color,
    width: item.tool === 'marker' ? Math.max(14, item.width) : Math.max(4, Math.min(8, item.width)),
    points: item.tool === 'marker' ? [...item.points] : item.points.slice(0, 4),
    pageId: item.pageId,
    createdAtMs: Date.now(),
  };
}
