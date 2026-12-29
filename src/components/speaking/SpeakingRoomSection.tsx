import React from 'react';
import { LocalSpeakingRoom } from '../../services/nearbySync';
import { CEFR_LEVELS } from '../../utils/constants';
import {
  CATEGORY_LABELS,
  CATEGORY_LABELS_AR,
  SPEAKING_GOAL_OPTIONS,
  SpeakingChallenge,
  SpeakingChallengeCategory,
  SpeakingTurnEvaluation,
  TargetWordValidation,
  getSpeakingMilestoneTier,
} from '../../utils/speakingCompetition';
import {
  HOST_EXTEND_TURN_STEP_SEC,
  buildSpeakingStreakTip,
  buildSpeakingWordHighlights,
} from '../../utils/speakingCoaching';
import { ttsSpeaker } from '../../services/speechMedia';
import { filterActiveCloudRooms, formatRoomErrorMessage } from '../../utils/roomAccess';
import { resolveTextDirection } from '../../utils/gameLogic';
import { CefrBadge } from '../CefrBadge';
import { HostRoomControlDrawer } from '../HostRoomControlDrawer';
import { SpeakingTargetWordGrid } from './SpeakingTargetWordGrid';
import { SpeakingWaveformMeter } from './SpeakingWaveformMeter';

export interface SpeakingRoomSectionProps {
  isArabic: boolean;
  speakingRoom: LocalSpeakingRoom | null;
  speakingRoomMode: 'LOCAL' | 'CLOUD';
  currentUid: string;
  roomModeChoice: 'LOCAL' | 'CLOUD';
  cefrFilter: string;
  categoryFilter: string;
  creatingRoom: boolean;
  joiningRoom: boolean;
  bridgingCloud: boolean;
  signingInCloud: boolean;
  pinInput: string;
  cloudSpeakingRooms: LocalSpeakingRoom[];
  roomChallenge: SpeakingChallenge;
  showArabicCue: boolean;
  roomSelectedWords: string[];
  roomValidationByWord: Map<string, TargetWordValidation>;
  milestoneGoal: number;
  listening: boolean;
  micBands: number[];
  roomTranscript: string;
  roomLiveAnalysis: {
    pronunciationAccuracyPct: number;
    matchedCount: number;
    selectedWords: string[];
    wpm: number;
    wordCount?: number;
    projectedScore: number;
    liveCoachCue: string;
    wordValidations?: TargetWordValidation[];
  };
  roomLastEval: SpeakingTurnEvaluation | null;
  roomPlayersSorted: Array<LocalSpeakingRoom['players'][string]>;
  cloudPromptAction: 'HOST' | 'JOIN' | 'BRIDGE' | null;
  roomTimeLeftSec?: number;
  roomTimerRunning?: boolean;
  pronunciationStreak?: number;
  dailyStreakDays?: number;
  onToggleRoomTimer?: () => void;
  onExtendRoomTimer?: () => void;
  onSetRoomModeChoice: (mode: 'LOCAL' | 'CLOUD') => void;
  onSetCefrFilter: (val: string) => void;
  onSetCategoryFilter: (val: string) => void;
  onSetPinInput: (val: string) => void;
  onSetMilestoneGoal: (goal: number) => void;
  onSetRoomTranscript: (val: string) => void;
  onSetSigningInCloud: (busy: boolean) => void;
  onSetCloudPromptAction: (action: 'HOST' | 'JOIN' | 'BRIDGE' | null) => void;
  onCreateSpeakingRoom: () => Promise<void>;
  onCreateRoomInMode: (mode: 'LOCAL' | 'CLOUD') => Promise<void>;
  onJoinSpeakingRoom: (e: React.FormEvent) => Promise<void>;
  onJoinRoomByCode: (code: string, preferredMode: 'AUTO' | 'CLOUD') => Promise<void>;
  onConnectCloud: (bypassOfflinePrompt?: boolean) => Promise<void>;
  onNextRoundTopic: () => Promise<void>;
  onLeaveRoom: () => Promise<void>;
  onSyncNow: () => void;
  onToggleLock: () => void;
  onKickPlayer: (uid: string, nickname: string) => void;
  onToggleTargetWord: (word: string) => void;
  onToggleMic: () => void;
  onSubmitRoomTurn: () => Promise<void>;
  onOpenMilestoneCelebration: () => void;
  onSignInWithGoogle: (stayOnPage: boolean) => Promise<unknown>;
  onPlayClick: () => void;
  onToast: (msg: string, kind?: 'info' | 'badge' | 'error') => void;
}

