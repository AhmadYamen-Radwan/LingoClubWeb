import test from 'node:test';
import assert from 'node:assert/strict';
import {
  WHATSAPP_STICKERS,
  encodeStickerMessage,
  evaluateVaultGuess,
  filterPlayablePool,
  filterStickers,
  formatQuizKickControlMessage,
  formatQuizLockControlMessage,
  isSystemControlMessage,
  parseKahootCsv,
  parseQuizRoomControlState,
  parseStickerMessage,
  quizToKahootCsv,
} from './gameLogic';
import { CefrLevel } from '../types';

test('evaluateVaultGuess handles duplicate letters accurately in English', () => {
  // Target: ALIBI, Guess: LILAC -> L(present), I(present), L(absent because only 1 L), A(present), C(absent)
  assert.deepEqual(evaluateVaultGuess('ALIBI', 'LILAC', false), [
    'present',
    'present',
    'absent',
    'present',
    'absent',
  ]);
  assert.deepEqual(evaluateVaultGuess('VAULT', 'vault', false), [
    'exact',
    'exact',
    'exact',
    'exact',
    'exact',
  ]);
});

test('evaluateVaultGuess supports Arabic words cleanly', () => {
  assert.deepEqual(evaluateVaultGuess('بصمة', 'بصمة', true), [
    'exact',
    'exact',
    'exact',
    'exact',
  ]);
});

test('filterPlayablePool returns matching CEFR items and falls back cleanly', () => {
  const items = [
    { id: '1', level: 'A1' },
    { id: '2', level: 'B2' },
  ];
  assert.equal(filterPlayablePool(items, 'B2', (x) => x.level).length, 1);
  assert.equal(filterPlayablePool(items, 'ALL', (x) => x.level).length, 2);
  // Falls back to full list if none match
  assert.equal(filterPlayablePool(items, 'A2', (x) => x.level).length, 2);
});

test('isSystemControlMessage suppresses [LEAVE|...], [BUZZ|...], [LOCK|...], and [KICK|...] from public chat', () => {
  assert.equal(isSystemControlMessage('[LEAVE|p1|Maya]'), true);
  assert.equal(isSystemControlMessage('[BUZZ|team_falcon|Falcon Squad]'), true);
  assert.equal(isSystemControlMessage(formatQuizLockControlMessage(true)), true);
  assert.equal(isSystemControlMessage(formatQuizLockControlMessage(false)), true);
  assert.equal(isSystemControlMessage(formatQuizKickControlMessage('player_42')), true);
  assert.equal(isSystemControlMessage('Great answer everyone!'), false);
  assert.equal(isSystemControlMessage(encodeStickerMessage(WHATSAPP_STICKERS[0])), false);
});

test('parseQuizRoomControlState obeys hostSender messages only and applies latest lock state', () => {
  const control = parseQuizRoomControlState([
    { hostSender: true, text: formatQuizLockControlMessage(true), createdAtMs: 10 },
    // Spoofed guest messages MUST be ignored
    { hostSender: false, text: formatQuizLockControlMessage(false), createdAtMs: 20 },
    { hostSender: false, text: formatQuizKickControlMessage('host_uid'), createdAtMs: 25 },
    { hostSender: true, text: formatQuizKickControlMessage('bad_actor_1'), createdAtMs: 30 },
    { hostSender: true, text: 'Regular host message', createdAtMs: 35 },
  ]);
  assert.equal(control.locked, true);
  assert.equal(control.kickedUids.has('bad_actor_1'), true);
  assert.equal(control.kickedUids.has('host_uid'), false);

  const unlocked = parseQuizRoomControlState([
    { hostSender: true, text: formatQuizLockControlMessage(true), createdAtMs: 10 },
    { hostSender: true, text: formatQuizLockControlMessage(false), createdAtMs: 40 },
  ]);
  assert.equal(unlocked.locked, false);
});

