import type { CefrLevel, QuizQuestion, SlideAccent, SlideLayout } from '../types';

export type TutorLanguageMode = 'EN' | 'AR' | 'BILINGUAL';
export type TutorMemberRole = 'TUTOR' | 'CO_HOST' | 'STUDENT';
export type TutorEnrollmentStatus = 'PENDING' | 'APPROVED' | 'DECLINED' | 'REMOVED';
export type TutorContentStatus = 'DRAFT' | 'PUBLISHED';
export type TutorSessionStatus = 'ACTIVE' | 'ENDED';

export interface TutorJoinCodePreview {
  joinCode: string;
  chamberId: string;
  ownerUid: string;
  title: string;
  cefrLevel: CefrLevel | string;
  languageMode: TutorLanguageMode;
  tutorName: string;
  createdAtMs?: number;
}

export interface TutorChamber {
  id: string;
  ownerUid: string;
  ownerName: string;
  title: string;
  description: string;
  cefrLevel: CefrLevel | string;
  languageMode: TutorLanguageMode;
  scheduleNote: string;
  joinCode: string;
  activeSessionId: string;
  activeSessionTitle: string;
  studentWriteDefault: boolean;
  memberCount: number;
  createdAtMs?: number;
  updatedAtMs?: number;
}

export interface TutorMembershipPointer {
  chamberId: string;
  title: string;
  tutorName: string;
  cefrLevel: CefrLevel | string;
  languageMode: TutorLanguageMode;
  joinCode: string;
  role: TutorMemberRole;
  status: TutorEnrollmentStatus;
  createdAtMs?: number;
  updatedAtMs?: number;
}

export interface TutorEnrollment {
  chamberId: string;
  memberUid: string;
  displayName: string;
  role: TutorMemberRole;
  status: TutorEnrollmentStatus;
  note: string;
  completedLessonIds: string[];
  joinedAtMs: number;
  createdAtMs?: number;
  updatedAtMs?: number;
}

export interface TutorVocabItem {
  term: string;
  meaningAr: string;
  example?: string;
}

export interface TutorLesson {
  id: string;
  chamberId: string;
  authorUid: string;
  title: string;
  summary: string;
  bodyEn: string;
  bodyAr: string;
  vocab: TutorVocabItem[];
  resourceUrl: string;
  boardSnapshotJson: string;
  status: TutorContentStatus;
  orderIndex: number;
  createdAtMs?: number;
  updatedAtMs?: number;
}

export interface TutorQuiz {
  id: string;
  chamberId: string;
  authorUid: string;
  title: string;
  topic: string;
  cefrLevel: CefrLevel | string;
  language: 'EN' | 'AR';
  dueDateKey: string;
  maxAttempts: number;
  linkedLessonId: string;
  status: TutorContentStatus;
  shareStudentAnswers?: boolean;
  questions: QuizQuestion[];
  createdAtMs?: number;
  updatedAtMs?: number;
}

export interface TutorQuizSubmission {
  id: string;
  chamberId: string;
  quizId: string;
  quizTitle: string;
  studentUid: string;
  studentName: string;
  attemptNumber: number;
  score: number;
  correctCount: number;
  totalQuestions: number;
  accuracyPct: number;
  answers: Array<string | number | number[]>;
  submittedAtMs: number;
  createdAtMs?: number;
}

export interface TutorLiveSession {
  id: string;
  chamberId: string;
  hostUid: string;
  hostName: string;
  title: string;
  status: TutorSessionStatus;
  sharedNotes: string;
  boardSnapshotJson: string;
  boardVisible?: boolean;
  playlistItems?: ClassroomPlaylistItem[];
  spotlightItemId?: string;
  studentCanWrite: boolean;
  openMic: boolean;
  activeQuizId: string;
  attendeeNames: string[];
  startedAtMs: number;
  endedAtMs: number;
  afterClassSummary?: string;
  homeworkItems?: TutorHomeworkItem[];
  createdAtMs?: number;
}

export type TutorHomeworkKind =
  | 'LESSON'
  | 'QUIZ'
  | 'ROLEPLAY'
  | 'GAME'
  | 'UNKNOWN_WORDS'
  | 'PRACTICE';

export interface TutorHomeworkItem {
  id: string;
  kind: TutorHomeworkKind;
  title: string;
  refId: string;
  instructions: string;
  dueDateKey: string;
}

export interface AfterClassRecapDraft {
  summaryEn: string;
  summaryAr: string;
  keyTakeaways: string[];
  homeworkItems: TutorHomeworkItem[];
}

