import type { ClassroomPresenceUser, TutorMemberRole } from '../types/tutor';

export interface AudioSpeakingDelta {
  uid: string;
  muted: boolean;
  speaking: boolean;
}

export type AgoraSpeechEncoderPreset = 'speech_standard' | 'speech_low_quality';

/**
 * Decide whether the local Agora microphone track should be actively published.
 * Muted listeners never publish upstream audio tracks, preventing O(N) wasted SFU
 * streams and mixer congestion in large classrooms (10–30+ students).
 */
export function shouldPublishMicTrack(params: {
  canSpeak: boolean;
  muted: boolean;
  isPublished: boolean;
}): 'PUBLISH' | 'UNPUBLISH' | 'NOOP' {
  const wantsPublished = params.canSpeak && !params.muted;
  if (wantsPublished && !params.isPublished) return 'PUBLISH';
  if (!wantsPublished && params.isPublished) return 'UNPUBLISH';
  return 'NOOP';
}

/**
 * Pick an adaptive Agora audio encoder profile: tutors/small rooms get standard
 * clarity, while crowded multi-speaker student streams use low-bitrate speech to
 * preserve stability and bandwidth on mobile connections.
 */
export function getAgoraEncoderConfig(
  isManager: boolean,
  participantCount: number,
): AgoraSpeechEncoderPreset {
  if (isManager || participantCount <= 6) {
    return 'speech_standard';
  }
  return 'speech_low_quality';
}

function isManager(role: TutorMemberRole): boolean {
  return role === 'TUTOR' || role === 'CO_HOST';
}

function presenceSortRank(u: ClassroomPresenceUser): number {
  if (u.speaking && !u.muted) return 0;
  if (isManager(u.role)) return 1;
  if (u.handRaised) return 2;
  if (u.canSpeak) return 3;
  return 4;
}

/**
 * Sort classroom participants so tutors and students immediately spot active
 * speakers, hosts, raised-hand queue (FIFO), and on-stage speakers without
 * scrolling through 20+ muted listeners.
 */
export function sortClassroomPresence(
  users: readonly ClassroomPresenceUser[],
  currentUid?: string,
): ClassroomPresenceUser[] {
  return [...users].sort((a, b) => {
    const rankDiff = presenceSortRank(a) - presenceSortRank(b);
    if (rankDiff !== 0) return rankDiff;
    if (a.handRaised && b.handRaised) {
      const timeDiff = (a.handRaisedAtMs || 0) - (b.handRaisedAtMs || 0);
      if (timeDiff !== 0) return timeDiff;
    }
    if (currentUid) {
      if (a.uid === currentUid && b.uid !== currentUid) return -1;
      if (b.uid === currentUid && a.uid !== currentUid) return 1;
    }
    return a.displayName.localeCompare(b.displayName, undefined, { sensitivity: 'base' });
  });
}

/** Filter classroom participants by display name or role keyword (case-insensitive). */
export function filterClassroomPresence(
  users: readonly ClassroomPresenceUser[],
  query: string,
): ClassroomPresenceUser[] {
  const clean = query.trim().toLowerCase();
  if (!clean) return [...users];
  return users.filter(
    (u) =>
      u.displayName.toLowerCase().includes(clean) ||
      u.role.toLowerCase().includes(clean),
  );
}

/**
 * Apply a compact `audio:speaking` delta without replacing the whole presence array
 * reference when nothing changed, keeping React renders fast in large classes.
 */
export function mergeAudioSpeakingDelta(
  prev: ClassroomPresenceUser[],
  delta: AudioSpeakingDelta,
): ClassroomPresenceUser[] {
  const idx = prev.findIndex((u) => u.uid === delta.uid);
  if (idx === -1) return prev;
  const target = prev[idx];
  const nextMuted = Boolean(delta.muted);
  const nextSpeaking = !nextMuted && Boolean(delta.speaking);
  if (target.muted === nextMuted && target.speaking === nextSpeaking) {
    return prev;
  }
  const next = prev.slice();
  next[idx] = { ...target, muted: nextMuted, speaking: nextSpeaking };
  return next;
}

/** Extract the top currently speaking users for the compact live stage header strip. */
export function getActiveSpeakers(
  users: readonly ClassroomPresenceUser[],
  maxCount = 3,
): { visible: ClassroomPresenceUser[]; overflowCount: number } {
  const speaking = users.filter((u) => u.speaking && !u.muted);
  const cap = Math.max(1, maxCount);
  if (speaking.length <= cap) {
    return { visible: speaking, overflowCount: 0 };
  }
  return {
    visible: speaking.slice(0, cap),
    overflowCount: speaking.length - cap,
  };
}

/** Compute bounded exponential backoff delay for WebSocket reconnects. */
export function computeWsReconnectDelayMs(
  attempt: number,
  jitterFactor = 0,
): number {
  const base = Math.min(5000, 650 * Math.pow(1.45, Math.max(0, attempt)));
  const clampedJitter = Math.max(0, Math.min(1, jitterFactor));
  return Math.round(base + clampedJitter * 350);
}

/** Check whether an incoming chat message should increment the mobile unread badge. */
export function shouldIncrementUnreadChat(params: {
  senderUid: string;
  currentUid: string;
  isDesktopLayout: boolean;
  mobileTab: 'BOARD' | 'NOTES' | 'PEOPLE' | 'CHAT';
}): boolean {
  if (params.isDesktopLayout) return false;
  if (params.mobileTab === 'CHAT') return false;
  if (params.senderUid === params.currentUid) return false;
  return true;
}

/** Extract up to 2 uppercase initials for a compact presence avatar circle. */
export function getInitials(name: string): string {
  const clean = String(name || '').trim();
  if (!clean) return '?';
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length === 1) {
    return Array.from(parts[0]).slice(0, 2).join('').toUpperCase();
  }
  const first = Array.from(parts[0])[0] || '';
  const last = Array.from(parts[parts.length - 1])[0] || '';
  return `${first}${last}`.toUpperCase();
}