const GOAL_TIER_LABELS_EN: Record<number, string> = {
  3: '3 · Bronze',
  5: '5 · Silver',
  8: '8 · Gold',
};

const GOAL_TIER_LABELS_AR: Record<number, string> = {
  3: '3 · برونزي',
  5: '5 · فضي',
  8: '8 · ذهبي',
};

export const SpeakingRoomSection: React.FC<SpeakingRoomSectionProps> = ({
  isArabic,
  speakingRoom,
  speakingRoomMode,
  currentUid,
  roomModeChoice,
  cefrFilter,
  categoryFilter,
  creatingRoom,
  joiningRoom,
  bridgingCloud,
  signingInCloud,
  pinInput,
  cloudSpeakingRooms,
  roomChallenge,
  showArabicCue,
  roomSelectedWords,
  roomValidationByWord,
  milestoneGoal,
  listening,
  micBands,
  roomTranscript,
  roomLiveAnalysis,
  roomLastEval,
  roomPlayersSorted,
  cloudPromptAction,
  roomTimeLeftSec,
  roomTimerRunning = false,
  pronunciationStreak = 0,
  dailyStreakDays = 0,
  onToggleRoomTimer,
  onExtendRoomTimer,
  onSetRoomModeChoice,
  onSetCefrFilter,
  onSetCategoryFilter,
  onSetPinInput,
  onSetMilestoneGoal,
  onSetRoomTranscript,
  onSetSigningInCloud,
  onSetCloudPromptAction,
  onCreateSpeakingRoom,
  onCreateRoomInMode,
  onJoinSpeakingRoom,
  onJoinRoomByCode,
  onConnectCloud,
  onNextRoundTopic,
  onLeaveRoom,
  onSyncNow,
  onToggleLock,
  onKickPlayer,
  onToggleTargetWord,
  onToggleMic,
  onSubmitRoomTurn,
  onOpenMilestoneCelebration,
  onSignInWithGoogle,
  onPlayClick,
  onToast,
}) => {
  const tr = (en: string, ar: string) => (isArabic ? ar : en);
  const categoryLabel = (cat: SpeakingChallengeCategory | 'ALL') =>
    isArabic ? CATEGORY_LABELS_AR[cat] || CATEGORY_LABELS[cat] : CATEGORY_LABELS[cat];
  const tierLabel = (goalOpt: number) =>
    isArabic
      ? GOAL_TIER_LABELS_AR[goalOpt] || `${goalOpt} كلمات`
      : GOAL_TIER_LABELS_EN[goalOpt] || `${goalOpt} Words`;

  return (
    <div className="stack-md" dir={isArabic ? 'rtl' : 'ltr'}>
      {!speakingRoom ? (
        <div className="grid-2">
          <section className="card card-soft-primary stack-sm">
            <h2 className={`card-title ${isArabic ? 'arabic-text' : ''}`} style={{ margin: 0 }}>
              {tr('Host a Live Speaking Room', 'استضافة غرفة محادثة مباشرة')}
            </h2>
            <p className={`small muted ${isArabic ? 'arabic-text' : ''}`} style={{ margin: 0 }}>
              {tr(
                'Generate a 6-character PIN so friends in nearby tabs or across cloud devices can speak on the same rolled scenario and compare live scores.',
                'أنشئ رمز PIN من 6 أحرف ليشارك الأصدقاء من التبويبات القريبة أو الأجهزة السحابية في نفس السيناريو ومقارنة النتائج مباشرة.'
              )}
            </p>
            <div className="row-wrap" style={{ gap: 6 }}>
              <button
                type="button"
                className={`chip ${roomModeChoice === 'LOCAL' ? 'selected' : ''} ${isArabic ? 'arabic-text' : ''}`}
                onClick={() => onSetRoomModeChoice('LOCAL')}
              >
                {tr('📡 Local Cross-Tab', '📡 محلي بين التبويبات')}
              </button>
              <button
                type="button"
                className={`chip ${roomModeChoice === 'CLOUD' ? 'selected' : ''} ${isArabic ? 'arabic-text' : ''}`}
                onClick={() => onSetRoomModeChoice('CLOUD')}
              >
                {tr('☁️ Cloud Cross-Device', '☁️ سحابي بين الأجهزة')}
              </button>
            </div>
            <div className="select-row">
              <select
                className="field"
                aria-label={tr('Room CEFR filter', 'مستوى CEFR للغرفة')}
                value={cefrFilter}
                onChange={(e) => onSetCefrFilter(e.target.value)}
              >
                <option value="ALL">{tr('All CEFR Levels', 'كل مستويات CEFR')}</option>
                {CEFR_LEVELS.map((lvl) => (
                  <option key={lvl} value={lvl}>
                    {tr(`Level ${lvl}`, `المستوى ${lvl}`)}
                  </option>
                ))}
              </select>
              <select
                className="field"
                aria-label={tr('Room topic category', 'فئة موضوع الغرفة')}
                value={categoryFilter}
                onChange={(e) => onSetCategoryFilter(e.target.value)}
              >
                {(Object.keys(CATEGORY_LABELS) as Array<SpeakingChallengeCategory | 'ALL'>).map(
                  (cat) => (
                    <option key={cat} value={cat}>
                      {categoryLabel(cat)}
                    </option>
                  )
                )}
              </select>
            </div>
            <button
              type="button"
              className={`btn btn-primary ${isArabic ? 'arabic-text' : ''}`}
              disabled={creatingRoom}
              onClick={() => void onCreateSpeakingRoom()}
              data-testid="create-speaking-room-btn"
            >
              {creatingRoom
                ? tr('Creating Room...', 'جارٍ إنشاء الغرفة...')
                : roomModeChoice === 'CLOUD'
                ? tr('☁️ Create Cloud Room PIN', '☁️ إنشاء رمز غرفة سحابية')
                : tr('🎙️ Create Local Room PIN', '🎙️ إنشاء رمز غرفة محلية')}
            </button>
          </section>

          <form onSubmit={(e) => void onJoinSpeakingRoom(e)} className="card stack-sm">
            <h2 className={`card-title ${isArabic ? 'arabic-text' : ''}`} style={{ margin: 0 }}>
              {tr('Join by Room PIN', 'الانضمام عبر رمز الغرفة')}
            </h2>
            <p className={`small muted ${isArabic ? 'arabic-text' : ''}`} style={{ margin: 0 }}>
              {tr(
                "Enter the host's 6-character PIN to compete from another browser tab or cloud account.",
                'أدخل رمز الغرفة المكوّن من 6 أحرف للمنافسة من تبويب آخر أو حساب سحابي.'
              )}
            </p>
            <input
              type="text"
              dir="ltr"
              className="field mono"
              value={pinInput}
              onChange={(e) =>
                onSetPinInput(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6))
              }
              placeholder={tr('ENTER 6-CHAR PIN', 'أدخل رمز PIN من 6 أحرف')}
              maxLength={6}
              style={{ letterSpacing: '0.12em', fontWeight: 800 }}
            />
            <button
              type="submit"
              className={`btn btn-mint ${isArabic ? 'arabic-text' : ''}`}
              disabled={joiningRoom}
            >
              {joiningRoom
                ? tr('Joining...', 'جارٍ الانضمام...')
                : tr('Join Speaking Room →', 'انضم إلى غرفة المحادثة ←')}
            </button>

            {(() => {
              const discoverableSpeaking = filterActiveCloudRooms(cloudSpeakingRooms, ['FINISHED']);
              if (discoverableSpeaking.length === 0) return null;
              return (
                <div className="stack-xs" data-testid="speaking-open-rooms-list" style={{ marginTop: 4 }}>
                  <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`} style={{ fontWeight: 700 }}>
                    {tr(
                      `🟢 Open Cloud Speaking Rooms (${discoverableSpeaking.length}):`,
                      `🟢 غرف المحادثة السحابية المفتوحة (${discoverableSpeaking.length}):`
                    )}
                  </span>
                  <div className="row-wrap" style={{ gap: 6 }}>
                    {discoverableSpeaking.slice(0, 6).map((rm) => (
                      <button
                        key={rm.roomCode}
                        type="button"
                        className="chip"
                        disabled={joiningRoom}
                        onClick={() => void onJoinRoomByCode(rm.roomCode, 'CLOUD')}
                      >
                        🎙️ <span className="mono">{rm.roomCode}</span> ·{' '}
                        <bdi dir={resolveTextDirection(rm.hostName)}>{rm.hostName}</bdi> (
                        {Object.keys(rm.players || {}).length})
                      </button>
                    ))}
                  </div>
                </div>
              );
            })()}
          </form>
        </div>
      ) : (
        <div className="stack-md">
          <div className="host-pin-hero">
            <div className="host-pin-hero-top">
              <div className="stack-xs" style={{ gap: 2 }}>
                <div className="row-wrap" style={{ gap: 6, alignItems: 'center' }}>
                  <span className="xs" style={{ opacity: 0.85, fontWeight: 800 }}>
                    {speakingRoomMode === 'CLOUD' ? '☁️ ' : '📡 '}
                    {isArabic
                      ? `${speakingRoomMode === 'CLOUD' ? 'سحابية' : 'محلية'} · غرفة المحادثة · الجولة ${speakingRoom.roundNumber} · ${Object.keys(speakingRoom.players).length} مشارك`
                      : `${speakingRoomMode === 'CLOUD' ? 'CLOUD' : 'LOCAL'} SPEAKING ROOM · ROUND ${speakingRoom.roundNumber} · ${Object.keys(speakingRoom.players).length} PLAYER(S)`}
                  </span>
                  {speakingRoom.locked ? (
                    <span
                      className="badge-pill"
                      data-testid="speaking-room-locked-badge"
                      style={{
                        background: 'rgba(255, 214, 102, 0.94)',
                        color: '#3A2500',
                        fontWeight: 800,
                      }}
                    >
                      {tr('🔒 Locked', '🔒 مغلقة')}
                    </span>
                  ) : null}
                </div>
                <h2
                  className="section-title"
                  dir={resolveTextDirection(roomChallenge.title)}
                  style={{ margin: 0, color: '#FFFFFF' }}
                >
                  {roomChallenge.title}
                </h2>
              </div>
              <div className="row-wrap">
                <div className="host-pin-code" dir="ltr">{speakingRoom.roomCode}</div>
                {speakingRoomMode === 'LOCAL' && speakingRoom.hostUid === currentUid ? (
                  <button
                    type="button"
                    className={`btn btn-mint btn-sm ${isArabic ? 'arabic-text' : ''}`}
                    disabled={bridgingCloud}
                    onClick={() => void onConnectCloud()}
                    data-testid="speaking-connect-cloud-btn"
                  >
                    {bridgingCloud
                      ? tr('Connecting...', 'جارٍ الاتصال...')
                      : tr('☁️ Connect to Cloud', '☁️ تحويل إلى سحابي')}
                  </button>
                ) : null}
                {speakingRoom.hostUid === currentUid ? (
                  <div className="speaking-pacing-controls">
                    {typeof roomTimeLeftSec === 'number' ? (
                      <span
                        className={`mono tabular-nums speaker-timer-pill ${
                          roomTimerRunning && roomTimeLeftSec > 0 && roomTimeLeftSec <= 10
                            ? 'is-urgent'
                            : roomTimeLeftSec <= 0
                            ? 'is-ended'
                            : ''
                        }`}
                        dir="ltr"
                        data-testid="room-host-timer-pill"
                      >
                        {roomTimeLeftSec <= 0 ? (isArabic ? 'انتهى!' : '0s!') : `${roomTimeLeftSec}s`}
                      </span>
                    ) : null}
                    {onToggleRoomTimer ? (
                      <button
                        type="button"
                        className={`speaking-pacing-btn ${isArabic ? 'arabic-text' : ''}`}
                        onClick={onToggleRoomTimer}
                        data-testid="room-host-pause-btn"
                      >
                        {roomTimerRunning
                          ? tr('⏸ Pause', '⏸ إيقاف')
                          : tr('▶ Timer', '▶ تشغيل')}
                      </button>
                    ) : null}
                    {onExtendRoomTimer ? (
                      <button
                        type="button"
                        className="speaking-pacing-btn is-extend mono"
                        onClick={onExtendRoomTimer}
                        data-testid="room-host-extend-btn"
                      >
                        +{HOST_EXTEND_TURN_STEP_SEC}s
                      </button>
                    ) : null}
                    <button
                      type="button"
                      className={`speaking-pacing-btn is-skip ${isArabic ? 'arabic-text' : ''}`}
                      onClick={() => void onNextRoundTopic()}
                      data-testid="room-host-next-topic-btn"
                    >
                      {tr('⏭ Next Topic', '⏭ الموضوع التالي')}
                    </button>
                  </div>
                ) : null}
                <button
                  type="button"
                  className={`btn btn-danger-soft btn-sm ${isArabic ? 'arabic-text' : ''}`}
                  onClick={() => void onLeaveRoom()}
                >
                  {tr('Leave Room', 'مغادرة الغرفة')}
                </button>
              </div>
            </div>
            {speakingRoom.hostUid === currentUid ? (
              <HostRoomControlDrawer
                locked={Boolean(speakingRoom.locked)}
                isArabic={isArabic}
                players={Object.values(speakingRoom.players || {})
                  .filter((p) => p.playerUid !== speakingRoom.hostUid && p.playerUid !== currentUid)
                  .map((p) => ({
                    uid: p.playerUid,
                    nickname: p.nickname,
                    subtitle: `${p.totalScore} ${tr('pts', 'نقطة')}`,
                  }))}
                onSyncNow={onSyncNow}
                onToggleLock={onToggleLock}
                onKickPlayer={(uid) => {
                  const target = speakingRoom.players?.[uid];
                  onKickPlayer(uid, target?.nickname || tr('Speaker', 'متحدث'));
                }}
                testIdPrefix="speaking-host-banner"
              />
            ) : (
              <div className="host-pin-hero-controls">
                <button
                  type="button"
                  className={`btn btn-ghost btn-sm ${isArabic ? 'arabic-text' : ''}`}
                  data-testid="speaking-player-sync-btn"
                  onClick={onSyncNow}
                >
                  {tr('↻ Sync', '↻ مزامنة')}
                </button>
              </div>
            )}
          </div>

          {speakingRoomMode === 'LOCAL' &&
          speakingRoom.hostUid !== currentUid &&
          speakingRoom.bridgedCloudPin ? (
            <div className="cloud-bridge-banner">
              <span className={`small ${isArabic ? 'arabic-text' : ''}`} style={{ fontWeight: 700 }}>
                {tr(
                  '☁️ Host upgraded this Speaking Room to Cloud',
                  '☁️ قام المضيف بترقية غرفة المحادثة إلى السحابة'
                )}{' '}
                (<span className="mono">{speakingRoom.bridgedCloudPin}</span>)!
              </span>
              <button
                type="button"
                className={`btn btn-primary btn-sm ${isArabic ? 'arabic-text' : ''}`}
                onClick={() =>
                  void onJoinRoomByCode(speakingRoom.bridgedCloudPin || speakingRoom.roomCode, 'CLOUD')
                }
              >
                {tr('Switch to Cloud Room →', 'الانتقال إلى الغرفة السحابية ←')}
              </button>
            </div>
          ) : null}

          <div className="host-stage-grid">
            <div className="stack-md">
              <section className="card stack-sm">
                <div className="row-between row-wrap">
                  <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`} style={{ fontWeight: 800 }}>
                    {categoryLabel(roomChallenge.category)} · {roomChallenge.cefrLevel}
                  </span>
                  <CefrBadge level={roomChallenge.cefrLevel} />
                </div>
                <p dir="ltr" style={{ margin: 0, fontWeight: 600 }}>
                  {roomChallenge.topicPrompt}
                </p>
                <div className="card card-soft-amber small" dir="ltr" style={{ padding: 12, fontWeight: 700 }}>
                  {roomChallenge.scenarioTwist}
                </div>
                {showArabicCue ? (
                  <p className="small muted arabic-text" dir="rtl" style={{ margin: 0 }}>
                    {roomChallenge.arabicCue}
                  </p>
                ) : null}

                <SpeakingTargetWordGrid
                  words={roomChallenge.targetWords}
                  selectedWords={
                    roomSelectedWords.length ? roomSelectedWords : roomChallenge.targetWords
                  }
                  validationByWord={roomValidationByWord}
                  isArabic={isArabic}
                  onToggleWord={onToggleTargetWord}
                />
              </section>

              <section className="card stack-sm">
                <div className="row-between row-wrap">
                  <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`} style={{ fontWeight: 700 }}>
                    {tr('Milestone Goal:', 'هدف الإنجاز:')}
                  </span>
                  <div className="row-wrap" style={{ gap: 6 }}>
                    {SPEAKING_GOAL_OPTIONS.map((goalOpt) => (
                      <button
                        key={goalOpt}
                        type="button"
                        className={`chip ${milestoneGoal === goalOpt ? 'selected' : ''} ${isArabic ? 'arabic-text' : ''}`}
                        onClick={() => {
                          onPlayClick();
                          onSetMilestoneGoal(goalOpt);
                        }}
                      >
                        {tierLabel(goalOpt)}
                      </button>
                    ))}
                  </div>
                </div>

                <SpeakingWaveformMeter
                  micBands={micBands}
                  listening={listening}
                  hasTranscript={Boolean(roomTranscript.trim())}
                  isArabic={isArabic}
                  wpm={roomLiveAnalysis.wpm}
                  wordCount={roomLiveAnalysis.wordCount || 0}
                  matchedCount={roomLiveAnalysis.matchedCount}
                  milestoneGoal={milestoneGoal}
                  pronunciationAccuracyPct={roomLiveAnalysis.pronunciationAccuracyPct}
                />

                <div className="pronunciation-lab">
                  <div className="kpi-strip">
                    <div className="kpi-cell" style={{ background: 'var(--surface)' }}>
                      <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`}>
                        {tr('Pronunciation', 'النطق')}
                      </span>
                      <strong className="section-title mono tabular-nums" dir="ltr">
                        {roomLiveAnalysis.pronunciationAccuracyPct}%
                      </strong>
                    </div>
                    <div className="kpi-cell" style={{ background: 'var(--surface)' }}>
                      <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`}>
                        {tr('Target Hit', 'الكلمات المطابقة')}
                      </span>
                      <strong className="section-title mono tabular-nums" dir="ltr">
                        {roomLiveAnalysis.matchedCount}/{roomLiveAnalysis.selectedWords.length}
                      </strong>
                    </div>
                    <div className="kpi-cell" style={{ background: 'var(--surface)' }}>
                      <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`}>
                        {tr('Pace', 'السرعة')}
                      </span>
                      <strong className="section-title mono tabular-nums" dir="ltr">
                        {roomLiveAnalysis.wpm} WPM
                      </strong>
                    </div>
                    <div className="kpi-cell" style={{ background: 'var(--surface)' }}>
                      <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`}>
                        {tr('Projected', 'النتيجة المتوقعة')}
                      </span>
                      <strong className="section-title mono tabular-nums" dir="ltr">
                        {roomLiveAnalysis.projectedScore}/100
                      </strong>
                    </div>
                  </div>
                  {(() => {
                    const validations =
                      roomLiveAnalysis.wordValidations ||
                      Array.from(roomValidationByWord.values());
                    const roomHighlights = buildSpeakingWordHighlights(
                      roomTranscript,
                      validations
                    );
                    const roomTip = buildSpeakingStreakTip({
                      pronunciationStreak,
                      dailyStreakDays,
                      pronunciationAccuracyPct: roomLiveAnalysis.pronunciationAccuracyPct,
                      wpm: roomLiveAnalysis.wpm,
                      wordCount: roomLiveAnalysis.wordCount || 0,
                      wordValidations: validations,
                    });
                    return (
                      <>
                        {roomHighlights.length > 0 ? (
                          <div
                            className="speaking-transcript-highlights"
                            data-testid="room-live-word-highlights"
                          >
                            <span
                              className={`xs muted ${isArabic ? 'arabic-text' : ''}`}
                              style={{ fontWeight: 800 }}
                            >
                              {tr(
                                'Word-Level Pronunciation Highlights:',
                                'تمييز النطق كلمة بكلمة:'
                              )}
                            </span>
                            <div className="speaking-hl-flow" dir="ltr">
                              {roomHighlights.map((tok, idx) =>
                                tok.status === 'CLOSE' && tok.expectedWord ? (
                                  <button
                                    key={`${tok.clean}-${idx}`}
                                    type="button"
                                    className="speaking-hl-token is-close"
                                    onClick={() =>
                                      ttsSpeaker.speak(tok.expectedWord!, {
                                        lang: 'en-US',
                                        rate: 0.72,
                                      })
                                    }
                                  >
                                    <span>{tok.text}</span>
                                    <span className="speaking-hl-expected">
                                      → {tok.expectedWord} 🔊
                                    </span>
                                  </button>
                                ) : (
                                  <span
                                    key={`${tok.clean}-${idx}`}
                                    className={`speaking-hl-token ${
                                      tok.status === 'MATCHED' ? 'is-matched' : 'is-neutral'
                                    }`}
                                  >
                                    {tok.status === 'MATCHED' ? `✓ ${tok.text}` : tok.text}
                                  </span>
                                )
                              )}
                            </div>
                          </div>
                        ) : null}

                        <div
                          className={`speaking-streak-tip is-${roomTip.tone.toLowerCase()}`}
                          data-testid="room-streak-tip"
                        >
                          <strong className={`small ${isArabic ? 'arabic-text' : ''}`}>
                            {roomTip.tone === 'HOT'
                              ? '🔥 '
                              : roomTip.tone === 'GOOD'
                              ? '✨ '
                              : '🎯 '}
                            {isArabic ? roomTip.titleAr : roomTip.titleEn}
                          </strong>
                          <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`}>
                            {isArabic ? roomTip.bodyAr : roomTip.bodyEn}
                          </span>
                          {roomTip.retryWords.length > 0 ? (
                            <div className="row-wrap" style={{ gap: 6 }}>
                              {roomTip.retryWords.map((word) => (
                                <button
                                  key={word}
                                  type="button"
                                  className="chip"
                                  onClick={() =>
                                    ttsSpeaker.speak(word, { lang: 'en-US', rate: 0.72 })
                                  }
                                >
                                  🔊 {word}
                                </button>
                              ))}
                            </div>
                          ) : null}
                        </div>
                      </>
                    );
                  })()}
                  <span className="xs" dir={resolveTextDirection(roomLiveAnalysis.liveCoachCue)} style={{ fontWeight: 600 }}>
                    💡 {roomLiveAnalysis.liveCoachCue}
                  </span>

                  {roomLiveAnalysis.matchedCount >= milestoneGoal ? (
                    <div className="lab-milestone-banner" data-testid="room-lab-milestone-banner">
                      <span className={`small ${isArabic ? 'arabic-text' : ''}`} style={{ fontWeight: 800 }}>
                        {isArabic ? (
                          <>
                            <bdi dir="ltr">{roomLiveAnalysis.matchedCount}/{milestoneGoal}</bdi> كلمات مطابقة — إنجاز{' '}
                            {getSpeakingMilestoneTier(milestoneGoal, roomLiveAnalysis.pronunciationAccuracyPct)}!
                          </>
                        ) : (
                          `${roomLiveAnalysis.matchedCount}/${milestoneGoal} Target Words Matched — ${getSpeakingMilestoneTier(milestoneGoal, roomLiveAnalysis.pronunciationAccuracyPct)} Milestone!`
                        )}
                      </span>
                      <button
                        type="button"
                        className={`btn btn-mint btn-sm whitespace-nowrap shrink-0 ${isArabic ? 'arabic-text' : ''}`}
                        onClick={onOpenMilestoneCelebration}
                      >
                        {tr('View Celebration', 'عرض الاحتفال')}
                      </button>
                    </div>
                  ) : null}
                </div>

                <textarea
                  dir="auto"
                  className="field"
                  rows={4}
                  value={roomTranscript}
                  onChange={(e) => onSetRoomTranscript(e.target.value)}
                  placeholder={tr(
                    'Speak into your mic or type your competitive response...',
                    'تحدّث عبر الميكروفون أو اكتب إجابتك التنافسية...'
                  )}
                  aria-label={tr('Live room spoken response', 'إجابة الغرفة المباشرة')}
                />
                <div className="row-between row-wrap">
                  <button
                    type="button"
                    className={`btn ${listening ? 'btn-secondary mic-btn-live' : 'btn-outline'} ${isArabic ? 'arabic-text' : ''}`}
                    onClick={onToggleMic}
                  >
                    {listening
                      ? tr('⏹ Stop Microphone', '⏹ إيقاف الميكروفون')
                      : tr('🎤 Start Microphone', '🎤 تشغيل الميكروفون')}
                  </button>
                  <button
                    type="button"
                    className={`btn btn-primary ${isArabic ? 'arabic-text' : ''}`}
                    onClick={() => void onSubmitRoomTurn()}
                  >
                    {isArabic ? (
                      <>
                        إرسال الدور (<bdi dir="ltr">15–55 XP</bdi>)
                      </>
                    ) : (
                      'Submit Turn (15–55 XP)'
                    )}
                  </button>
                </div>

                {roomLastEval ? (
                  <div className="card card-soft-mint speaking-review-card stack-xs" style={{ padding: 12 }}>
                    <strong className={`tabular-nums ${isArabic ? 'arabic-text' : ''}`}>
                      {isArabic ? (
                        <>
                          النتيجة <bdi dir="ltr">{roomLastEval.totalScore}/100</bdi> · دقة النطق{' '}
                          <bdi dir="ltr">{roomLastEval.pronunciationScore}%</bdi> (
                          <bdi dir="ltr">{roomLastEval.wordCount}</bdi> كلمة)
                        </>
                      ) : (
                        `Scored ${roomLastEval.totalScore}/100 · ${roomLastEval.pronunciationScore}% pronunciation (${roomLastEval.wordCount} words)`
                      )}
                    </strong>
                    <span className="xs muted" dir={resolveTextDirection(roomLastEval.feedbackSummary)}>
                      {roomLastEval.feedbackSummary}
                    </span>
                    <span className="xs muted" dir={resolveTextDirection(roomLastEval.coachTip)}>
                      {roomLastEval.coachTip}
                    </span>
                  </div>
                ) : null}
              </section>
            </div>

            <aside className="card stack-sm">
              <h3 className={`card-title ${isArabic ? 'arabic-text' : ''}`} style={{ margin: 0 }}>
                {tr('Live Room Leaderboard', 'لوحة صدارة الغرفة المباشرة')}
              </h3>
              {roomPlayersSorted.map((pl, idx) => (
                <div key={pl.playerUid} className="reveal-lb-row">
                  <div className="row" style={{ minWidth: 0 }}>
                    <span className="reveal-lb-rank" dir="ltr">#{idx + 1}</span>
                    <div className="stack-xs" style={{ gap: 1 }}>
                      <strong className="small" dir={resolveTextDirection(pl.nickname)}>
                        {pl.nickname}
                      </strong>
                      <span className={`xs muted tabular-nums ${isArabic ? 'arabic-text' : ''}`}>
                        {isArabic ? (
                          <>
                            <bdi dir="ltr">{pl.turnsPlayed}</bdi> جولة · الأفضل{' '}
                            <bdi dir="ltr">{pl.bestTurnScore}/100</bdi>
                          </>
                        ) : (
                          `${pl.turnsPlayed} turn(s) · Best ${pl.bestTurnScore}/100`
                        )}
                      </span>
                    </div>
                  </div>
                  <strong className={`tabular-nums ${isArabic ? 'arabic-text' : 'mono'}`}>
                    {isArabic ? (
                      <>
                        <bdi dir="ltr" className="mono">{pl.totalScore}</bdi> نقطة
                      </>
                    ) : (
                      `${pl.totalScore} pts`
                    )}
                  </strong>
                </div>
              ))}
            </aside>
          </div>
        </div>
      )}

      {cloudPromptAction ? (
        <div className="cloud-bridge-banner" data-testid="speaking-cloud-signin-banner">
          <span className={`small ${isArabic ? 'arabic-text' : ''}`} style={{ fontWeight: 700 }}>
            {tr(
              '☁️ Sign in with Google to host or connect Speaking Rooms across Cloud devices.',
              '☁️ سجّل الدخول بحساب Google لاستضافة غرف المحادثة أو الاتصال بها عبر الأجهزة السحابية.'
            )}
          </span>
          <div className="row-wrap">
            <button
              type="button"
              className={`btn btn-primary btn-sm ${isArabic ? 'arabic-text' : ''}`}
              disabled={signingInCloud}
              onClick={async () => {
                onSetSigningInCloud(true);
                try {
                  await onSignInWithGoogle(true);
                  if (cloudPromptAction === 'HOST') {
                    await onCreateRoomInMode('CLOUD');
                  } else if (cloudPromptAction === 'BRIDGE' && speakingRoom) {
                    await onConnectCloud(true);
                  } else if (cloudPromptAction === 'JOIN' && pinInput.trim().length === 6) {
                    await onJoinRoomByCode(pinInput.trim().toUpperCase(), 'CLOUD');
                  }
                  onSetCloudPromptAction(null);
                } catch (err) {
                  onToast(
                    formatRoomErrorMessage(
                      err,
                      tr('Google Sign-In did not complete.', 'لم يكتمل تسجيل الدخول بحساب Google.')
                    ),
                    'error'
                  );
                } finally {
                  onSetSigningInCloud(false);
                }
              }}
            >
              {signingInCloud
                ? tr('Signing in...', 'جارٍ تسجيل الدخول...')
                : tr('Sign in with Google & Continue', 'سجّل الدخول بحساب Google والمتابعة')}
            </button>
            <button
              type="button"
              className={`btn btn-outline btn-sm ${isArabic ? 'arabic-text' : ''}`}
              onClick={() => onSetCloudPromptAction(null)}
            >
              {tr('Dismiss', 'إغلاق')}
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
};
