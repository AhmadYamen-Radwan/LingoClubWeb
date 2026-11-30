import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildRewardEvent,
  computeConfettiBurstFrames,
  getRewardPreset,
  normalizeRewardVariant,
  resolveRewardBannerCopy,
  shouldSuppressConfettiMotion,
} from './rewardAnimation';

test('normalizeRewardVariant and getRewardPreset fall back cleanly to lesson', () => {
  assert.equal(normalizeRewardVariant('victory'), 'victory');
  assert.equal(normalizeRewardVariant('badge'), 'badge');
  assert.equal(normalizeRewardVariant('unknown'), 'lesson');
  assert.equal(normalizeRewardVariant(undefined), 'lesson');

  const victoryPreset = getRewardPreset('victory');
  assert.equal(victoryPreset.defaultIcon, '🏆');
  assert.ok(victoryPreset.colors.length >= 3);
});

test('buildRewardEvent clamps duration, sanitizes XP, and resolves bilingual banner copy', () => {
  const evt = buildRewardEvent(
    {
      variant: 'victory',
      title: 'Quiz Champion',
      arTitle: 'بطل المسابقة',
      subtitle: '95% accuracy!',
      arSubtitle: 'دقّة 95%!',
      xp: 85.4,
      durationMs: 99999,
    },
    7
  );

  assert.equal(evt.id, 7);
  assert.equal(evt.variant, 'victory');
  assert.equal(evt.xp, 85);
  assert.equal(evt.durationMs, 8000);
  assert.equal(evt.showBanner, true);

  const enCopy = resolveRewardBannerCopy(evt, 'en');
  assert.equal(enCopy.title, 'Quiz Champion');
  assert.equal(enCopy.subtitle, '95% accuracy!');
  assert.equal(enCopy.xpLabel, '+85 XP');

  const arCopy = resolveRewardBannerCopy(evt, 'ar');
  assert.equal(arCopy.title, 'بطل المسابقة');
  assert.equal(arCopy.subtitle, 'دقّة 95%!');
  assert.equal(arCopy.xpLabel, '+85 XP');

  // Calling buildRewardEvent with undefined keeps quiet confetti-only backward compat
  const bareEvt = buildRewardEvent(undefined, 8);
  assert.equal(bareEvt.variant, 'lesson');
  assert.equal(bareEvt.showBanner, false);
});

test('computeConfettiBurstFrames generates multi-salvo choreography and compact scaling', () => {
  const victoryFrames = computeConfettiBurstFrames('victory');
  assert.equal(victoryFrames.length, 3);
  assert.equal(victoryFrames[0].delayMs, 0);
  assert.ok(victoryFrames.every((f) => f.options.disableForReducedMotion === true));

  const compactVictory = computeConfettiBurstFrames('victory', { compact: true });
  assert.ok((compactVictory[0].options.particleCount || 0) < (victoryFrames[0].options.particleCount || 0));

  const badgeFrames = computeConfettiBurstFrames('badge');
  assert.equal(badgeFrames.length, 2);
  assert.deepEqual(badgeFrames[1].options.shapes, ['star']);
});

test('shouldSuppressConfettiMotion respects reduceEffects and prefersReducedMotion', () => {
  assert.equal(shouldSuppressConfettiMotion({ reduceEffects: false, prefersReducedMotion: false }), false);
  assert.equal(shouldSuppressConfettiMotion({ reduceEffects: true, prefersReducedMotion: false }), true);
  assert.equal(shouldSuppressConfettiMotion({ reduceEffects: false, prefersReducedMotion: true }), true);
});
