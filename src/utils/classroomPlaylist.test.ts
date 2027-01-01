import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  createEmptySlide,
  formatSlideBulletsText,
  moveItemInArray,
  parseSlideBulletsText,
  sanitizePlaylistPresetItems,
} from './classroomPlaylist';

describe('classroomPlaylist builder & preset helpers', () => {
  it('parseSlideBulletsText trims, drops blank lines, caps count at 10 and length at 220', () => {
    const raw = [
      '  First bullet  ',
      '',
      '   ',
      'Second bullet',
      'x'.repeat(260),
      'b4',
      'b5',
      'b6',
      'b7',
      'b8',
      'b9',
      'b10',
      'b11-should-be-dropped',
    ].join('\n');

    const result = parseSlideBulletsText(raw);
    assert.equal(result.length, 10);
    assert.equal(result[0], 'First bullet');
    assert.equal(result[1], 'Second bullet');
    assert.equal(result[2].length, 220);
    assert.equal(result[9], 'b10');
  });

  it('formatSlideBulletsText joins bullets with newlines and handles empty/undefined', () => {
    assert.equal(formatSlideBulletsText(undefined), '');
    assert.equal(formatSlideBulletsText([]), '');
    assert.equal(formatSlideBulletsText(['Alpha', 'Beta']), 'Alpha\nBeta');
  });

  it('createEmptySlide returns expected default structure with chosen accent', () => {
    const def = createEmptySlide();
    assert.equal(def.accent, 'INDIGO');
    assert.equal(def.layout, 'SPOTLIGHT');
    assert.deepEqual(def.bullets, []);
    assert.equal(def.title, '');

    const custom = createEmptySlide('MINT');
    assert.equal(custom.accent, 'MINT');
  });

  it('moveItemInArray swaps immutably and ignores out-of-bounds moves', () => {
    const orig = ['a', 'b', 'c'];

    const up = moveItemInArray(orig, 1, 'UP');
    assert.deepEqual(up, ['b', 'a', 'c']);
    assert.deepEqual(orig, ['a', 'b', 'c']);

    const down = moveItemInArray(orig, 1, 'DOWN');
    assert.deepEqual(down, ['a', 'c', 'b']);

    assert.equal(moveItemInArray(orig, 0, 'UP'), orig);
    assert.equal(moveItemInArray(orig, 2, 'DOWN'), orig);
    assert.equal(moveItemInArray(orig, -1, 'DOWN'), orig);
    assert.equal(moveItemInArray(orig, 5, 'UP'), orig);
  });

  it('sanitizePlaylistPresetItems assigns unique IDs, sequential order, authorUid, and strips unsafe URLs', () => {
    const raw = [
      {
        id: 'old_1',
        kind: 'SLIDES',
        title: 'Warmup Deck',
        imageUrl: 'javascript:alert(1)',
        slides: [
          {
            title: 'Slide 1',
            imageUrl: 'https://example.com/ok.png',
            bullets: ['One', 'Two'],
          },
          {
            title: 'Slide 2',
            imageUrl: 'data:text/html,<script>alert(1)</script>',
          },
        ],
        attachments: [
          { label: 'Worksheet', url: 'https://example.com/sheet.pdf', type: 'PDF' },
          { label: 'Bad link', url: 'javascript:void(0)', type: 'LINK' },
        ],
        order: 99,
      },
      {
        id: 'old_2',
        kind: 'SPEAKING',
        title: 'Discussion Question',
        body: 'What would you order?',
        order: 42,
      },
    ];

    const sanitized = sanitizePlaylistPresetItems(raw, 'tutor_uid_123');
    assert.equal(sanitized.length, 2);
    // Sorted by original order (42 before 99) and re-indexed to 0..1
    assert.equal(sanitized[0].title, 'Discussion Question');
    assert.equal(sanitized[1].title, 'Warmup Deck');
    assert.notEqual(sanitized[0].id, 'old_2');
    assert.notEqual(sanitized[1].id, 'old_1');
    assert.notEqual(sanitized[0].id, sanitized[1].id);
    assert.equal(sanitized[0].order, 0);
    assert.equal(sanitized[1].order, 1);
    assert.equal(sanitized[0].createdByUid, 'tutor_uid_123');
    assert.equal(sanitized[1].createdByUid, 'tutor_uid_123');
    assert.equal(sanitized[1].imageUrl, undefined);
    assert.equal(sanitized[1].slides?.[0].imageUrl, 'https://example.com/ok.png');
    assert.equal(sanitized[1].slides?.[1].imageUrl, undefined);
    assert.equal(sanitized[1].attachments?.length, 1);
    assert.equal(sanitized[1].attachments?.[0].url, 'https://example.com/sheet.pdf');
    assert.equal(sanitized[1].attachments?.[0].type, 'PDF');
  });
});