export type BoardTool =
  | 'pen'
  | 'highlighter'
  | 'eraser'
  | 'line'
  | 'arrow'
  | 'rect'
  | 'ellipse'
  | 'text'
  | 'laser';

export interface BoardLessonCard {
  title: string;
  subtitle?: string;
  body?: string;
}

export interface BoardPage {
  id: string;
  label?: string;
  /** Optional compressed JPEG/PNG/WebP data URL capped for zero-cost real-time sync */
  backgroundImageUrl?: string;
  /** Optional lesson card rendered on the slide background */
  lessonCard?: BoardLessonCard;
}

export interface LaserPointerState {
  uid: string;
  authorName: string;
  color: string;
  pageId: string;
  x: number;
  y: number;
  updatedAtMs: number;
}

export interface BoardStroke {
  id: string;
  authorUid: string;
  authorName: string;
  tool: BoardTool;
  color: string;
  width: number;
  /** Flat virtual coordinates in 1200x700 canvas space:
   *  freehand: [x0, y0, x1, y1, ...], shapes: [x1, y1, x2, y2], text: [x, y] */
  points: number[];
  /** Text string when tool === 'text' */
  text?: string;
  /** Page ID for multi-page whiteboards (defaults to 'page_1') */
  pageId?: string;
  createdAtMs: number;
}

export interface ClassroomPresenceUser {
  uid: string;
  displayName: string;
  role: TutorMemberRole;
  handRaised: boolean;
  handRaisedAtMs: number;
  canSpeak: boolean;
  canWrite?: boolean;
  muted: boolean;
  speaking: boolean;
}

export interface ClassroomChatEntry {
  id: string;
  senderUid: string;
  senderName: string;
  senderRole: TutorMemberRole;
  text: string;
  createdAtMs: number;
}

export interface ClassroomPollOption {
  id: string;
  label: string;
}

export interface ClassroomPoll {
  id: string;
  question: string;
  options: ClassroomPollOption[];
  /** Map of voterUid -> primary/single optionId (kept for backward compatibility) */
  votes: Record<string, string>;
  /** Maximum number of options each student may choose (defaults to 1) */
  maxSelections?: number;
  /** Map of voterUid -> selected optionIds when maxSelections > 1 */
  multiVotes?: Record<string, string[]>;
  closed: boolean;
  createdByUid: string;
  createdAtMs: number;
}

export interface ClassroomTimer {
  id: string;
  label: string;
  durationSec: number;
  /** Epoch ms when timer hits 0 while running; 0 when paused */
  endsAtMs: number;
  /** Remaining ms captured at pause time when paused */
  remainingMs: number;
  paused: boolean;
  startedByName: string;
  updatedAtMs: number;
}

export interface ClassroomReaction {
  id: string;
  emoji: string;
  senderUid: string;
  senderName: string;
  createdAtMs: number;
}

export interface TutorRoleplayRole {
  id: string;
  name: string;
  description?: string;
}

export interface TutorRoleplayLine {
  roleId: string;
  text: string;
  hint?: string;
}

export type TutorStudentRecordStatus = 'NEW' | 'ON_TRACK' | 'STAR' | 'NEEDS_SUPPORT';

export interface TutorRoleplayAssignmentEntry {
  roleplayId: string;
  roleplayTitle: string;
  roleId: string;
  roleName: string;
  assignedAtMs: number;
}

export interface TutorStudentRecord {
  id: string;
  chamberId: string;
  tutorUid: string;
  studentUid: string;
  studentName: string;
  tutorNotes: string;
  statusTag: TutorStudentRecordStatus;
  attendanceCount: number;
  completedLessonIds: string[];
  quizAttemptsCount: number;
  avgQuizAccuracyPct: number | null;
  bestQuizAccuracyPct: number | null;
  assignedRoleplayRoles: TutorRoleplayAssignmentEntry[];
  lastSessionAtMs: number;
  createdAtMs?: number;
  updatedAtMs?: number;
}

export interface TutorRoleplay {
  id: string;
  chamberId: string;
  authorUid: string;
  title: string;
  goal: string;
  language: TutorLanguageMode;
  roles: TutorRoleplayRole[];
  lines: TutorRoleplayLine[];
  plotTwists: string[];
  /** Map of roleId -> studentUid for saved registered-student role assignments */
  assignedStudents?: Record<string, string>;
  status: TutorContentStatus;
  createdAtMs?: number;
  updatedAtMs?: number;
}

export interface ClassroomQuizTurnEntry {
  uid: string;
  displayName: string;
}

