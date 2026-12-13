import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyFormatToSelection,
  parseRichText,
  stripRichTextFormatting,
  stripRichTextMarkersRaw,
} from './richText';

test('parseRichText parses bold, italic, underline, strike, highlight, code, colors, blanks, and line breaks', () => {
  const tokens = parseRichText(
    'Complete **the** *phrase*: ==important== __rule__ ~~old~~ `let x` [mint]correct[/mint]\nFill ____ now'
  );
  assert.ok(tokens.some((t) => t.type === 'bold'));
  assert.ok(tokens.some((t) => t.type === 'italic'));
  assert.ok(tokens.some((t) => t.type === 'highlight'));
  assert.ok(tokens.some((t) => t.type === 'underline'));
  assert.ok(tokens.some((t) => t.type === 'strike'));
  assert.ok(tokens.some((t) => t.type === 'code' && t.value === 'let x'));
  assert.ok(tokens.some((t) => t.type === 'color' && t.color === 'mint'));
  assert.ok(tokens.some((t) => t.type === 'linebreak'));
  assert.ok(tokens.some((t) => t.type === 'blank' && t.value === '____'));
});

test('parseRichText supports nested formatting and Arabic RTL formatted phrases cleanly', () => {
  const tokens = parseRichText('**==كلمة مهمة==** في الجملة');
  assert.equal(tokens[0]?.type, 'bold');
  if (tokens[0]?.type === 'bold') {
    assert.equal(tokens[0].children[0]?.type, 'highlight');
  }
  assert.equal(stripRichTextFormatting('**==كلمة مهمة==** في الجملة'), 'كلمة مهمة في الجملة');
});

test('stripRichTextFormatting converts blanks and linebreaks cleanly for TTS speech', () => {
  const plain = stripRichTextFormatting('**Scene 1**: Look at [amber]the clue[/amber]\nFill ____ today.');
  assert.equal(plain, 'Scene 1: Look at the clue Fill blank today.');
});

test('applyFormatToSelection wraps selected words, toggles off wrapped words, and inserts blanks or clears markers', () => {
  const wrapped = applyFormatToSelection('Hello world', 6, 11, 'bold');
  assert.equal(wrapped.nextValue, 'Hello **world**');
  assert.equal(wrapped.selectionStart, 8);
  assert.equal(wrapped.selectionEnd, 13);

  // Toggling again when inner text is selected unwraps cleanly
  const unwrapped = applyFormatToSelection(wrapped.nextValue, wrapped.selectionStart, wrapped.selectionEnd, 'bold');
  assert.equal(unwrapped.nextValue, 'Hello world');
  assert.equal(unwrapped.selectionStart, 6);
  assert.equal(unwrapped.selectionEnd, 11);

  const blanked = applyFormatToSelection('Fill  here', 5, 5, 'blank');
  assert.equal(blanked.nextValue, 'Fill ____ here');

  const colored = applyFormatToSelection('Key clue', 0, 3, 'coral');
  assert.equal(colored.nextValue, '[coral]Key[/coral] clue');

  const sampleRich = '[coral]Key[/coral] **clue**';
  const cleared = applyFormatToSelection(sampleRich, 0, sampleRich.length, 'clear');
  assert.equal(cleared.nextValue, 'Key clue');
  assert.equal(stripRichTextMarkersRaw('==focus== __now__'), 'focus now');
});
