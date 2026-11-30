import type { Options as ConfettiOptions } from 'canvas-confetti';

export type RewardAnimationVariant = 'lesson' | 'victory' | 'badge' | 'streak' | 'milestone';

export interface RewardTriggerOptions {
  variant?: RewardAnimationVariant;
  title?: string;
  arTitle?: string;
  subtitle?: string;
  arSubtitle?: string;
  xp?: number;
  icon?: string;
  durationMs?: number;
  showBanner?: boolean;
  disableHaptics?: boolean;
}

export interface RewardEvent {
  id: number;
  variant: RewardAnimationVariant;
  title?: string;
  arTitle?: string;
  subtitle?: string;
  arSubtitle?: string;
  xp?: number;
  icon?: string;
  durationMs: number;
  showBanner: boolean;
  disableHaptics?: boolean;
}

export interface ConfettiBurstStep {
  delayMs: number;
  options: ConfettiOptions;
}

export interface RewardPresetConfig {
  variant: RewardAnimationVariant;
  defaultIcon: string;
  defaultTitle: string;
  defaultArTitle: string;
  defaultSubtitle: string;
  defaultArSubtitle: string;
  defaultDurationMs: number;
  colors: string[];
  accentHex: string;
}

export const REWARD_VARIANT_PRESETS: Record<RewardAnimationVariant, RewardPresetConfig> = {
  lesson: {
    variant: 'lesson',
    defaultIcon: '🎓',
    defaultTitle: 'Lesson Complete!',
    defaultArTitle: 'خلّصت الدرس بنجاح!',
    defaultSubtitle: 'Consistent practice builds lasting fluency.',
    defaultArSubtitle: 'الاستمرارية اليومية بتقوّي لغتك خطوة بخطوة.',
    defaultDurationMs: 2600,
    colors: ['#563AE4', '#0E9F6E', '#F59E0B', '#38BDF8'],
    accentHex: '#0E9F6E',
  },
  victory: {
    variant: 'victory',
    defaultIcon: '🏆',
    defaultTitle: 'Challenge Won!',
    defaultArTitle: 'فزت بالتحدّي!',
    defaultSubtitle: 'Top focus and sharp accuracy paid off.',
    defaultArSubtitle: 'تركيزك ودقّتك جابولك الفوز!',
    defaultDurationMs: 3000,
    colors: ['#F59E0B', '#563AE4', '#FF5A5F', '#10B981', '#FDE047'],
    accentHex: '#563AE4',
  },
  badge: {
    variant: 'badge',
    defaultIcon: '🏅',
    defaultTitle: 'New Badge Unlocked!',
    defaultArTitle: 'فتحت وسام جديد!',
    defaultSubtitle: 'Added permanently to your player profile.',
    defaultArSubtitle: 'انضاف هالوسام لملفك الشخصي للأبد.',
    defaultDurationMs: 3000,
    colors: ['#F59E0B', '#FBBF24', '#563AE4', '#FF5A5F'],
    accentHex: '#F59E0B',
  },
  streak: {
    variant: 'streak',
    defaultIcon: '🔥',
    defaultTitle: 'Streak Powered Up!',
    defaultArTitle: 'السلسلة شعللت!',
    defaultSubtitle: 'Keep the momentum rolling into the next round.',
    defaultArSubtitle: 'كمّل على هالحماس للجولة الجاية!',
    defaultDurationMs: 2400,
    colors: ['#FF5A5F', '#F59E0B', '#FB923C', '#FDE047'],
    accentHex: '#FF5A5F',
  },
  milestone: {
    variant: 'milestone',
    defaultIcon: '🌟',
    defaultTitle: 'Club Milestone Reached!',
    defaultArTitle: 'وصلت لإنجاز كبير!',
    defaultSubtitle: 'An impressive step forward in your journey.',
    defaultArSubtitle: 'خطوة رائعة كتير برحلة تعلّمك.',
    defaultDurationMs: 3200,
    colors: ['#563AE4', '#0E9F6E', '#F59E0B', '#FF5A5F', '#38BDF8'],
    accentHex: '#563AE4',
  },
};

export function normalizeRewardVariant(raw?: string | null): RewardAnimationVariant {
  if (raw === 'victory' || raw === 'badge' || raw === 'streak' || raw === 'milestone' || raw === 'lesson') {
    return raw;
  }
  return 'lesson';
}

export function getRewardPreset(variant?: RewardAnimationVariant | null): RewardPresetConfig {
  return REWARD_VARIANT_PRESETS[normalizeRewardVariant(variant)];
}

export function buildRewardEvent(
  input: RewardTriggerOptions | undefined,
  id: number
): RewardEvent {
  const variant = normalizeRewardVariant(input?.variant);
  const preset = getRewardPreset(variant);
  const rawXp = typeof input?.xp === 'number' && Number.isFinite(input.xp)
    ? Math.max(0, Math.round(input.xp))
    : undefined;
  const rawDuration = typeof input?.durationMs === 'number' && Number.isFinite(input.durationMs)
    ? Math.min(8000, Math.max(1200, Math.round(input.durationMs)))
    : preset.defaultDurationMs;

  return {
    id,
    variant,
    title: input?.title?.trim() || undefined,
    arTitle: input?.arTitle?.trim() || undefined,
    subtitle: input?.subtitle?.trim() || undefined,
    arSubtitle: input?.arSubtitle?.trim() || undefined,
    xp: rawXp && rawXp > 0 ? rawXp : undefined,
    icon: input?.icon?.trim() || undefined,
    durationMs: rawDuration,
    showBanner: input?.showBanner ?? Boolean(input?.title || input?.arTitle || input?.xp || input?.variant),
    disableHaptics: Boolean(input?.disableHaptics),
  };
}