test('WhatsApp stickers encode, parse, categorize, and filter correctly', () => {
  const trophy = WHATSAPP_STICKERS.find((s) => s.id === 'victory_trophy');
  assert.ok(trophy);
  const encoded = encodeStickerMessage(trophy);
  const parsed = parseStickerMessage(encoded);
  assert.ok(parsed);
  assert.equal(parsed.id, 'victory_trophy');
  assert.equal(parsed.label, trophy.label);
  assert.equal(parsed.emoji, trophy.emoji);

  assert.equal(parseStickerMessage('Just normal text'), null);

  const arabicStickers = filterStickers('ARABIC', '', []);
  assert.ok(arabicStickers.length >= 4);
  const searched = filterStickers('MASCOT', 'vault', []);
  assert.equal(searched.length, 1);
  assert.equal(searched[0].id, 'arcade_vault');

  const recents = filterStickers('RECENTS', '', ['arcade_buzzer', 'victory_crown']);
  assert.equal(recents[0].id, 'arcade_buzzer');
  assert.equal(recents[1].id, 'victory_crown');
});

test('Kahoot CSV export and parse round-trips English and Arabic quizzes', () => {
  const sample = {
    title: 'Club Trivia',
    topic: 'Mixed',
    cefrLevel: CefrLevel.B1,
    questions: [
      {
        prompt: 'What does "break the ice" mean?',
        options: ['Start a friendly chat', 'Freeze water', 'Leave early', 'Drop ice'],
        correctIndex: 0,
        timeLimitSec: 20,
        tip: 'Friendly opener!',
      },
      {
        prompt: 'ما هو الكوكب الأكبر؟',
        options: ['المشتري', 'المريخ', 'عطارد', 'زحل'],
        correctIndex: 0,
        timeLimitSec: 25,
        tip: 'المشتري عملاق غازي',
      },
    ],
  };

  const csv = quizToKahootCsv(sample);
  const parsed = parseKahootCsv(csv, { title: sample.title, cefrLevel: CefrLevel.B1 });
  assert.equal(parsed.questions.length, 2);
  assert.equal(parsed.questions[0].correctIndex, 0);
  assert.equal(parsed.questions[0].tip, 'Friendly opener!');
  assert.equal(parsed.language, 'AR');
});

test('BiDi helpers detect Arabic, Latin, and mixed string base directions accurately', async () => {
  const { hasArabicChars, hasLatinChars, resolveTextDirection } = await import('./gameLogic');
  assert.equal(hasArabicChars('شجاع / جريء'), true);
  assert.equal(hasLatinChars('شجاع / جريء'), false);
  assert.equal(resolveTextDirection('شجاع / جريء'), 'rtl');

  assert.equal(hasArabicChars('Evidence Room 4'), false);
  assert.equal(hasLatinChars('Evidence Room 4'), true);
  assert.equal(resolveTextDirection('Evidence Room 4'), 'ltr');

  // Mixed English prompt containing Arabic quote starts LTR
  assert.equal(resolveTextDirection('Pick the English word for "مفتاح الغرفة" to unlock Door 12:'), 'ltr');
  // Mixed Arabic prompt containing English term starts RTL
  assert.equal(resolveTextDirection('ما معنى كلمة Evidence في التحقيق؟'), 'rtl');
  // Neutral punctuation/numbers default cleanly to LTR
  assert.equal(resolveTextDirection('12345 — ???'), 'ltr');
});

