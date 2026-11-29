import test from 'node:test';
import assert from 'node:assert/strict';
import {
  WHATSAPP_STICKERS,
  encodeStickerMessage,
  evaluateVaultGuess,
  filterPlayablePool,
  filterStickers,
  isSystemControlMessage,
  parseKahootCsv,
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

test('isSystemControlMessage suppresses [LEAVE|...] and [BUZZ|...] from public chat', () => {
  assert.equal(isSystemControlMessage('[LEAVE|p1|Maya]'), true);
  assert.equal(isSystemControlMessage('[BUZZ|team_falcon|Falcon Squad]'), true);
  assert.equal(isSystemControlMessage('Great answer everyone!'), false);
  assert.equal(isSystemControlMessage(encodeStickerMessage(WHATSAPP_STICKERS[0])), false);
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

test('Kahoot CSV export & parse round-trips all 5 mixed question types', () => {
  const sample = {
    title: 'Mixed Modes Pack',
    topic: 'Mixed',
    cefrLevel: CefrLevel.B1,
    questions: [
      {
        questionType: 'TRUE_FALSE' as const,
        prompt: '"Concise" means brief and clear.',
        options: ['True', 'False'],
        correctIndex: 0,
        timeLimitSec: 15,
      },
      {
        questionType: 'TYPE_ANSWER' as const,
        prompt: 'Type the word for proof at a scene:',
        options: ['evidence', '—'],
        acceptedAnswers: ['evidence', 'proof'],
        correctIndex: 0,
        timeLimitSec: 25,
      },
      {
        questionType: 'CLOZE' as const,
        prompt: 'Fill the sentence gap:',
        beforeBlank: 'We had to',
        afterBlank: 'the picnic until Sunday.',
        options: ['put off', 'put on', 'put up', 'put out'],
        correctIndex: 0,
        timeLimitSec: 20,
      },
      {
        questionType: 'ORDER_WORDS' as const,
        prompt: 'Reorder the phrase:',
        tokens: ['break', 'the', 'ice'],
        options: ['break the ice', 'ice the break'],
        correctIndex: 0,
        timeLimitSec: 25,
      },
    ],
  };

  const csv = quizToKahootCsv(sample);
  const parsed = parseKahootCsv(csv, { title: sample.title, cefrLevel: CefrLevel.B1 });
  assert.equal(parsed.questions.length, 4);
  assert.equal(parsed.questions[0].questionType, 'TRUE_FALSE');
  assert.deepEqual(parsed.questions[0].options, ['True', 'False']);
  assert.equal(parsed.questions[1].questionType, 'TYPE_ANSWER');
  assert.deepEqual(parsed.questions[1].acceptedAnswers, ['evidence', 'proof']);
  assert.equal(parsed.questions[2].questionType, 'CLOZE');
  assert.equal(parsed.questions[2].beforeBlank, 'We had to');
  assert.equal(parsed.questions[2].afterBlank, 'the picnic until Sunday.');
  assert.equal(parsed.questions[3].questionType, 'ORDER_WORDS');
  assert.deepEqual(parsed.questions[3].tokens, ['break', 'the', 'ice']);
});

test('Kahoot CSV export & parse round-trips SLIDE and IMAGE_CHOICE media metadata', () => {
  const sample = {
    title: 'Visual & Slides Pack',
    topic: 'Mixed Media',
    cefrLevel: CefrLevel.B1,
    questions: [
      {
        questionType: 'SLIDE' as const,
        prompt: 'Stage Briefing Slide',
        slideTitle: 'Bilingual Party Rules',
        slideBody: 'Read these 2 tips before the buzzer starts.',
        slideBullets: ['Speak clearly', 'Match the visual clue'],
        imageUrl: '/assets/img_hero_studio.jpg',
        imageCaption: 'Studio Lounge',
        options: ['Continue'],
        correctIndex: 0,
        timeLimitSec: 30,
      },
      {
        questionType: 'IMAGE_CHOICE' as const,
        prompt: 'Identify the stage with live quiz lights:',
        imageUrl: '/assets/img_quiz_arena.jpg',
        imageCaption: 'Main Stage',
        options: ['Quiz Arena Stage', 'Party Cards', 'Roleplay Stage', 'Studio Lounge'],
        optionImages: [
          '/assets/img_quiz_arena.jpg',
          '/assets/img_party_cards.jpg',
          '/assets/img_roleplay_stage.jpg',
          '/assets/img_hero_studio.jpg',
        ],
        correctIndex: 0,
        timeLimitSec: 20,
      },
    ],
  };

  const csv = quizToKahootCsv(sample);
  const parsed = parseKahootCsv(csv, { title: sample.title, cefrLevel: CefrLevel.B1 });
  assert.equal(parsed.questions.length, 2);

  assert.equal(parsed.questions[0].questionType, 'SLIDE');
  assert.equal(parsed.questions[0].slideTitle, 'Bilingual Party Rules');
  assert.equal(parsed.questions[0].slideBody, 'Read these 2 tips before the buzzer starts.');
  assert.deepEqual(parsed.questions[0].slideBullets, ['Speak clearly', 'Match the visual clue']);
  assert.equal(parsed.questions[0].imageUrl, '/assets/img_hero_studio.jpg');
  assert.equal(parsed.questions[0].imageCaption, 'Studio Lounge');

  assert.equal(parsed.questions[1].questionType, 'IMAGE_CHOICE');
  assert.equal(parsed.questions[1].imageUrl, '/assets/img_quiz_arena.jpg');
  assert.equal(parsed.questions[1].imageCaption, 'Main Stage');
  assert.deepEqual(parsed.questions[1].optionImages, [
    '/assets/img_quiz_arena.jpg',
    '/assets/img_party_cards.jpg',
    '/assets/img_roleplay_stage.jpg',
    '/assets/img_hero_studio.jpg',
  ]);
});

