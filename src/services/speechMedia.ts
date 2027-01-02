import { isIosDevice, isIosStandaloneMode } from '../utils/iosCompat';

interface SpeakOptions {
  lang?: string;
  rate?: number;
  onEnd?: () => void;
}

interface ParagraphSpeakOptions {
  startIndex?: number;
  lang?: string;
  rate?: number;
  onParagraphStart?: (index: number) => void;
  onComplete?: () => void;
}

export interface LiveSpeechSnapshot {
  finalText: string;
  interimText: string;
  combinedText: string;
  lastConfidence: number | null;
  confidenceSamples: number[];
  averageConfidence: number | null;
  utteranceCount: number;
  speechApiSupported: boolean;
}

interface SpeechInputStartOptions {
  lang?: string;
  existingText?: string;
  onTranscript?: (text: string) => void;
  onAnalysis?: (snapshot: LiveSpeechSnapshot) => void;
  onMicLevel?: (level: number) => void;
  onFrequencyBands?: (bands: number[]) => void;
  onError?: (message: string) => void;
  onEnd?: () => void;
}

type SpeechRecognitionCtor = new () => {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<{
    isFinal: boolean;
    0?: { transcript?: string; confidence?: number };
  }>;
}

function getSpeechRecCtor(): SpeechRecognitionCtor | undefined {
  if (typeof window === 'undefined') return undefined;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return win.SpeechRecognition || win.webkitSpeechRecognition;
}

export function isSpeechRecognitionAvailable(): boolean {
  return Boolean(getSpeechRecCtor());
}

export function isIosPwaDictationUnavailable(): boolean {
  return isIosStandaloneMode() && !isSpeechRecognitionAvailable();
}

export function computeSyntheticVoiceBands(
  phase: number,
  energyBoost = 0,
  bandCount = 10
): number[] {
  const clampedBoost = Math.max(0, Math.min(1, Number(energyBoost) || 0));
  const bands: number[] = [];
  for (let i = 0; i < bandCount; i++) {
    const wave = 0.5 + 0.5 * Math.sin(phase + i * 0.72);
    const centerBias = 1 - Math.abs(i - (bandCount - 1) / 2) / (bandCount * 0.75);
    const baseLevel = 0.18 + wave * 0.24 * centerBias;
    const boostLevel = clampedBoost * (0.28 + wave * 0.36) * Math.max(0.45, centerBias);
    bands.push(Math.min(0.98, Math.max(0.14, baseLevel + boostLevel)));
  }
  return bands;
}

class TtsService {
  private synth: SpeechSynthesis | null;
  private voices: SpeechSynthesisVoice[] = [];
  private seqCancelled = false;
  private pendingSpeakTimer: ReturnType<typeof setTimeout> | null = null;
  public isSpeaking = false;

  constructor() {
    this.synth =
      typeof window !== 'undefined' && 'speechSynthesis' in window
        ? window.speechSynthesis
        : null;
    if (this.synth) {
      const load = () => {
        try {
          this.voices = this.synth?.getVoices() || [];
        } catch {
          this.voices = [];
        }
      };
      load();
      if (typeof this.synth.onvoiceschanged !== 'undefined') {
        this.synth.onvoiceschanged = load;
      }
    }
  }

  isSupported(): boolean {
    return Boolean(this.synth);
  }

  private pickVoice(targetLang: string): SpeechSynthesisVoice | null {
    if (!this.voices.length && this.synth) {
      this.voices = this.synth.getVoices() || [];
    }
    const normalized = String(targetLang || 'en-US').toLowerCase().replace('_', '-');
    const baseLang = normalized.slice(0, 2);
    const matchesLocale = (v: SpeechSynthesisVoice) =>
      v.lang.toLowerCase().replace('_', '-') === normalized ||
      v.lang.toLowerCase().replace('_', '-').startsWith(`${normalized}-`);

    if (normalized === 'en-us') {
      const preferredUsNames =
        /(google us english|samantha|ava|aaron|alex|allison|aria|jenny|guy|sara|david|mark|zira|evan|nathan|nicky|susan|tom)/i;
      const usVoices = this.voices.filter(matchesLocale);
      return (
        usVoices.find((v) => preferredUsNames.test(v.name) && v.localService) ||
        usVoices.find((v) => preferredUsNames.test(v.name)) ||
        usVoices.find((v) => v.localService) ||
        usVoices[0] ||
        this.voices.find((v) => v.lang.toLowerCase().startsWith(baseLang) && v.localService) ||
        this.voices.find((v) => v.lang.toLowerCase().startsWith(baseLang)) ||
        null
      );
    }

    return (
      this.voices.find((v) => matchesLocale(v) && v.localService) ||
      this.voices.find(matchesLocale) ||
      this.voices.find((v) => v.lang.toLowerCase().startsWith(baseLang) && v.localService) ||
      this.voices.find((v) => v.lang.toLowerCase().startsWith(baseLang)) ||
      null
    );
  }

