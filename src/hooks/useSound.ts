import { useCallback, useEffect, useMemo, useState } from 'react';
import { soundEngine, SoundPreferencesState } from './useSoundEffects';

export type SoundEventName =
  | 'answer-correct'
  | 'answer-wrong'
  | 'buzzer-pressed'
  | 'team-win'
  | 'button-click'
  | 'quiz-transition'
  | 'combo'
  | 'tick'
  | 'sticker-pop'
  | 'unlock'
  | 'host-alert';

export const SOUND_FILE_MAP: Record<SoundEventName, string> = {
  'answer-correct': '/sfx/answer-correct.wav',
  'answer-wrong': '/sfx/answer-wrong.wav',
  'buzzer-pressed': '/sfx/buzzer-pressed.wav',
  'team-win': '/sfx/team-win.wav',
  'button-click': '/sfx/button-click.wav',
  'quiz-transition': '/sfx/quiz-transition.wav',
  combo: '/sfx/combo.wav',
  tick: '/sfx/tick.wav',
  'sticker-pop': '/sfx/sticker-pop.wav',
  unlock: '/sfx/unlock.wav',
  'host-alert': '/sfx/host-alert.wav',
};

const ALL_SOUND_EVENTS = Object.keys(SOUND_FILE_MAP) as SoundEventName[];

function playSynthFallback(event: SoundEventName): void {
  switch (event) {
    case 'answer-correct':
      soundEngine.playCorrect();
      break;
    case 'answer-wrong':
      soundEngine.playIncorrect();
      break;
    case 'buzzer-pressed':
      soundEngine.playBuzzer();
      break;
    case 'team-win':
      soundEngine.playFanfare();
      break;
    case 'button-click':
      soundEngine.playClick();
      break;
    case 'quiz-transition':
      soundEngine.playTransition();
      break;
    case 'combo':
      soundEngine.playCombo();
      break;
    case 'tick':
      soundEngine.playTick();
      break;
    case 'sticker-pop':
      soundEngine.playStickerPop();
      break;
    case 'unlock':
      soundEngine.playUnlock();
      break;
    case 'host-alert':
      soundEngine.playHostAlert();
      break;
  }
}

class PreloadedSoundManager {
  private audioCtx: AudioContext | null = null;
  private decodedBuffers = new Map<SoundEventName, AudioBuffer>();
  private rawBytesCache = new Map<SoundEventName, ArrayBuffer>();
  private htmlElements = new Map<SoundEventName, HTMLAudioElement>();
  private activeSources = new Set<AudioBufferSourceNode>();
  private activeElements = new Set<HTMLAudioElement>();
  private preloadStarted = false;
  private preloadPromise: Promise<void> | null = null;
  private readyListeners = new Set<(ready: boolean) => void>();
  private ready = false;

  constructor() {
    soundEngine.subscribe((prefs) => {
      if (prefs.muted || prefs.volume <= 0) {
        this.stopAllActiveAudio();
      } else if (this.audioCtx && this.audioCtx.state === 'suspended') {
        this.audioCtx.resume().catch(() => {});
      }
    });
  }