export interface ClassroomQuizStudentResponse {
  displayName: string;
  selectedIndices: number[];
  submittedAtMs: number;
}

export type ClassroomPlaylistItemKind =
  | 'TRANSCRIPT'
  | 'QUIZ'
  | 'SPEAKING'
  | 'NOTE'
  | 'ROLEPLAY'
  | 'GAME'
  | 'SLIDES'
  | 'MEDIA';

export type ClassroomSpeakingAccess = 'APPROVED_ONLY' | 'OPEN';

export type ClassroomPlaylistAttachmentType =
  | 'SLIDES'
  | 'PDF'
  | 'AUDIO'
  | 'VIDEO'
  | 'IMAGE'
  | 'DOC'
  | 'LINK'
  | 'FILE';

export interface ClassroomPlaylistAttachment {
  label: string;
  url: string;
  type?: ClassroomPlaylistAttachmentType;
}

export interface ClassroomPlaylistSlide {
  title?: string;
  subtitle?: string;
  body?: string;
  bullets?: string[];
  arabicNote?: string;
  imageUrl?: string;
  imageCaption?: string;
  /** Tutor-only speaker notes (hidden from students) */
  notes?: string;
  layout?: SlideLayout;
  accent?: SlideAccent;
  emoji?: string;
}

export interface TutorPlaylistPreset {
  id: string;
  chamberId: string;
  authorUid: string;
  title: string;
  /** Optional lesson assignment so playlists stay organized and appear on that lesson */
  linkedLessonId?: string;
  items: ClassroomPlaylistItem[];
  createdAtMs: number;
  updatedAtMs: number;
}

export type ClassroomPlaylistStepTag =
  | 'WARMUP'
  | 'LEARN'
  | 'VOCAB'
  | 'PRACTICE'
  | 'QUIZ'
  | 'RECAP';

