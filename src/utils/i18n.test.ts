import test from 'node:test';
import assert from 'node:assert/strict';
import {
  UI_LANGUAGE_STORAGE_KEY,
  bi,
  getActivityLabel,
  getCefrLabel,
  getDailyQuestLocalized,
  getDifficultyCopy,
  getLocalizedBadges,
  getNextUiLanguage,
  getPhaseLabel,
  getPlayerRankTitle,
  getRouteTitle,
  getVocabDomainLabel,
  normalizeStoredUiLanguage,
  resolveInitialUiLanguage,
} from './i18n';
import { DifficultyLevel } from '../types';
import { applyUiLanguageToDocument, uiLanguageManager } from '../hooks/useUiLanguage';
import {
  SPEAKING_COMPETITION_CHALLENGES,
  analyzeLiveVoicePronunciation,
  buildSpeakingMilestoneSummary,
  getSpeakingCategoryLabel,
} from './speakingCompetition';

function createMemoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem(key: string) {
      return map.has(key) ? map.get(key)! : null;
    },
    setItem(key: string, value: string) {
      map.set(key, String(value));
    },
    removeItem(key: string) {
      map.delete(key);
    },
    clear() {
      map.clear();
    },
  };
}

test('normalizeStoredUiLanguage and resolveInitialUiLanguage handle query, stored, and fallback cleanly', () => {
  assert.equal(normalizeStoredUiLanguage('ar'), 'ar');
  assert.equal(normalizeStoredUiLanguage('ar-SY'), 'ar');
  assert.equal(normalizeStoredUiLanguage('en'), 'en');
  assert.equal(normalizeStoredUiLanguage('fr'), null);

  assert.equal(resolveInitialUiLanguage('?lang=ar', 'en'), 'ar');
  assert.equal(resolveInitialUiLanguage('?lang=en', 'ar'), 'en');
  assert.equal(resolveInitialUiLanguage('', 'ar'), 'ar');
  assert.equal(resolveInitialUiLanguage('', null), 'en');
  assert.equal(getNextUiLanguage('en'), 'ar');
  assert.equal(getNextUiLanguage('ar'), 'en');
});

test('bi and Syrian Arabic localization helpers return authentic Syrian dialect labels', () => {
  assert.equal(bi('en', 'Start', 'بلّش'), 'Start');
  assert.equal(bi('ar', 'Start', 'بلّش'), 'بلّش');

  assert.equal(getRouteTitle('home', 'ar'), 'استوديو LingoClub للّعب والحكي');
  assert.equal(getRouteTitle('speaking', 'ar'), 'ساحة تحدّي الحكي');
  assert.equal(getCefrLabel('B1', 'ar'), 'B1 · متوسّط');
  assert.equal(getActivityLabel('QUIZ', 'ar'), 'تحدّي الأسئلة');
  assert.equal(getVocabDomainLabel('EVERYDAY', 'ar'), 'اليومي والبيت');
  assert.equal(getDifficultyCopy(DifficultyLevel.MEDIUM, 'ar').label, 'وسط');
  assert.equal(getPlayerRankTitle(1, 'Rookie Explorer', 'ar'), 'مستكشف جديد');
  assert.equal(getPhaseLabel('PLAYING', 'ar'), 'اللعب شغّال');

  const badges = getLocalizedBadges('ar');
  assert.equal(badges.length, 12);
  assert.ok(badges.every((b) => /[\u0600-\u06FF]/.test(b.title)));

  const quest = getDailyQuestLocalized('quest_speaking_turn', 1, 'ar', 'Voice Spotlight', 'desc');
  assert.equal(quest.title, 'نجم المايك');
});

test('uiLanguageManager persists preference and updates document dir & lang attributes', () => {
  const prevWindow = (globalThis as { window?: unknown }).window;
  const prevDocument = (globalThis as { document?: unknown }).document;
  const storage = createMemoryStorage();
  const attrs = new Map<string, string>();
  const classes = new Set<string>();
  const bodyAttrs = new Map<string, string>();

  const mockWindow = {
    localStorage: storage,
    location: { search: '' },
    addEventListener: () => {},
  };
  const mockDocument = {
    documentElement: {
      setAttribute: (k: string, v: string) => attrs.set(k, v),
      getAttribute: (k: string) => attrs.get(k) ?? null,
      classList: {
        toggle: (name: string, force?: boolean) => {
          if (force) classes.add(name);
          else classes.delete(name);
        },
        contains: (name: string) => classes.has(name),
      },
    },
    body: {
      setAttribute: (k: string, v: string) => bodyAttrs.set(k, v),
      getAttribute: (k: string) => bodyAttrs.get(k) ?? null,
    },
  };

  (globalThis as { window?: unknown }).window = mockWindow;
  (globalThis as { document?: unknown }).document = mockDocument;

  try {
    uiLanguageManager.resetForTesting();
    assert.equal(uiLanguageManager.syncFromEnvironment(), 'en');
    assert.equal(attrs.get('dir'), 'ltr');
    assert.equal(attrs.get('lang'), 'en');

    uiLanguageManager.setLanguage('ar');
    assert.equal(storage.getItem(UI_LANGUAGE_STORAGE_KEY), 'ar');
    assert.equal(attrs.get('dir'), 'rtl');
    assert.equal(attrs.get('lang'), 'ar');
    assert.equal(bodyAttrs.get('dir'), 'rtl');
    assert.ok(classes.has('lang-ar'));

    applyUiLanguageToDocument('en');
    assert.equal(attrs.get('dir'), 'ltr');
    assert.equal(attrs.get('lang'), 'en');
  } finally {
    (globalThis as { window?: unknown }).window = prevWindow;
    (globalThis as { document?: unknown }).document = prevDocument;
    uiLanguageManager.resetForTesting();
  }
});

test('speakingCompetition provides Syrian Arabic coaching, categories, milestones, and unique target words', () => {
  assert.equal(getSpeakingCategoryLabel('ALL', 'ar'), 'كل المواضيع');
  assert.equal(getSpeakingCategoryLabel('DEBATE', 'ar'), 'مناظرة سريعة');
  assert.equal(getSpeakingCategoryLabel('DEBATE', 'en'), 'Debate Duel');

  const busChallenge = SPEAKING_COMPETITION_CHALLENGES.find((c) => c.id === 'spk_a1_bus_stop');
  assert.ok(busChallenge);
  assert.equal(new Set(busChallenge.targetWords).size, busChallenge.targetWords.length);

  const sample = SPEAKING_COMPETITION_CHALLENGES[0];
  const analysis = analyzeLiveVoicePronunciation({
    challenge: sample,
    transcript: 'My friend and I had a delicious order with a big smile and nice taste.',
    durationSec: 25,
    lang: 'ar',
  });
  assert.ok(/[\u0600-\u06FF]/.test(analysis.evaluation.feedbackSummary));
  assert.ok(/[\u0600-\u06FF]/.test(analysis.evaluation.coachTip));
  assert.ok(/[\u0600-\u06FF]/.test(analysis.liveCoachCue));

  const milestone = buildSpeakingMilestoneSummary(analysis, 'ياسمين', 5, 'ar');
  assert.ok(/[\u0600-\u06FF]/.test(milestone.headline));
  assert.ok(milestone.subline.includes('ياسمين'));
});
