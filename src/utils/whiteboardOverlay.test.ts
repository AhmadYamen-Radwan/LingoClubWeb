import assert from 'node:assert/strict';
import test from 'node:test';
import {
  filterOverlayByPage,
  isValidOverlayAnnotation,
  normalizeOverlayEllipse,
  normalizeOverlayRect,
  overlayHasPinnableItems,
  overlayToBoardStroke,
  type OverlayAnnotation,
} from './whiteboardOverlay';

test('normalizeOverlayRect and normalizeOverlayEllipse handle reverse drags cleanly', () => {
  const rect = normalizeOverlayRect([300, 220, 100, 120]);
  assert.deepEqual(rect, { x: 100, y: 120, width: 200, height: 100 });

  const ellipse = normalizeOverlayEllipse([300, 220, 100, 120]);
  assert.deepEqual(ellipse, { cx: 200, cy: 170, rx: 100, ry: 50 });
});

test('isValidOverlayAnnotation rejects tiny accidental drags on shapes and accepts markers', () => {
  assert.equal(isValidOverlayAnnotation('marker', [10, 20]), true);
  assert.equal(isValidOverlayAnnotation('marker', [10]), false);
  assert.equal(isValidOverlayAnnotation('box', [10, 10, 12, 12]), false);
  assert.equal(isValidOverlayAnnotation('box', [10, 10, 80, 50]), true);
  assert.equal(isValidOverlayAnnotation('spotlight', [50, 50, 140, 100]), true);
});

test('filterOverlayByPage scopes annotations and overlayToBoardStroke converts pinnable tools only', () => {
  const items: OverlayAnnotation[] = [
    {
      id: 'ov1',
      pageId: 'page_1',
      tool: 'marker',
      color: '#F59E0B',
      width: 16,
      points: [10, 10, 40, 12, 90, 14],
      createdAtMs: 1,
    },
    {
      id: 'ov2',
      pageId: 'page_1',
      tool: 'spotlight',
      color: '#7C3AED',
      width: 4,
      points: [100, 100, 300, 200],
      createdAtMs: 2,
    },
    {
      id: 'ov3',
      pageId: 'page_2',
      tool: 'box',
      color: '#10B981',
      width: 4,
      points: [20, 30, 120, 90],
      createdAtMs: 3,
    },
  ];

  const p1 = filterOverlayByPage(items, 'page_1');
  assert.equal(p1.length, 2);
  assert.equal(overlayHasPinnableItems(p1), true);
  assert.equal(overlayHasPinnableItems([items[1]]), false);

  const markerStroke = overlayToBoardStroke(items[0], 'u1', 'Tutor');
  assert.equal(markerStroke?.tool, 'highlighter');
  assert.equal(markerStroke?.pageId, 'page_1');

  const boxStroke = overlayToBoardStroke(items[2], 'u1', 'Tutor');
  assert.equal(boxStroke?.tool, 'rect');
  assert.equal(boxStroke?.pageId, 'page_2');

  const spotlightStroke = overlayToBoardStroke(items[1], 'u1', 'Tutor');
  assert.equal(spotlightStroke, null);
});