  private clearPendingSpeakTimer(): void {
    if (this.pendingSpeakTimer !== null) {
      clearTimeout(this.pendingSpeakTimer);
      this.pendingSpeakTimer = null;
    }
  }

  stop(): void {
    this.seqCancelled = true;
    this.isSpeaking = false;
    this.clearPendingSpeakTimer();
    if (this.synth) {
      try {
        this.synth.cancel();
      } catch {
        // Ignore browser synth cancel quirks
      }
    }
  }

  /** Unlocks/warms iOS WebKit speech synthesis inside a direct user gesture. */
  prewarm(): void {
    if (!this.synth) return;
    try {
      if (this.synth.paused) {
        this.synth.resume();
      }
      if (!this.voices.length) {
        this.voices = this.synth.getVoices() || [];
      }
    } catch {
      // Ignore browser synth quirks
    }
  }

  speak(text: string, { lang = 'en-US', rate = 1.0, onEnd }: SpeakOptions = {}): void {
    const clean = String(text || '').trim();
    if (!clean || !this.synth) {
      onEnd?.();
      return;
    }
    this.seqCancelled = true;
    this.clearPendingSpeakTimer();
    const ios = isIosDevice();
    const wasActive = Boolean(this.synth.speaking || this.synth.pending);
    if (wasActive) {
      try {
        this.synth.cancel();
      } catch {
        // Ignore
      }
    }

    const utt = new SpeechSynthesisUtterance(clean);
    utt.lang = lang;
    utt.rate = Math.min(Math.max(Number(rate) || 1.0, 0.5), 1.8);
    const voice = this.pickVoice(lang);
    if (voice) utt.voice = voice;

    this.isSpeaking = true;
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      this.isSpeaking = false;
      onEnd?.();
    };
    utt.onend = finish;
    utt.onerror = finish;

    const runSpeak = () => {
      this.pendingSpeakTimer = null;
      try {
        if (this.synth?.paused) {
          this.synth.resume();
        }
        this.synth?.speak(utt);
        // iOS WebKit sometimes pauses the synthesis queue after backgrounding/tab switch
        if (ios && this.synth?.paused) {
          this.synth.resume();
        }
      } catch {
        finish();
      }
    };

    // On iOS WebKit, calling speak() synchronously in the same tick as cancel() drops the new utterance.
    if (wasActive && ios) {
      this.pendingSpeakTimer = setTimeout(runSpeak, 60);
    } else {
      runSpeak();
    }
  }

  speakParagraphs(
    paragraphs: string[],
    { startIndex = 0, lang = 'en-US', rate = 1.0, onParagraphStart, onComplete }: ParagraphSpeakOptions = {}
  ): void {
    if (!this.synth || !paragraphs?.length) {
      onComplete?.();
      return;
    }
    const wasActive = Boolean(this.synth.speaking || this.synth.pending);
    this.stop();
    this.seqCancelled = false;

    const speakNext = (idx: number) => {
      if (this.seqCancelled || idx >= paragraphs.length) {
        this.isSpeaking = false;
        if (!this.seqCancelled) onComplete?.();
        return;
      }
      onParagraphStart?.(idx);
      const utt = new SpeechSynthesisUtterance(String(paragraphs[idx] || ''));
      utt.lang = lang;
      utt.rate = Math.min(Math.max(Number(rate) || 1.0, 0.5), 1.8);
      const voice = this.pickVoice(lang);
      if (voice) utt.voice = voice;
      this.isSpeaking = true;
      utt.onend = () => {
        if (!this.seqCancelled) speakNext(idx + 1);
      };
      utt.onerror = () => {
        this.isSpeaking = false;
        if (!this.seqCancelled) onComplete?.();
      };
      try {
        this.synth?.speak(utt);
      } catch {
        this.isSpeaking = false;
        onComplete?.();
      }
    };

    const firstIndex = Math.max(0, startIndex);
    // On iOS WebKit, delay slightly after cancel() so the first queued paragraph is not dropped.
    if (wasActive && isIosDevice()) {
      this.isSpeaking = true;
      this.pendingSpeakTimer = setTimeout(() => {
        this.pendingSpeakTimer = null;
        if (!this.seqCancelled) {
          speakNext(firstIndex);
        }
      }, 40);
    } else {
      speakNext(firstIndex);
    }
  }
}

