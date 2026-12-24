import { useCallback, useEffect, useMemo, useState } from 'react';
import { unlockWebAudioContext } from '../utils/iosCompat';
import type { ConfettiPreset } from '../utils/confetti';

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
  private preloadPromise: Promise<void> | null = null;
  private preloaded = false;
  private preloadListeners = new Set<(ready: boolean) => void>();
  private unlockListeners = new Set<(ctx: AudioContext) => void>();

  private unlockAttached = false;
  private lastCelebrationAtMs = 0;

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
        this.attachUnlockListeners();
      }
    } catch {
      this.muted = false;
      this.volume = 85;
    }
  }

  private attachUnlockListeners(): void {
    if (this.unlockAttached || typeof window === 'undefined') return;
    this.unlockAttached = true;
    const unlock = () => {
      if (this.muted || this.volume <= 0) return;
      const ctx = this.ensureContext();
      if (!ctx) return;
      void unlockWebAudioContext(ctx).then((running) => {
        if (running) {
          this.decodePendingBuffers(ctx);
          this.unlockListeners.forEach((fn) => fn(ctx));
          window.removeEventListener('touchstart', unlock, true);
          window.removeEventListener('touchend', unlock, true);
          window.removeEventListener('pointerdown', unlock, true);
          window.removeEventListener('keydown', unlock, true);
        }
      });
    };
    window.addEventListener('touchstart', unlock, { capture: true, passive: true });
    window.addEventListener('touchend', unlock, { capture: true, passive: true });
    window.addEventListener('pointerdown', unlock, { capture: true, passive: true });
    window.addEventListener('keydown', unlock, { capture: true, passive: true });
  }

  subscribeContextUnlocked(fn: (ctx: AudioContext) => void): () => void {
    this.unlockListeners.add(fn);
    return () => {
      this.unlockListeners.delete(fn);
    };
  }

  private decodePendingBuffers(ctx: AudioContext): void {
    if (typeof ctx.decodeAudioData !== 'function') return;
    this.preloadedBytes.forEach((raw, event) => {
      if (this.decodedBuffers.has(event)) return;
      void ctx
        .decodeAudioData(raw.slice(0))
        .then((decoded) => {
          this.decodedBuffers.set(event, decoded);
        })
        .catch(() => {
          // Synth fallback remains active
        });
    });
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

  getAudioContext(options: { allowWhenMuted?: boolean; createIfMissing?: boolean } = {}): AudioContext | null {
    const allowWhenMuted = Boolean(options.allowWhenMuted);
    const createIfMissing = options.createIfMissing !== false;
    if (!allowWhenMuted && (this.muted || this.volume <= 0)) return null;
    if (typeof window === 'undefined') return null;
    try {
      if (!this.ctx) {
        if (!createIfMissing) return null;
        const Ctx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!Ctx) return null;
        this.ctx = new Ctx();
      }
      if (this.ctx.state === 'suspended' && !this.muted && this.volume > 0 && createIfMissing) {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    } catch {
      return null;
    }
  }

  private ensureContext(): AudioContext | null {
    return this.getAudioContext({ allowWhenMuted: false });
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
              audio.setAttribute('playsinline', 'true');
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

            const ctx = this.getAudioContext({ allowWhenMuted: false, createIfMissing: false });
            if (ctx && ctx.state === 'running' && typeof ctx.decodeAudioData === 'function') {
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
      if (typeof window !== 'undefined') {
        window.localStorage.setItem(MUTE_STORAGE_KEY, this.muted ? '1' : '0');
      }
    } catch {
      // Ignore storage quota errors
    }
    if (!this.muted) {
      this.ensureContext();
    }
    this.notify();
  }

  setVolume(nextVolume: number): void {
    const clamped = Math.max(0, Math.min(100, Math.round(Number(nextVolume) || 0)));
    this.volume = clamped;
    try {
      if (typeof window !== 'undefined') {
        window.localStorage.setItem(VOLUME_STORAGE_KEY, String(clamped));
      }
    } catch {
      // Ignore storage quota errors
    }
    this.notify();
  }

  applyPreferences(prefs: { muted?: boolean; volume?: number }): void {
    let changed = false;
    if (typeof prefs.muted === 'boolean' && prefs.muted !== this.muted) {
      this.muted = prefs.muted;
      try {
        if (typeof window !== 'undefined') {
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
          if (typeof window !== 'undefined') {
            window.localStorage.setItem(VOLUME_STORAGE_KEY, String(clamped));
          }
        } catch {
          // Ignore
        }
        changed = true;
      }
    }
    if (changed) {
      if (!this.muted && this.volume > 0) {
        this.getAudioContext({ allowWhenMuted: false, createIfMissing: false });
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
        const playRes = clone.play();
        if (playRes && typeof playRes.catch === 'function') {
          playRes.catch(() => {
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

  playConfettiPop = (delay = 0): void => {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const volScale = this.volume / 100;
    try {
      const start = ctx.currentTime + delay;
      const sampleCount = Math.floor(ctx.sampleRate * 0.09);
      const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < sampleCount; i++) {
        const env = Math.pow(1 - i / sampleCount, 2.2);
        data[i] = (Math.random() * 2 - 1) * env;
      }
      const noise = ctx.createBufferSource();
      noise.buffer = buffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1600, start);
      filter.frequency.exponentialRampToValueAtTime(3800, start + 0.08);
      filter.Q.value = 1.4;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(Math.max(0.0002, 0.11 * volScale), start);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.09);
      noise.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      noise.start(start);
      noise.stop(start + 0.095);
    } catch {
      // Ignore audio errors when context is blocked
    }
    this.playTone(520, 0.07, { type: 'triangle', gain: 0.065, delay, endFreq: 1240 });
    this.playTone(1567.98, 0.1, { type: 'sine', gain: 0.04, delay: delay + 0.06 });
    this.playTone(2093, 0.12, { type: 'sine', gain: 0.032, delay: delay + 0.11 });
  };

  playMilestoneFanfare = (): void => {
    if (this.muted || this.volume <= 0 || typeof window === 'undefined') return;
    this.playConfettiPop(0);
    const chord = [523.25, 659.25, 783.99, 987.77, 1046.5, 1318.51];
    chord.forEach((freq, idx) => {
      const isFinal = idx >= chord.length - 2;
      this.playTone(freq, isFinal ? 0.36 : 0.13, {
        type: idx % 2 === 0 ? 'triangle' : 'sine',
        gain: isFinal ? 0.075 : 0.07,
        delay: 0.04 + idx * 0.065,
      });
    });
    // Subtle shimmer bell sparkle tail
    this.playTone(1975.53, 0.24, { type: 'sine', gain: 0.032, delay: 0.42 });
    this.playTone(2637.02, 0.28, { type: 'sine', gain: 0.025, delay: 0.5 });
  };

  playLevelUp = (): void => {
    if (this.muted || this.volume <= 0 || typeof window === 'undefined') return;
    this.playConfettiPop(0);
    const phrase1 = [392.0, 523.25, 659.25, 783.99];
    phrase1.forEach((freq, idx) => {
      this.playTone(freq, 0.12, {
        type: 'triangle',
        gain: 0.078,
        delay: 0.03 + idx * 0.07,
      });
    });
    // Soaring triumphant peak chord
    [1046.5, 1318.51, 1567.98].forEach((freq, idx) => {
      this.playTone(freq, 0.46, {
        type: idx === 0 ? 'triangle' : 'sine',
        gain: 0.068,
        delay: 0.33 + idx * 0.025,
      });
    });
    this.playTone(2093, 0.26, { type: 'sine', gain: 0.035, delay: 0.46 });
    this.playTone(2637.02, 0.32, { type: 'sine', gain: 0.028, delay: 0.55 });
  };

  playStreakChime = (streak = 3): void => {
    if (this.muted || this.volume <= 0 || typeof window === 'undefined') return;
    this.playConfettiPop(0);
    const base = Math.min(784, 493.88 + Math.max(0, streak - 2) * 32);
    [1, 1.25, 1.5, 2].forEach((mult, idx) => {
      this.playTone(base * mult, idx === 3 ? 0.26 : 0.1, {
        type: idx % 2 === 0 ? 'triangle' : 'sine',
        gain: 0.07,
        delay: 0.03 + idx * 0.055,
      });
    });
  };

  playCelebration = (preset: ConfettiPreset = 'STANDARD'): void => {
    if (this.muted || this.volume <= 0 || typeof window === 'undefined') return;
    const now = Date.now();
    if (now - this.lastCelebrationAtMs < 180) return;
    this.lastCelebrationAtMs = now;

    switch (preset) {
      case 'LEVEL_UP':
        this.playLevelUp();
        break;
      case 'MILESTONE':
        this.playMilestoneFanfare();
        break;
      case 'STREAK':
        this.playStreakChime(4);
        break;
      case 'QUIZ_WIN':
        this.playConfettiPop(0);
        this.playFanfareSynth();
        break;
      default:
        this.playConfettiPop(0);
        this.playCorrect();
        break;
    }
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
  playConfettiPop: (delay?: number) => void;
  playMilestoneFanfare: () => void;
  playLevelUp: () => void;
  playStreakChime: (streak?: number) => void;
  playCelebration: (preset?: ConfettiPreset) => void;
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
      playConfettiPop: soundEngine.playConfettiPop,
      playMilestoneFanfare: soundEngine.playMilestoneFanfare,
      playLevelUp: soundEngine.playLevelUp,
      playStreakChime: soundEngine.playStreakChime,
      playCelebration: soundEngine.playCelebration,
    }),
    [applyPreferences, isPreloaded, playEvent, preloadAudio, setMuted, setVolume, state.muted, state.volume, toggleMute]
  );
}
