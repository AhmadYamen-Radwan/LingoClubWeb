const CUES_MUTED_STORAGE_KEY = 'lingoclub_classroom_cues_muted';

type ToneSpec = {
  offset: number;
  freq: number;
  duration?: number;
  gain?: number;
  type?: OscillatorType;
};

export function isClassroomCuesMuted(): boolean {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return false;
    return window.localStorage.getItem(CUES_MUTED_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function setClassroomCuesMuted(muted: boolean): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(CUES_MUTED_STORAGE_KEY, muted ? '1' : '0');
  } catch {
    // Ignore storage quota or private-mode restrictions
  }
}

let sharedAudioCtx: AudioContext | null = null;

function getSharedAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
    sharedAudioCtx = new AudioCtx();
  }
  return sharedAudioCtx;
}

function playToneSequence(tones: ToneSpec[], force = false): void {
  if (!force && isClassroomCuesMuted()) return;
  if (typeof window === 'undefined') return;
  try {
    const ctx = getSharedAudioContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }
    const now = ctx.currentTime;

    for (const tone of tones) {
      const duration = tone.duration ?? 0.22;
      const peakGain = tone.gain ?? 0.09;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = tone.type ?? 'sine';
      osc.frequency.setValueAtTime(tone.freq, now + tone.offset);
      gain.gain.setValueAtTime(0.001, now + tone.offset);
      gain.gain.exponentialRampToValueAtTime(peakGain, now + tone.offset + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + tone.offset + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + tone.offset);
      osc.stop(now + tone.offset + duration + 0.02);
    }
  } catch {
    // Silent fallback when browser blocks audio
  }
}

/** Clear, warm ascending chime when a student raises their hand in live class. */
export function playRaiseHandChime(): void {
  playToneSequence([
    { offset: 0, freq: 783.99, duration: 0.16, gain: 0.09, type: 'triangle' },
    { offset: 0.1, freq: 1046.5, duration: 0.28, gain: 0.11, type: 'sine' },
    { offset: 0.1, freq: 1318.51, duration: 0.22, gain: 0.035, type: 'sine' },
  ]);
}

/** Soft ascending bell when a student's speaking/answering turn begins. */
export function playTurnChime(): void {
  playToneSequence([
    { offset: 0, freq: 523.25, duration: 0.18, gain: 0.085 },
    { offset: 0.11, freq: 659.25, duration: 0.26, gain: 0.095 },
  ]);
}

/** Warm triad shimmer when a tutor assigns a role to the learner. */
export function playRoleAssignedChime(): void {
  playToneSequence([
    { offset: 0, freq: 440, duration: 0.16, gain: 0.075, type: 'triangle' },
    { offset: 0.1, freq: 554.37, duration: 0.18, gain: 0.08, type: 'triangle' },
    { offset: 0.2, freq: 659.25, duration: 0.28, gain: 0.09, type: 'sine' },
  ]);
}

/** Playful sparkling chime when a plot twist appears during roleplay. */
export function playTwistChime(): void {
  playToneSequence([
    { offset: 0, freq: 698.46, duration: 0.14, gain: 0.08, type: 'triangle' },
    { offset: 0.09, freq: 880, duration: 0.14, gain: 0.085, type: 'triangle' },
    { offset: 0.18, freq: 1174.66, duration: 0.26, gain: 0.08, type: 'sine' },
  ]);
}

/** Crisp double chime when a quiz answer is revealed to the classroom. */
export function playRevealChime(): void {
  playToneSequence([
    { offset: 0, freq: 587.33, duration: 0.14, gain: 0.08 },
    { offset: 0.1, freq: 880, duration: 0.24, gain: 0.09 },
  ]);
}

/** Three-note completion chime when the class countdown timer hits 00:00. */
export function playTimerDoneChime(): void {
  playToneSequence([
    { offset: 0, freq: 587.33, duration: 0.24, gain: 0.11 },
    { offset: 0.14, freq: 783.99, duration: 0.24, gain: 0.11 },
    { offset: 0.28, freq: 1046.5, duration: 0.24, gain: 0.12 },
  ]);
}

/** Soft page-turn tick when switching or adding whiteboard slides. */
export function playBoardSlideChime(): void {
  playToneSequence([
    { offset: 0, freq: 493.88, duration: 0.08, gain: 0.045, type: 'triangle' },
    { offset: 0.05, freq: 622.25, duration: 0.1, gain: 0.04, type: 'sine' },
  ]);
}

/** Subtle muted tap when undoing or redoing a whiteboard stroke. */
export function playBoardUndoChime(): void {
  playToneSequence([
    { offset: 0, freq: 392, duration: 0.08, gain: 0.04, type: 'sine' },
  ]);
}

/** Soft sweep chime when clearing the active whiteboard slide. */
export function playBoardClearChime(): void {
  playToneSequence([
    { offset: 0, freq: 523.25, duration: 0.09, gain: 0.045, type: 'triangle' },
    { offset: 0.06, freq: 349.23, duration: 0.14, gain: 0.045, type: 'sine' },
  ]);
}

/** Light sparkle cue when handwriting is recognized and converted to text. */
export function playBoardConvertChime(): void {
  playToneSequence([
    { offset: 0, freq: 659.25, duration: 0.11, gain: 0.055, type: 'triangle' },
    { offset: 0.08, freq: 987.77, duration: 0.18, gain: 0.065, type: 'sine' },
  ]);
}