export const ttsSpeaker = new TtsService();

export class SpeechInputController {
  private recognition: InstanceType<SpeechRecognitionCtor> | null = null;
  private audioCtx: AudioContext | null = null;
  private mediaStream: MediaStream | null = null;
  private rafId: number | null = null;
  private pulseTimer: ReturnType<typeof setInterval> | null = null;
  private pulsePhase = 0;
  private speechEnergyBoost = 0;
  public isListening = false;

  isSpeechApiSupported(): boolean {
    return Boolean(getSpeechRecCtor());
  }

  async start({
    lang = 'en-US',
    existingText = '',
    onTranscript,
    onAnalysis,
    onMicLevel,
    onFrequencyBands,
    onError,
    onEnd,
  }: SpeechInputStartOptions): Promise<void> {
    this.stop();
    const Rec = getSpeechRecCtor();
    if (!Rec) {
      onAnalysis?.({
        finalText: existingText.trim(),
        interimText: '',
        combinedText: existingText.trim(),
        lastConfidence: null,
        confidenceSamples: [],
        averageConfidence: null,
        utteranceCount: 0,
        speechApiSupported: false,
      });
      onError?.('Live speech recognition is not supported in this browser. Type your spoken line below.');
      onEnd?.();
      return;
    }

    const ios = isIosDevice();

    // On iOS Safari, opening getUserMedia before webkitSpeechRecognition steals the
    // single iOS audio capture session and breaks gesture activation for rec.start().
    if (!ios && navigator.mediaDevices?.getUserMedia) {
      try {
        this.mediaStream = await navigator.mediaDevices.getUserMedia({ audio: true });
        const win = window as unknown as {
          AudioContext?: typeof AudioContext;
          webkitAudioContext?: typeof AudioContext;
        };
        const Ctx = win.AudioContext || win.webkitAudioContext;
        if (Ctx) {
          this.audioCtx = new Ctx();
          if (this.audioCtx.state === 'suspended') {
            void this.audioCtx.resume().catch(() => {});
          }
          const src = this.audioCtx.createMediaStreamSource(this.mediaStream);
          const analyser = this.audioCtx.createAnalyser();
          analyser.fftSize = 256;
          src.connect(analyser);
          const buf = new Uint8Array(analyser.frequencyBinCount);
          const bandCount = 10;
          const step = Math.max(1, Math.floor(buf.length / bandCount));
          const pump = () => {
            if (!this.isListening) return;
            analyser.getByteFrequencyData(buf);
            let sum = 0;
            for (let i = 0; i < buf.length; i++) sum += buf[i];
            const level = Math.min(1, sum / buf.length / 90);
            onMicLevel?.(level);
            if (onFrequencyBands) {
              const bands: number[] = [];
              for (let b = 0; b < bandCount; b++) {
                let bSum = 0;
                const start = b * step;
                const end = Math.min(buf.length, start + step);
                for (let j = start; j < end; j++) bSum += buf[j];
                bands.push(Math.min(1, bSum / Math.max(1, end - start) / 140));
              }
              onFrequencyBands(bands);
            }
            this.rafId = requestAnimationFrame(pump);
          };
          this.isListening = true;
          this.rafId = requestAnimationFrame(pump);
        }
      } catch {
        // Proceed with SpeechRecognition even without separate AudioContext meter
      }
    }

    const rec = new Rec();
    rec.lang = lang;
    rec.interimResults = true;
    rec.continuous = !ios;
    this.recognition = rec;
    this.isListening = true;

    // On iOS (or if getUserMedia analyser was unavailable), emit a live speech-reactive waveform pulse
    if ((ios || !this.mediaStream) && (onFrequencyBands || onMicLevel)) {
      this.pulsePhase = 0;
      this.speechEnergyBoost = 0.25;
      this.pulseTimer = setInterval(() => {
        if (!this.isListening) return;
        this.pulsePhase += 0.42;
        this.speechEnergyBoost *= 0.82;
        const bands = computeSyntheticVoiceBands(this.pulsePhase, this.speechEnergyBoost, 10);
        onFrequencyBands?.(bands);
        const avg = bands.reduce((s, b) => s + b, 0) / bands.length;
        onMicLevel?.(avg);
      }, 85);
    }

    let finalPrefix = existingText ? `${existingText.trim()} ` : '';
    const confidenceSamples: number[] = [];
    let lastConfidence: number | null = null;
    let utteranceCount = 0;

    onAnalysis?.({
      finalText: finalPrefix.trim(),
      interimText: '',
      combinedText: finalPrefix.trim(),
      lastConfidence: null,
      confidenceSamples: [],
      averageConfidence: null,
      utteranceCount: 0,
      speechApiSupported: true,
    });

    rec.onresult = (ev) => {
      this.speechEnergyBoost = 1.0;
      let interim = '';
      let finals = '';
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        const res = ev.results[i];
        const txt = res[0]?.transcript || '';
        const rawConfidence = res[0]?.confidence;
        if (res.isFinal) {
          finals += `${txt} `;
          utteranceCount += 1;
          if (typeof rawConfidence === 'number' && Number.isFinite(rawConfidence) && rawConfidence > 0) {
            const clamped = Math.max(0, Math.min(1, rawConfidence));
            confidenceSamples.push(clamped);
            lastConfidence = clamped;
          }
        } else {
          interim += txt;
          if (
            typeof rawConfidence === 'number' &&
            Number.isFinite(rawConfidence) &&
            rawConfidence > 0 &&
            lastConfidence === null
          ) {
            lastConfidence = Math.max(0, Math.min(1, rawConfidence));
          }
        }
      }
      if (finals) finalPrefix += finals;
      const combinedText = (finalPrefix + interim).trim();
      const averageConfidence =
        confidenceSamples.length > 0
          ? confidenceSamples.reduce((sum, c) => sum + c, 0) / confidenceSamples.length
          : lastConfidence;

      onTranscript?.(combinedText);
      onAnalysis?.({
        finalText: finalPrefix.trim(),
        interimText: interim.trim(),
        combinedText,
        lastConfidence,
        confidenceSamples: [...confidenceSamples],
        averageConfidence,
        utteranceCount,
        speechApiSupported: true,
      });
    };