test('Kahoot CSV export/import preserves 8-col pure MCQ and 16-col mixed Slide/TF/Type/Poll decks', () => {
  const pureMcqCsv = quizToKahootCsv({
    title: 'Pure MCQ',
    questions: [
      {
        prompt: 'Pick one',
        options: ['A', 'B', 'C', 'D'],
        correctIndex: 1,
        timeLimitSec: 20,
        tip: 'Tip A',
      },
    ],
  });
  const pureHeader = pureMcqCsv.split('\n')[0];
  assert.equal(pureHeader.split(',').length, 8);

  const mixedDeck = {
    title: 'Syrian Culture & Idioms',
    topic: 'Mixed Deck',
    cefrLevel: CefrLevel.B2,
    questions: [
      {
        type: 'SLIDE' as const,
        prompt: 'Welcome to Damascus',
        slideSubtitle: 'Historic Pearl of the Levant',
        tip: 'Let us explore key cultural phrases before the quiz begins.',
        bullets: ['Jasmine courtyards', 'Umayyad architecture', 'Traditional hospitality'],
        slideArabicNote: 'أهلاً بكم في دمشق — مدينة الياسمين',
        slideLayout: 'SPOTLIGHT' as const,
        slideAccent: 'MINT' as const,
        slideEmoji: '🌿',
        options: [],
        correctIndex: 0,
        timeLimitSec: 0,
      },
      {
        type: 'TRUE_FALSE' as const,
        prompt: 'Damascus is among the oldest continuously inhabited cities.',
        options: ['True', 'False'],
        correctIndex: 0,
        timeLimitSec: 15,
        tip: 'Thousands of years of history.',
      },
      {
        type: 'TYPE_ANSWER' as const,
        prompt: 'Type the famous flower symbol of Damascus:',
        options: ['Jasmine'],
        acceptedAnswers: ['Jasmine', 'Yasmin'],
        correctIndex: 0,
        timeLimitSec: 25,
      },
      {
        type: 'POLL' as const,
        prompt: 'Which snack sounds best right now?',
        options: ['Pistachio Baklava', 'Fresh Mint Tea', 'Falafel Wrap'],
        correctIndex: 0,
        timeLimitSec: 20,
      },
      {
        type: 'MULTIPLE_CHOICE' as const,
        prompt: 'What does "break the ice" mean?',
        options: ['Melt ice', 'Start a friendly conversation', 'Leave quickly', 'Stay silent'],
        correctIndex: 1,
        timeLimitSec: 20,
      },
    ],
  };

  const extendedCsv = quizToKahootCsv(mixedDeck);
  const extHeader = extendedCsv.split('\n')[0];
  assert.equal(extHeader.split(',').length, 16);

  const parsed = parseKahootCsv(extendedCsv, { title: mixedDeck.title, cefrLevel: CefrLevel.B2 });
  assert.equal(parsed.questions.length, 5);
  assert.equal(parsed.questions[0].type, 'SLIDE');
  assert.equal(parsed.questions[0].prompt, 'Welcome to Damascus');
  assert.equal(parsed.questions[0].slideSubtitle, 'Historic Pearl of the Levant');
  assert.equal(parsed.questions[0].tip, 'Let us explore key cultural phrases before the quiz begins.');
  assert.deepEqual(parsed.questions[0].bullets, ['Jasmine courtyards', 'Umayyad architecture', 'Traditional hospitality']);
  assert.equal(parsed.questions[0].slideArabicNote, 'أهلاً بكم في دمشق — مدينة الياسمين');
  assert.equal(parsed.questions[0].slideLayout, 'SPOTLIGHT');
  assert.equal(parsed.questions[0].slideAccent, 'MINT');
  assert.equal(parsed.questions[0].slideEmoji, '🌿');

  assert.equal(parsed.questions[1].type, 'TRUE_FALSE');
  assert.equal(parsed.questions[1].correctIndex, 0);

  assert.equal(parsed.questions[2].type, 'TYPE_ANSWER');
  assert.deepEqual(parsed.questions[2].acceptedAnswers, ['Jasmine', 'Yasmin']);

  assert.equal(parsed.questions[3].type, 'POLL');
  assert.equal(parsed.questions[3].options.length, 3);

  assert.equal(parsed.questions[4].type, 'MULTIPLE_CHOICE');
  assert.equal(parsed.questions[4].correctIndex, 1);
});
