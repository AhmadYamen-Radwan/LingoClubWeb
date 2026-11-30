import { useCallback, useEffect, useMemo, useState } from 'react';

const MUTE_STORAGE_KEY = 'lingoclub_sfx_muted_v1';
const VOLUME_STORAGE_KEY = 'lingoclub_sfx_volume_v1';

export type SoundEffectEvent = 'buzzer-press' | 'answer-reveal' | 'game-win';

export const SOUND_EFFECT_PRELOAD_MAP: Record<SoundEffectEvent, string> = {
  'buzzer-press': '/sfx/buzzer-pressed.wav',
  'answer-reveal': '/sfx/quiz-transition.wav',
  'game-win': '/sfx/team-win.wav',
};

const PRELOAD_EVENTS = Object.keys(SOUND_EFFECT_PRELOAD_MAP) as SoundEffectEvent[];

export interface SoundPreferencesState {
  muted: boolean;
  volume: number;
}

class SoundEffectsEngine {
  private ctx: AudioContext | null = null;
  private muted: boolean = false;
  private volume: number = 85;
  private listeners = new Set<(state: SoundPreferencesState) => void>();

  private preloadedElements = new Map<SoundEffectEvent, HTMLAudioElement>();
  private preloadedBytes = new Map<SoundEffectEvent, ArrayBuffer>();
  private decodedBuffers = new Map<SoundEffectEvent, AudioBuffer>();
  private activeSources = new Set<AudioBufferSourceNode>();
  private activeElements = new Set<HTMLAudioElement>();
  private preloadPromise: Promise<void> | null = null;
  private preloaded = false;
  private preloadListeners = new Set<(ready: boolean) => void>();

  private unlockAttached = false;
  private storageListenerAttached = false;

  constructor() {
    try {
      if (typeof window !== 'undefined') {
        this.muted = window.localStorage.getItem(MUTE_STORAGE_KEY) === '1';
        const rawVol = window.localStorage.getItem(VOLUME_STORAGE_KEY);
        if (rawVol !== null) {
          const parsed = Number(rawVol);
          if (Number.isFinite(parsed)) {
            this.volume = Math.max(0, Math.min(100, Math.round(parsed)));
          }
        }
        this.syncDocumentAttribute();
        this.attachUnlockListeners();
        this.attachStorageListener();
      }
    } catch {
      this.muted = false;
      this.volume = 85;
    }
  }

  private syncDocumentAttribute(): void {
    try {
      if (typeof document !== 'undefined' && document.documentElement) {
        document.documentElement.setAttribute('data-sfx', this.muted ? 'muted' : 'active');
      }
    } catch {
      // Ignore in non-DOM test environments
    }
  }

  private attachStorageListener(): void {
    if (this.storageListenerAttached || typeof window === 'undefined' || typeof window.addEventListener !== 'function') {
      return;
    }
    this.storageListenerAttached = true;
    window.addEventListener('storage', (ev: StorageEvent) => {
      if (ev.key !== MUTE_STORAGE_KEY && ev.key !== VOLUME_STORAGE_KEY && ev.key !== null) return;
      this.syncFromStorage();
    });
  }