    rec.onerror = (ev) => {
      const code = ev?.error || 'unknown';
      if (code === 'not-allowed' || code === 'service-not-allowed') {
        onError?.('Microphone permission denied. Allow mic access in browser settings or type your line directly.');
      } else if (code !== 'aborted' && code !== 'no-speech') {
        onError?.(`Voice recognition notice (${code}). You can edit the transcript manually.`);
      }
    };

    rec.onend = () => {
      this.stop();
      onEnd?.();
    };

    try {
      rec.start();
    } catch (err) {
      this.stop();
      const msg = err instanceof Error ? err.message : 'error';
      onError?.(`Could not start microphone (${msg}).`);
      onEnd?.();
    }
  }

  stop(): void {
    this.isListening = false;
    this.speechEnergyBoost = 0;
    if (this.pulseTimer !== null) {
      clearInterval(this.pulseTimer);
      this.pulseTimer = null;
    }
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.recognition) {
      try {
        this.recognition.onend = null;
        this.recognition.stop();
      } catch {
        // Ignore
      }
      this.recognition = null;
    }
    if (this.mediaStream) {
      this.mediaStream.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {
          // Ignore
        }
      });
      this.mediaStream = null;
    }
    if (this.audioCtx) {
      try {
        void this.audioCtx.close();
      } catch {
        // Ignore
      }
      this.audioCtx = null;
    }
  }
}