export interface ClassroomPlaylistItem {
  id: string;
  kind: ClassroomPlaylistItemKind;
  title: string;
  /** Transcript body, note text, or speaking prompt instructions */
  body?: string;
  /** Optional speaker label on transcript entries (e.g. "Tutor", "Narrator") */
  speaker?: string;
  /** Optional reference to an existing quiz, roleplay, or game pack */
  refId?: string;
  /** Optional linked TutorLesson ID tying this playlist step to a lesson */
  lessonId?: string;
  /** Optional instructional phase tag for guided session progress */
  stepTag?: ClassroomPlaylistStepTag;
  /** Optional inline image URL (https/http or relative /asset path) */
  imageUrl?: string;
  /** Optional caption shown beneath the image */
  mediaCaption?: string;
  /** Optional links to slides, PDFs, audio, video, docs, or other files */
  attachments?: ClassroomPlaylistAttachment[];
  /** Optional inline slide deck cards navigable inside the playlist */
  slides?: ClassroomPlaylistSlide[];
  /** Controls whether students can see this item in the playlist */
  visibleToStudents: boolean;
  /** Controls speaking gate on SPEAKING items */
  speakingAccess?: ClassroomSpeakingAccess;
  order: number;
  createdByUid: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export type UnknownWordStatus = 'UNKNOWN' | 'LEARNING' | 'MASTERED';

export interface UnknownWordEntry {
  id: string;
  word: string;
  arabic: string;
  phonetic?: string;
  partOfSpeech?: string;
  levelLabel?: string;
  topic?: string;
  contextSnippet?: string;
  sourceSessionTitle?: string;
  status: UnknownWordStatus;
  savedAtMs: number;
  updatedAtMs: number;
}

export interface ClassroomQuizState {
  quizId: string;
  title: string;
  language: 'EN' | 'AR';
  questionIndex: number;
  totalQuestions: number;
  queue: ClassroomQuizTurnEntry[];
  activeTurnUid: string;
  turnStartedAtMs: number;
  revealed: boolean;
  /** Only when true can non-manager students see what other students answered */
  shareStudentAnswers?: boolean;
  /** Map of studentUid -> selected option indices for the current question */
  responses?: Record<string, ClassroomQuizStudentResponse>;
  /** Max selectable options for the active question (defaults to 1) */
  currentMaxSelections?: number;
  status: 'ACTIVE' | 'ENDED';
}

export interface ClassroomRoleplayQueueEntry {
  id: string;
  uid: string;
  displayName: string;
  roleId: string;
}

export type ClassroomRoleplayStatus = 'LOBBY' | 'ACTIVE' | 'PAUSED' | 'ENDED';

export interface ClassroomRoleplayState {
  roleplayId: string;
  title: string;
  goal: string;
  language: TutorLanguageMode;
  roles: TutorRoleplayRole[];
  lines: TutorRoleplayLine[];
  plotTwists: string[];
  /** Map of roleId -> assigned student uid */
  assignments: Record<string, string>;
  activeLineIndex: number;
  activeTwist: string;
  turnQueue: ClassroomRoleplayQueueEntry[];
  activeTurnUid: string;
  status: ClassroomRoleplayStatus;
  updatedAtMs: number;
}

export type ClassroomGameStatus = 'LOBBY' | 'ACTIVE' | 'ENDED';

export interface ClassroomGamePlayerState {
  uid: string;
  displayName: string;
  score: number;
  streak: number;
  bestStreak: number;
  correctCount: number;
  attemptCount: number;
  progress: number;
  totalSteps: number;
  finished: boolean;
  finishedAtMs?: number;
  updatedAtMs: number;
}

export interface ClassroomGameState {
  gameId: string;
  title: string;
  gameKind: TutorGameKind;
  language: TutorLanguageMode;
  pairs: TutorGamePair[];
  timeLimitSec: number;
  seed: number;
  status: ClassroomGameStatus;
  startedAtMs: number;
  endsAtMs: number;
  hostUid: string;
  players: Record<string, ClassroomGamePlayerState>;
  updatedAtMs: number;
}

export interface ClassroomSnapshot {
  chamberId: string;
  sessionId: string;
  sharedNotes: string;
  strokes: BoardStroke[];
  pages?: BoardPage[];
  activePageId?: string;
  boardVisible?: boolean;
  playlistItems?: ClassroomPlaylistItem[];
  spotlightItemId?: string;
  studentCanWrite: boolean;
  openMic: boolean;
  activeQuizId: string;
  liveQuiz?: ClassroomQuizState | null;
  liveRoleplay?: ClassroomRoleplayState | null;
  liveGame?: ClassroomGameState | null;
  activePoll?: ClassroomPoll | null;
  timer?: ClassroomTimer | null;
  raisedHands: Record<string, { displayName: string; atMs: number }>;
  allowedSpeakers: string[];
  allowedWriters?: string[];
  chat: ClassroomChatEntry[];
  updatedAtMs: number;
}

export type TutorGameKind =
  | 'VOCAB_MATCH'
  | 'WORD_SCRAMBLE'
  | 'SPEED_BLITZ'
  | 'MISSING_WORD';

export interface TutorGamePair {
  term: string;
  clue: string;
  example?: string;
}

export interface TutorGamePack {
  id: string;
  chamberId: string;
  authorUid: string;
  title: string;
  gameKind: TutorGameKind;
  language: TutorLanguageMode;
  linkedLessonId: string;
  pairs: TutorGamePair[];
  timeLimitSec: number;
  status: TutorContentStatus;
  createdAtMs?: number;
  updatedAtMs?: number;
}

export interface TutorGameScore {
  id: string;
  chamberId: string;
  gameId: string;
  gameTitle: string;
  gameKind: TutorGameKind;
  studentUid: string;
  studentName: string;
  score: number;
  bestStreak: number;
  accuracyPct: number;
  timeTakenSec: number;
  playedAtMs: number;
  createdAtMs?: number;
}

export type AudioQualityLevel = 'GOOD' | 'FAIR' | 'POOR' | 'UNKNOWN';

export interface AudioDiagnosticsSnapshot {
  uplink: number;
  downlink: number;
  rttMs: number;
  sendKbps: number;
  recvKbps: number;
  quality: AudioQualityLevel;
}

export interface LiveSessionRecapPayload {
  sessionId: string;
  title: string;
  startedAtMs: number;
  endedAtMs: number;
  sharedNotes: string;
  boardStrokeCount: number;
  attendeeNames: string[];
  updatedStudentCount: number;
  updatedStudentNames: string[];
  afterClassSummary?: string;
  homeworkItems?: TutorHomeworkItem[];
  isStudentView?: boolean;
}

export interface TutorStarterPackDraft {
  lesson: {
    title: string;
    summary: string;
    bodyEn: string;
    bodyAr: string;
    vocab: TutorVocabItem[];
  };
  quiz: {
    title: string;
    topic: string;
    cefrLevel: CefrLevel | string;
    language: 'EN' | 'AR';
    questions: QuizQuestion[];
  };
  game: {
    title: string;
    gameKind: TutorGameKind;
    language: TutorLanguageMode;
    pairs: TutorGamePair[];
    timeLimitSec: number;
  };
}