  syncFromStorage(): void {
    try {
      if (typeof window === 'undefined' || !window.localStorage) return;
      const nextMuted = window.localStorage.getItem(MUTE_STORAGE_KEY) === '1';
      const rawVol = window.localStorage.getItem(VOLUME_STORAGE_KEY);
      const nextVol =
        rawVol !== null && Number.isFinite(Number(rawVol))
          ? Math.max(0, Math.min(100, Math.round(Number(rawVol))))
          : this.volume;
      if (nextMuted !== this.muted || nextVol !== this.volume) {
        this.muted = nextMuted;
        this.volume = nextVol;
        this.syncDocumentAttribute();
        if (this.muted || this.volume <= 0) {
          this.stopAllActiveAudio();
        } else {
          this.ensureContext();
        }
        this.notify();
      }
    } catch {
      // Ignore storage access failures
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
        // Ignore media stop quirks
      }
    });
    this.activeElements.clear();

    if (this.ctx && this.ctx.state === 'running' && typeof this.ctx.suspend === 'function') {
      this.ctx.suspend().catch(() => {});
    }
  }

  private attachUnlockListeners(): void {
    if (this.unlockAttached || typeof window === 'undefined' || typeof window.addEventListener !== 'function') return;
    this.unlockAttached = true;
    const unlock = () => {
      if (this.muted || this.volume <= 0) return;
      const ctx = this.ensureContext();
      if (ctx && ctx.state === 'running') {
        window.removeEventListener('pointerdown', unlock, true);
        window.removeEventListener('keydown', unlock, true);
      }
    };
    window.addEventListener('pointerdown', unlock, { capture: true, passive: true });
    window.addEventListener('keydown', unlock, { capture: true, passive: true });
  }

  subscribe(fn: (state: SoundPreferencesState) => void): () => void {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  }

  subscribePreloaded(fn: (ready: boolean) => void): () => void {
    this.preloadListeners.add(fn);
    return () => {
      this.preloadListeners.delete(fn);
    };
  }

  private notify(): void {
    const snapshot = { muted: this.muted, volume: this.volume };
    this.listeners.forEach((fn) => fn(snapshot));
  }

  private ensureContext(): AudioContext | null {
    if (this.muted || this.volume <= 0 || typeof window === 'undefined') return null;
    try {
      if (!this.ctx) {
        const Ctx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!Ctx) return null;
        this.ctx = new Ctx();
      }
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    } catch {
      return null;
    }
  }

  isPreloaded(): boolean {
    return this.preloaded;
  }

  getPreloadedEvents(): SoundEffectEvent[] {
    return PRELOAD_EVENTS.filter(
      (ev) => this.decodedBuffers.has(ev) || this.preloadedBytes.has(ev) || this.preloadedElements.has(ev)
    );
  }

  async preloadAudio(): Promise<void> {
    if (typeof window === 'undefined') return;
    if (this.preloadPromise) return this.preloadPromise;

    this.preloadPromise = (async () => {
      await Promise.all(
        PRELOAD_EVENTS.map(async (event) => {
          const url = SOUND_EFFECT_PRELOAD_MAP[event];
          try {
            if (typeof Audio !== 'undefined' && !this.preloadedElements.has(event)) {
              const audio = new Audio(url);
              audio.preload = 'auto';
              this.preloadedElements.set(event, audio);
            }
          } catch {
            // Ignore Audio construction errors in non-DOM test environments
          }

          if (typeof fetch !== 'function') return;
          try {
            const resp = await fetch(url);
            if (!resp.ok) return;
            const buf = await resp.arrayBuffer();
            this.preloadedBytes.set(event, buf);

            const ctx = this.ensureContext();
            if (ctx && typeof ctx.decodeAudioData === 'function') {
              const decoded = await ctx.decodeAudioData(buf.slice(0));
              this.decodedBuffers.set(event, decoded);
            }
          } catch {
            // Network/decode unavailable; synth fallback remains active
          }
        })
      );
      this.preloaded = true;
      this.preloadListeners.forEach((fn) => fn(true));
    })();

    return this.preloadPromise;
  }

  isMuted(): boolean {
    return this.muted;
  }

  getVolume(): number {
    return this.volume;
  }

  setMuted(nextMuted: boolean): void {
    this.muted = Boolean(nextMuted);
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(MUTE_STORAGE_KEY, this.muted ? '1' : '0');
      }
    } catch {
      // Ignore storage quota errors
    }
    this.syncDocumentAttribute();
    if (this.muted || this.volume <= 0) {
      this.stopAllActiveAudio();
    } else {
      this.ensureContext();
    }
    this.notify();
  }

  setVolume(nextVolume: number): void {
    const clamped = Math.max(0, Math.min(100, Math.round(Number(nextVolume) || 0)));
    this.volume = clamped;
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(VOLUME_STORAGE_KEY, String(clamped));
      }
    } catch {
      // Ignore storage quota errors
    }
    if (this.muted || this.volume <= 0) {
      this.stopAllActiveAudio();
    }
    this.notify();
  }

  applyPreferences(prefs: { muted?: boolean; volume?: number }): void {
    let changed = false;
    if (typeof prefs.muted === 'boolean' && prefs.muted !== this.muted) {
      this.muted = prefs.muted;
      try {
        if (typeof window !== 'undefined' && window.localStorage) {
          window.localStorage.setItem(MUTE_STORAGE_KEY, this.muted ? '1' : '0');
        }
      } catch {
        // Ignore
      }
      changed = true;
    }
    if (typeof prefs.volume === 'number' && Number.isFinite(prefs.volume)) {
      const clamped = Math.max(0, Math.min(100, Math.round(prefs.volume)));
      if (clamped !== this.volume) {
        this.volume = clamped;
        try {
          if (typeof window !== 'undefined' && window.localStorage) {
            window.localStorage.setItem(VOLUME_STORAGE_KEY, String(clamped));
          }
        } catch {
          // Ignore
        }
        changed = true;
      }
    }
    if (changed) {
      this.syncDocumentAttribute();
      if (this.muted || this.volume <= 0) {
        this.stopAllActiveAudio();
      } else {
        this.ensureContext();
      }
      this.notify();
    }
  }

  toggleMute(): boolean {
    const nextMuted = !this.muted;
    this.setMuted(nextMuted);
    if (!nextMuted) {
      this.playClick();
    }
    return this.muted;
  }

  private playSynthForEvent(event: SoundEffectEvent): void {
    switch (event) {
      case 'buzzer-press':
        this.playBuzzerSynth();
        break;
      case 'answer-reveal':
        this.playTransitionSynth();
        break;
      case 'game-win':
        this.playFanfareSynth();
        break;
    }
  }

  playEvent = (event: SoundEffectEvent): boolean => {
    if (this.muted || this.volume <= 0 || typeof window === 'undefined') {
      return false;
    }
    if (!this.preloadPromise) {
      void this.preloadAudio();
    }

    const volNorm = Math.max(0, Math.min(1, this.volume / 100));
    const ctx = this.ensureContext();
    const decoded = this.decodedBuffers.get(event);

    if (ctx && decoded) {
      try {
        const src = ctx.createBufferSource();
        const gain = ctx.createGain();
        src.buffer = decoded;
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

    if (ctx && this.preloadedBytes.has(event) && typeof ctx.decodeAudioData === 'function') {
      const raw = this.preloadedBytes.get(event)!;
      void ctx
        .decodeAudioData(raw.slice(0))
        .then((buf) => {
          this.decodedBuffers.set(event, buf);
          if (this.muted || this.volume <= 0) return;
          const src = ctx.createBufferSource();
          const gain = ctx.createGain();
          src.buffer = buf;
          gain.gain.setValueAtTime(Math.max(0, Math.min(1, this.volume / 100)) * 0.9, ctx.currentTime);
          src.connect(gain);
          gain.connect(ctx.destination);
          this.activeSources.add(src);
          src.onended = () => {
            this.activeSources.delete(src);
          };
          src.start(0);
        })
        .catch(() => {
          this.playSynthForEvent(event);
        });
      return true;
    }

    const el = this.preloadedElements.get(event);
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
            this.playSynthForEvent(event);
          });
        }
        return true;
      } catch {
        // Fall through to synth
      }
    }

    this.playSynthForEvent(event);
    return true;
  };

  private playTone(
    freq: number,
    durationSec: number,
    options: {
      type?: OscillatorType;
      gain?: number;
      delay?: number;
      endFreq?: number;
    } = {},
  ): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const { type = 'sine', gain = 0.08, delay = 0, endFreq } = options;
    const scaledGain = Math.max(0.0002, gain * (this.volume / 100));
    try {
      const now = ctx.currentTime + delay;
      const osc = ctx.createOscillator();
      const gainNode = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      if (typeof endFreq === 'number') {
        osc.frequency.exponentialRampToValueAtTime(Math.max(24, endFreq), now + durationSec);
      }

      gainNode.gain.setValueAtTime(0.0001, now);
      gainNode.gain.linearRampToValueAtTime(scaledGain, now + 0.012);
      gainNode.gain.exponentialRampToValueAtTime(0.0001, now + Math.max(0.02, durationSec));

      osc.connect(gainNode);
      gainNode.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + durationSec + 0.03);
    } catch {
      // Ignore audio errors when context is blocked
    }
  }

  private playBuzzerSynth(): void {
    this.playTone(440, 0.09, { type: 'square', gain: 0.08, delay: 0, endFreq: 880 });
    this.playTone(880, 0.14, { type: 'triangle', gain: 0.09, delay: 0.08, endFreq: 1046.5 });
    this.playTone(1174.66, 0.22, { type: 'sine', gain: 0.08, delay: 0.17 });
  }

  private playTransitionSynth(): void {
    this.playTone(392, 0.07, { type: 'sine', gain: 0.04, delay: 0, endFreq: 523.25 });
  }

  private playFanfareSynth(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, idx) => {
      this.playTone(n, idx === notes.length - 1 ? 0.28 : 0.12, {
        type: 'triangle',
        gain: 0.085,
        delay: idx * 0.09,
      });
    });
  }

  playClick = (): void => {
    this.playTone(620, 0.045, { type: 'triangle', gain: 0.04, endFreq: 760 });
  };

  playCorrect = (): void => {
    this.playTone(523.25, 0.11, { type: 'triangle', gain: 0.09, delay: 0 });
    this.playTone(659.25, 0.12, { type: 'triangle', gain: 0.09, delay: 0.075 });
    this.playTone(783.99, 0.18, { type: 'sine', gain: 0.09, delay: 0.15 });
  };

  playIncorrect = (): void => {
    this.playTone(230, 0.16, { type: 'sawtooth', gain: 0.055, delay: 0, endFreq: 165 });
    this.playTone(170, 0.2, { type: 'sawtooth', gain: 0.05, delay: 0.12, endFreq: 118 });
  };

  playBuzzer = (): void => {
    void this.playEvent('buzzer-press');
  };

  playCombo = (streak = 2): void => {
    const base = Math.min(880, 440 + streak * 45);
    this.playTone(base, 0.09, { type: 'triangle', gain: 0.08, delay: 0 });
    this.playTone(base * 1.25, 0.12, { type: 'sine', gain: 0.085, delay: 0.065 });
    this.playTone(base * 1.5, 0.16, { type: 'sine', gain: 0.09, delay: 0.13 });
  };

  playTransition = (): void => {
    void this.playEvent('answer-reveal');
  };

  playTurnSwap = (): void => {
    this.playTone(440, 0.09, { type: 'triangle', gain: 0.06, delay: 0 });
    this.playTone(587.33, 0.12, { type: 'triangle', gain: 0.065, delay: 0.08 });
  };

  playUnlock = (): void => {
    this.playTone(587.33, 0.09, { type: 'sine', gain: 0.075, delay: 0 });
    this.playTone(739.99, 0.1, { type: 'sine', gain: 0.08, delay: 0.08 });
    this.playTone(880, 0.14, { type: 'triangle', gain: 0.085, delay: 0.16 });
    this.playTone(1174.66, 0.22, { type: 'sine', gain: 0.09, delay: 0.24 });
  };

  playTick = (urgent = false): void => {
    this.playTone(urgent ? 940 : 660, 0.04, { type: 'square', gain: urgent ? 0.045 : 0.025 });
  };

  playStickerPop = (): void => {
    this.playTone(480, 0.055, { type: 'sine', gain: 0.06, delay: 0, endFreq: 860 });
    this.playTone(960, 0.06, { type: 'triangle', gain: 0.05, delay: 0.05 });
  };

  playFanfare = (): void => {
    void this.playEvent('game-win');
  };

  playHostAlert = (): void => {
    this.playTone(698.46, 0.09, { type: 'sine', gain: 0.065, delay: 0 });
    this.playTone(523.25, 0.14, { type: 'triangle', gain: 0.07, delay: 0.09 });
  };

  resetPreloadCacheForTesting(): void {
    this.preloadedElements.clear();
    this.preloadedBytes.clear();
    this.decodedBuffers.clear();
    this.preloadPromise = null;
    this.preloaded = false;
  }
}

