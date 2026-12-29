import assert from 'node:assert/strict';
import test from 'node:test';
import {
  WHITEBOARD_TEXT_SIZES,
  getNextTextInsertPoint,
  getTextSizeFontPx,
} from '../components/tutor/whiteboardUtils';
import type { BoardStroke } from '../types/tutor';

test('WHITEBOARD_TEXT_SIZES exposes S, M, L, XL ascending widths and font sizes', () => {
  assert.deepEqual(
    WHITEBOARD_TEXT_SIZES.map((s) => s.id),
    ['S', 'M', 'L', 'XL'],
  );
  for (let i = 1; i < WHITEBOARD_TEXT_SIZES.length; i++) {
    assert.ok(WHITEBOARD_TEXT_SIZES[i].width > WHITEBOARD_TEXT_SIZES[i - 1].width);
    assert.ok(
      getTextSizeFontPx(WHITEBOARD_TEXT_SIZES[i].width) >
        getTextSizeFontPx(WHITEBOARD_TEXT_SIZES[i - 1].width),
    );
  }
});

test('getNextTextInsertPoint stacks text neatly and wraps when near bottom', () => {
  const first = getNextTextInsertPoint([], 5, false);
  assert.equal(first.x, 64);
  assert.equal(first.y, 68);

  const rtlFirst = getNextTextInsertPoint([], 5, true);
  assert.equal(rtlFirst.x, 80);

  const existing: BoardStroke[] = [
    {
      id: 't1',
      authorUid: 'u1',
      authorName: 'Tutor',
      tool: 'text',
      color: '#1E293B',
      width: 5,
      points: [64, 68],
      text: 'Line 1',
      createdAtMs: 1,
    },
  ];
  const second = getNextTextInsertPoint(existing, 5, false);
  assert.ok(second.y > 68, 'second line should be stacked below first line');

  const bottomed: BoardStroke[] = [
    {
      id: 't2',
      authorUid: 'u1',
      authorName: 'Tutor',
      tool: 'text',
      color: '#1E293B',
      width: 5,
      points: [64, 670],
      text: 'Bottom line',
      createdAtMs: 2,
    },
  ];
  const wrapped = getNextTextInsertPoint(bottomed, 5, false);
  assert.equal(wrapped.y, 76);
  assert.ok(wrapped.x > 64, 'wrapped column should shift slightly right');
});
