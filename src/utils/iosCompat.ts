export function isIosUserAgent(
  userAgent = '',
  platform = '',
  maxTouchPoints = 0
): boolean {
  const ua = String(userAgent || '');
  const plat = String(platform || '');
  if (/iPad|iPhone|iPod/i.test(ua)) return true;
  if (plat === 'MacIntel' && Number(maxTouchPoints || 0) > 1) return true;
  return false;
}

export function isIosDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  return isIosUserAgent(
    navigator.userAgent,
    navigator.platform,
    navigator.maxTouchPoints
  );
}

export function isIosSafariBrowser(): boolean {
  if (typeof navigator === 'undefined') return false;
  if (!isIosDevice()) return false;
  const ua = navigator.userAgent || '';
  return /Safari/i.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS/i.test(ua);
}

export function isIosStandaloneMode(): boolean {
  if (typeof window === 'undefined' || !isIosDevice()) return false;
  const mediaStandalone = window.matchMedia?.('(display-mode: standalone)').matches ?? false;
  const navStandalone = Boolean((window.navigator as { standalone?: boolean }).standalone);
  return mediaStandalone || navStandalone;
}

export async function unlockWebAudioContext(
  ctx: AudioContext | null | undefined
): Promise<boolean> {
  if (!ctx) return false;
  try {
    if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
      await ctx.resume();
    }
    if (
      typeof ctx.createBuffer === 'function' &&
      typeof ctx.createBufferSource === 'function' &&
      ctx.destination
    ) {
      const silentBuffer = ctx.createBuffer(1, 1, 22050);
      const src = ctx.createBufferSource();
      src.buffer = silentBuffer;
      src.connect(ctx.destination);
      src.start(0);
    }
    return ctx.state === 'running';
  } catch {
    return false;
  }
}