export function resolveRewardBannerCopy(
  reward: Pick<RewardEvent, 'variant' | 'title' | 'arTitle' | 'subtitle' | 'arSubtitle' | 'xp' | 'icon'>,
  lang: 'en' | 'ar'
): { icon: string; title: string; subtitle: string; xpLabel: string | null } {
  const preset = getRewardPreset(reward.variant);
  const title =
    lang === 'ar'
      ? reward.arTitle || reward.title || preset.defaultArTitle
      : reward.title || preset.defaultTitle;
  const subtitle =
    lang === 'ar'
      ? reward.arSubtitle || reward.subtitle || preset.defaultArSubtitle
      : reward.subtitle || preset.defaultSubtitle;
  const icon = reward.icon || preset.defaultIcon;
  const xpLabel =
    typeof reward.xp === 'number' && reward.xp > 0 ? `+${reward.xp} XP` : null;

  return { icon, title, subtitle, xpLabel };
}

export function shouldSuppressConfettiMotion({
  reduceEffects = false,
  prefersReducedMotion = false,
}: {
  reduceEffects?: boolean;
  prefersReducedMotion?: boolean;
} = {}): boolean {
  return Boolean(reduceEffects || prefersReducedMotion);
}

/**
 * Generates timed burst choreography frames consumed by `canvas-confetti`.
 */
export function computeConfettiBurstFrames(
  variant: RewardAnimationVariant = 'lesson',
  { compact = false }: { compact?: boolean } = {}
): ConfettiBurstStep[] {
  const preset = getRewardPreset(variant);
  const scale = compact ? 0.65 : 1;
  const count = (base: number) => Math.max(12, Math.round(base * scale));

  switch (variant) {
    case 'victory':
      return [
        {
          delayMs: 0,
          options: {
            particleCount: count(58),
            angle: 60,
            spread: 62,
            startVelocity: 50,
            origin: { x: 0.14, y: 0.72 },
            colors: preset.colors,
            shapes: ['square', 'circle'],
            ticks: 220,
            disableForReducedMotion: true,
          },
        },
        {
          delayMs: 90,
          options: {
            particleCount: count(58),
            angle: 120,
            spread: 62,
            startVelocity: 50,
            origin: { x: 0.86, y: 0.72 },
            colors: preset.colors,
            shapes: ['square', 'circle'],
            ticks: 220,
            disableForReducedMotion: true,
          },
        },
        {
          delayMs: 240,
          options: {
            particleCount: count(44),
            spread: 95,
            startVelocity: 38,
            scalar: 1.1,
            origin: { x: 0.5, y: 0.42 },
            colors: preset.colors,
            shapes: ['star', 'circle'],
            ticks: 200,
            disableForReducedMotion: true,
          },
        },
      ];

    case 'badge':
      return [
        {
          delayMs: 0,
          options: {
            particleCount: count(46),
            spread: 80,
            startVelocity: 36,
            scalar: 1.15,
            origin: { x: 0.5, y: 0.38 },
            colors: preset.colors,
            shapes: ['star', 'circle'],
            ticks: 190,
            disableForReducedMotion: true,
          },
        },
        {
          delayMs: 180,
          options: {
            particleCount: count(28),
            spread: 110,
            startVelocity: 28,
            scalar: 0.9,
            origin: { x: 0.5, y: 0.34 },
            colors: preset.colors,
            shapes: ['star'],
            ticks: 170,
            disableForReducedMotion: true,
          },
        },
      ];

    case 'streak':
      return [
        {
          delayMs: 0,
          options: {
            particleCount: count(38),
            spread: 68,
            startVelocity: 42,
            origin: { x: 0.5, y: 0.65 },
            colors: preset.colors,
            shapes: ['circle', 'square'],
            ticks: 170,
            disableForReducedMotion: true,
          },
        },
        {
          delayMs: 140,
          options: {
            particleCount: count(26),
            spread: 86,
            startVelocity: 34,
            origin: { x: 0.5, y: 0.58 },
            colors: preset.colors,
            shapes: ['star'],
            ticks: 160,
            disableForReducedMotion: true,
          },
        },
      ];

    case 'milestone':
      return [
        {
          delayMs: 0,
          options: {
            particleCount: count(52),
            angle: 62,
            spread: 58,
            startVelocity: 48,
            origin: { x: 0.16, y: 0.7 },
            colors: preset.colors,
            ticks: 210,
            disableForReducedMotion: true,
          },
        },
        {
          delayMs: 110,
          options: {
            particleCount: count(52),
            angle: 118,
            spread: 58,
            startVelocity: 48,
            origin: { x: 0.84, y: 0.7 },
            colors: preset.colors,
            ticks: 210,
            disableForReducedMotion: true,
          },
        },
        {
          delayMs: 260,
          options: {
            particleCount: count(40),
            spread: 100,
            startVelocity: 36,
            origin: { x: 0.5, y: 0.36 },
            colors: preset.colors,
            shapes: ['star', 'circle'],
            ticks: 200,
            disableForReducedMotion: true,
          },
        },
      ];

    case 'lesson':
    default:
      return [
        {
          delayMs: 0,
          options: {
            particleCount: count(44),
            spread: 74,
            startVelocity: 40,
            origin: { x: 0.5, y: 0.6 },
            colors: preset.colors,
            shapes: ['square', 'circle'],
            ticks: 190,
            disableForReducedMotion: true,
          },
        },
        {
          delayMs: 160,
          options: {
            particleCount: count(26),
            spread: 90,
            startVelocity: 30,
            origin: { x: 0.5, y: 0.54 },
            colors: preset.colors,
            shapes: ['circle'],
            ticks: 170,
            disableForReducedMotion: true,
          },
        },
      ];
  }
}