export const soundEngine = new SoundEffectsEngine();

export interface UseSoundEffectsResult {
  muted: boolean;
  volume: number;
  isPreloaded: boolean;
  preloadAudio: () => Promise<void>;
  playEvent: (event: SoundEffectEvent) => boolean;
  setMuted: (muted: boolean) => void;
  setVolume: (volume: number) => void;
  applyPreferences: (prefs: { muted?: boolean; volume?: number }) => void;
  toggleMute: () => boolean;
  playClick: () => void;
  playCorrect: () => void;
  playSuccess: () => void;
  playIncorrect: () => void;
  playError: () => void;
  playBuzzer: () => void;
  playCombo: (streak?: number) => void;
  playTransition: () => void;
  playReveal: () => void;
  playFlip: () => void;
  playTurnSwap: () => void;
  playUnlock: () => void;
  playBadgeUnlock: () => void;
  playTick: (urgent?: boolean) => void;
  playStickerPop: () => void;
  playPop: () => void;
  playFanfare: () => void;
  playHostAlert: () => void;
}

export type SoundEffectsApi = UseSoundEffectsResult;

export function useSoundEffects(): UseSoundEffectsResult {
  const [state, setState] = useState<SoundPreferencesState>(() => ({
    muted: soundEngine.isMuted(),
    volume: soundEngine.getVolume(),
  }));
  const [isPreloaded, setIsPreloaded] = useState<boolean>(() => soundEngine.isPreloaded());

  useEffect(() => {
    void soundEngine.preloadAudio();
    const unsubPrefs = soundEngine.subscribe((next) => setState(next));
    const unsubPreload = soundEngine.subscribePreloaded((ready) => setIsPreloaded(ready));
    return () => {
      unsubPrefs();
      unsubPreload();
    };
  }, []);

  const preloadAudio = useCallback((): Promise<void> => {
    return soundEngine.preloadAudio();
  }, []);

  const playEvent = useCallback((event: SoundEffectEvent): boolean => {
    return soundEngine.playEvent(event);
  }, []);

  const setMuted = useCallback((next: boolean) => {
    soundEngine.setMuted(next);
  }, []);

  const setVolume = useCallback((next: number) => {
    soundEngine.setVolume(next);
  }, []);

  const applyPreferences = useCallback((prefs: { muted?: boolean; volume?: number }) => {
    soundEngine.applyPreferences(prefs);
  }, []);

  const toggleMute = useCallback(() => {
    return soundEngine.toggleMute();
  }, []);

  return useMemo(
    () => ({
      muted: state.muted,
      volume: state.volume,
      isPreloaded,
      preloadAudio,
      playEvent,
      setMuted,
      setVolume,
      applyPreferences,
      toggleMute,
      playClick: soundEngine.playClick,
      playCorrect: soundEngine.playCorrect,
      playSuccess: soundEngine.playCorrect,
      playIncorrect: soundEngine.playIncorrect,
      playError: soundEngine.playIncorrect,
      playBuzzer: soundEngine.playBuzzer,
      playCombo: soundEngine.playCombo,
      playTransition: soundEngine.playTransition,
      playReveal: soundEngine.playTransition,
      playFlip: soundEngine.playTransition,
      playTurnSwap: soundEngine.playTurnSwap,
      playUnlock: soundEngine.playUnlock,
      playBadgeUnlock: soundEngine.playUnlock,
      playTick: soundEngine.playTick,
      playStickerPop: soundEngine.playStickerPop,
      playPop: soundEngine.playStickerPop,
      playFanfare: soundEngine.playFanfare,
      playHostAlert: soundEngine.playHostAlert,
    }),
    [applyPreferences, isPreloaded, playEvent, preloadAudio, setMuted, setVolume, state.muted, state.volume, toggleMute]
  );
}