  private getAudioContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    try {
      if (!this.audioCtx) {
        const Ctx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!Ctx) return null;
        this.audioCtx = new Ctx();
      }
      if (this.audioCtx.state === 'suspended' && !soundEngine.isMuted()) {
        this.audioCtx.resume().catch(() => {});
      }
      return this.audioCtx;
    } catch {
      return null;
    }
  }

  stopAllActiveAudio(): void {
    this.activeSources.forEach((src) => {
      try {
        src.stop();
        src.disconnect();
      } catch {
        // Ignore already-stopped source
      }
    });
    this.activeSources.clear();

    this.activeElements.forEach((el) => {
      try {
        el.pause();
        el.currentTime = 0;
      } catch {
        // Ignore pause quirks
      }
    });
    this.activeElements.clear();

    if (this.audioCtx && this.audioCtx.state === 'running' && typeof this.audioCtx.suspend === 'function') {
      this.audioCtx.suspend().catch(() => {});
    }
  }

  isReady(): boolean {
    return this.ready;
  }

  getLoadedEvents(): SoundEventName[] {
    return ALL_SOUND_EVENTS.filter(
      (ev) => this.decodedBuffers.has(ev) || this.htmlElements.has(ev) || this.rawBytesCache.has(ev)
    );
  }

  subscribeReady(fn: (ready: boolean) => void): () => void {
    this.readyListeners.add(fn);
    return () => {
      this.readyListeners.delete(fn);
    };
  }

  private markReady(): void {
    if (this.ready) return;
    this.ready = true;
    this.readyListeners.forEach((fn) => fn(true));
  }

  async preloadAll(): Promise<void> {
    if (typeof window === 'undefined') return;
    if (this.preloadPromise) return this.preloadPromise;
    this.preloadStarted = true;

    this.preloadPromise = (async () => {
      await Promise.all(
        ALL_SOUND_EVENTS.map(async (event) => {
          const url = SOUND_FILE_MAP[event];
          try {
            if (typeof Audio !== 'undefined' && !this.htmlElements.has(event)) {
              const el = new Audio(url);
              el.preload = 'auto';
              this.htmlElements.set(event, el);
            }
          } catch {
            // Ignore Audio element construction error in non-DOM test environments
          }

          if (typeof fetch !== 'function') return;
          try {
            const resp = await fetch(url);
            if (!resp.ok) return;
            const buf = await resp.arrayBuffer();
            this.rawBytesCache.set(event, buf);

            const ctx = this.getAudioContext();
            if (ctx && typeof ctx.decodeAudioData === 'function') {
              const decoded = await ctx.decodeAudioData(buf.slice(0));
              this.decodedBuffers.set(event, decoded);
            }
          } catch {
            // Network or decode blocked; oscillator fallback remains available
          }
        })
      );
      this.markReady();
    })();

    return this.preloadPromise;
  }

  private async ensureDecodedForContext(event: SoundEventName, ctx: AudioContext): Promise<AudioBuffer | null> {
    const existing = this.decodedBuffers.get(event);
    if (existing) return existing;
    const raw = this.rawBytesCache.get(event);
    if (!raw || typeof ctx.decodeAudioData !== 'function') return null;
    try {
      const decoded = await ctx.decodeAudioData(raw.slice(0));
      this.decodedBuffers.set(event, decoded);
      return decoded;
    } catch {
      return null;
    }
  }

  play(event: SoundEventName): boolean {
    if (soundEngine.isMuted() || soundEngine.getVolume() <= 0) {
      return false;
    }
    if (typeof window === 'undefined') {
      return false;
    }
    if (!this.preloadStarted) {
      void this.preloadAll();
    }

    const volNorm = Math.max(0, Math.min(1, soundEngine.getVolume() / 100));
    const ctx = this.getAudioContext();
    const buffer = this.decodedBuffers.get(event);

    if (ctx && buffer) {
      try {
        const src = ctx.createBufferSource();
        const gain = ctx.createGain();
        src.buffer = buffer;
        gain.gain.setValueAtTime(volNorm * 0.9, ctx.currentTime);
        src.connect(gain);
        gain.connect(ctx.destination);
        this.activeSources.add(src);
        src.onended = () => {
          this.activeSources.delete(src);
        };
        src.start(0);
        return true;
      } catch {
        // Fall through to HTMLAudioElement or synth fallback
      }
    }

    if (ctx && this.rawBytesCache.has(event)) {
      void this.ensureDecodedForContext(event, ctx)
        .then((decoded) => {
          if (soundEngine.isMuted() || soundEngine.getVolume() <= 0) return;
          if (decoded) {
            const src = ctx.createBufferSource();
            const gain = ctx.createGain();
            src.buffer = decoded;
            gain.gain.setValueAtTime(
              Math.max(0, Math.min(1, soundEngine.getVolume() / 100)) * 0.9,
              ctx.currentTime
            );
            src.connect(gain);
            gain.connect(ctx.destination);
            this.activeSources.add(src);
            src.onended = () => {
              this.activeSources.delete(src);
            };
            src.start(0);
            return;
          }
          playSynthFallback(event);
        })
        .catch(() => {
          playSynthFallback(event);
        });
      return true;
    }

    const el = this.htmlElements.get(event);
    if (el && typeof el.cloneNode === 'function') {
      try {
        const clone = el.cloneNode(true) as HTMLAudioElement;
        clone.volume = volNorm;
        this.activeElements.add(clone);
        clone.addEventListener(
          'ended',
          () => {
            this.activeElements.delete(clone);
          },
          { once: true }
        );
        const playRes = clone.play();
        if (playRes && typeof playRes.catch === 'function') {
          playRes.catch(() => {
            this.activeElements.delete(clone);
            playSynthFallback(event);
          });
        }
        return true;
      } catch {
        // Fall through to synth
      }
    }

    playSynthFallback(event);
    return true;
  }

  /** Helper used in tests to inspect or inject state cleanly */
  resetCacheForTesting(): void {
    this.stopAllActiveAudio();
    this.decodedBuffers.clear();
    this.rawBytesCache.clear();
    this.htmlElements.clear();
    this.preloadStarted = false;
    this.preloadPromise = null;
    this.ready = false;
  }
}

export const soundManager = new PreloadedSoundManager();

export interface UseSoundResult {
  play: (event: SoundEventName) => boolean;
  preloadAll: () => Promise<void>;
  muted: boolean;
  volume: number;
  isReady: boolean;
  setMuted: (muted: boolean) => void;
  setVolume: (volume: number) => void;
  toggleMute: () => boolean;
  soundMap: Record<SoundEventName, string>;
}

/**
 * Maps semantic game events ('answer-correct', 'buzzer-pressed', 'team-win', etc.)
 * to pre-loaded .wav audio files in /public/sfx while honoring the header mute toggle.
 */
export function useSound(): UseSoundResult {
  const [prefs, setPrefs] = useState<SoundPreferencesState>(() => ({
    muted: soundEngine.isMuted(),
    volume: soundEngine.getVolume(),
  }));
  const [isReady, setIsReady] = useState<boolean>(() => soundManager.isReady());

  useEffect(() => {
    void soundManager.preloadAll();
    const unsubPrefs = soundEngine.subscribe((next) => setPrefs(next));
    const unsubReady = soundManager.subscribeReady((ready) => setIsReady(ready));
    return () => {
      unsubPrefs();
      unsubReady();
    };
  }, []);

  const play = useCallback((event: SoundEventName): boolean => {
    return soundManager.play(event);
  }, []);

  const preloadAll = useCallback((): Promise<void> => {
    return soundManager.preloadAll();
  }, []);

  const setMuted = useCallback((muted: boolean) => {
    soundEngine.setMuted(muted);
  }, []);

  const setVolume = useCallback((volume: number) => {
    soundEngine.setVolume(volume);
  }, []);

  const toggleMute = useCallback((): boolean => {
    return soundEngine.toggleMute();
  }, []);

  return useMemo(
    () => ({
      play,
      preloadAll,
      muted: prefs.muted,
      volume: prefs.volume,
      isReady,
      setMuted,
      setVolume,
      toggleMute,
      soundMap: SOUND_FILE_MAP,
    }),
    [isReady, play, preloadAll, prefs.muted, prefs.volume, setMuted, setVolume, toggleMute]
  );
}
