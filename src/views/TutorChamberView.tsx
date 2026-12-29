import React, { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  ClipboardList,
  Copy,
  FileQuestion,
  Gamepad2,
  GraduationCap,
  KeyRound,
  LogOut,
  Plus,
  Radio,
  RefreshCw,
  Sparkles,
  Theater,
  Trash2,
  Users,
  AlertCircle,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import type {
  LiveSessionRecapPayload,
  TutorChamber,
  TutorEnrollment,
  TutorGamePack,
  TutorGameScore,
  TutorJoinCodePreview,
  TutorLanguageMode,
  TutorLesson,
  TutorLiveSession,
  TutorMemberRole,
  TutorMembershipPointer,
  TutorQuiz,
  TutorQuizSubmission,
  TutorRoleplay,
  TutorStudentRecord,
} from '../types/tutor';
import {
  buildChamberInviteUrl,
  extractJoinCodeFromSearch,
  extractStudentRoleAssignments,
  formatTutorChamberError,
  isChamberManagerRole,
  shouldAttachChamberContentListeners,
} from '../utils/tutorChamber';
import {
  createLiveSessionRecord,
  createTutorChamber,
  deleteTutorChamber,
  leaveChamber,
  requestToJoinChamber,
  startServerLiveSession,
  subscribeChamber,
  subscribeChamberGameScores,
  subscribeChamberGames,
  subscribeChamberLessons,
  subscribeChamberQuizzes,
  subscribeChamberRoleplays,
  subscribeChamberRoster,
  subscribeChamberStudentRecords,
  subscribeLiveSessions,
  subscribeMyEnrollment,
  subscribeMyMemberships,
  subscribeMyStudentRecord,
  subscribeQuizSubmissions,
} from '../services/tutorChamberService';
import { getTutorCopy } from '../components/tutor/tutorCopy';
import {
  ConfirmDeleteModal,
  CreateChamberModal,
  JoinChamberModal,
  StartSessionModal,
} from '../components/tutor/ChamberModals';
import { getStudentStatusLabel } from '../components/tutor/StudentRecordModal';

const ChamberLessonsTab = lazy(() =>
  import('../components/tutor/ChamberLessonsTab').then((m) => ({ default: m.ChamberLessonsTab })),
);
const ChamberQuizzesTab = lazy(() =>
  import('../components/tutor/ChamberQuizzesTab').then((m) => ({ default: m.ChamberQuizzesTab })),
);
const ChamberGamesTab = lazy(() =>
  import('../components/tutor/ChamberGamesTab').then((m) => ({ default: m.ChamberGamesTab })),
);
const ChamberRoleplaysTab = lazy(() =>
  import('../components/tutor/ChamberRoleplaysTab').then((m) => ({ default: m.ChamberRoleplaysTab })),
);
const ChamberRosterTab = lazy(() =>
  import('../components/tutor/ChamberRosterAndProgress').then((m) => ({ default: m.ChamberRosterTab })),
);
const ChamberProgressTab = lazy(() =>
  import('../components/tutor/ChamberRosterAndProgress').then((m) => ({ default: m.ChamberProgressTab })),
);
const ChamberHistoryTab = lazy(() =>
  import('../components/tutor/ChamberRosterAndProgress').then((m) => ({ default: m.ChamberHistoryTab })),
);
const LiveClassroomStage = lazy(() =>
  import('../components/tutor/LiveClassroomStage').then((m) => ({
    default: m.LiveClassroomStage,
  })),
);
const ChamberStarterPackModal = lazy(() =>
  import('../components/tutor/ChamberStarterPackModal').then((m) => ({
    default: m.ChamberStarterPackModal,
  })),
);
const LiveSessionRecapModal = lazy(() =>
  import('../components/tutor/LiveSessionRecapModal').then((m) => ({
    default: m.LiveSessionRecapModal,
  })),
);

const TabLoadingFallback: React.FC = () => (
  <div className="card tutor-chunk-skeleton" style={{ minHeight: 160, padding: 24 }} role="status" aria-live="polite">
    <span className="small muted">...</span>
  </div>
);

type ChamberTab = 'OVERVIEW' | 'LESSONS' | 'QUIZZES' | 'GAMES' | 'ROLEPLAYS' | 'ROSTER' | 'PROGRESS' | 'HISTORY';

export const TutorChamberView: React.FC = () => {
  const { currentUid, profile, isOfflineMode, isArabic, toast, signInWithGoogle } = useApp();
  const copy = getTutorCopy(isArabic);
  const isSignedIn = Boolean(currentUid && !isOfflineMode);

  const [memberships, setMemberships] = useState<TutorMembershipPointer[]>([]);
  const [membershipsError, setMembershipsError] = useState('');
  const [selectedChamberId, setSelectedChamberId] = useState<string | null>(null);
  const [activeChamber, setActiveChamber] = useState<TutorChamber | null>(null);
  const [chamberLoadState, setChamberLoadState] = useState<'IDLE' | 'LOADING' | 'READY' | 'ERROR'>('IDLE');
  const [chamberSyncError, setChamberSyncError] = useState('');
  const [subSyncError, setSubSyncError] = useState('');
  const [syncEpoch, setSyncEpoch] = useState(0);
  const [myEnrollment, setMyEnrollment] = useState<TutorEnrollment | null>(null);
  const [roster, setRoster] = useState<TutorEnrollment[]>([]);
  const [lessons, setLessons] = useState<TutorLesson[]>([]);
  const [quizzes, setQuizzes] = useState<TutorQuiz[]>([]);
  const [games, setGames] = useState<TutorGamePack[]>([]);
  const [gameScores, setGameScores] = useState<TutorGameScore[]>([]);
  const [roleplays, setRoleplays] = useState<TutorRoleplay[]>([]);
  const [submissions, setSubmissions] = useState<TutorQuizSubmission[]>([]);
  const [sessions, setSessions] = useState<TutorLiveSession[]>([]);
  const [studentRecords, setStudentRecords] = useState<TutorStudentRecord[]>([]);
  const [myStudentRecord, setMyStudentRecord] = useState<TutorStudentRecord | null>(null);
  const [tab, setTab] = useState<ChamberTab>('OVERVIEW');
  const [recordFocusUid, setRecordFocusUid] = useState<string | null>(null);
  const [inLiveSession, setInLiveSession] = useState<TutorLiveSession | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [joinOpen, setJoinOpen] = useState(false);
  const [joinInitialCode, setJoinInitialCode] = useState('');
  const [startSessionOpen, setStartSessionOpen] = useState(false);
  const [chamberToDelete, setChamberToDelete] = useState<{
    chamberId: string;
    title: string;
    joinCode: string;
  } | null>(null);
  const [deletingChamber, setDeletingChamber] = useState(false);
  const [pendingRoleplay, setPendingRoleplay] = useState<Pick<
    TutorRoleplay,
    'id' | 'title' | 'goal' | 'language' | 'roles' | 'lines' | 'plotTwists' | 'assignedStudents'
  > | null>(null);

  // Detect invite URL ?view=tutor&join=ABCDEF
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const code = extractJoinCodeFromSearch(window.location.search);
    if (code) {
      setJoinInitialCode(code);
      if (isSignedIn) setJoinOpen(true);
    }
  }, [isSignedIn]);

  // Subscribe to user's Tutor Chamber memberships
  useEffect(() => {
    if (!isSignedIn || !currentUid) {
      setMemberships([]);
      setMembershipsError('');
      return;
    }
    setMembershipsError('');
    return subscribeMyMemberships(
      currentUid,
      (list) => {
        setMemberships(list);
        setMembershipsError('');
      },
      (err) => {
        setMembershipsError(formatTutorChamberError(err, isArabic));
      },
    );
  }, [isSignedIn, currentUid, isArabic, syncEpoch]);

  const selectedPointer = useMemo(
    () => memberships.find((m) => m.chamberId === selectedChamberId) || null,
    [memberships, selectedChamberId],
  );
  const isOwnerOfSelected = Boolean(activeChamber && currentUid && activeChamber.ownerUid === currentUid);
  const effectiveRole: TutorMemberRole =
    myEnrollment?.role || selectedPointer?.role || (isOwnerOfSelected ? 'TUTOR' : 'STUDENT');
  const isManager = isChamberManagerRole(effectiveRole) || isOwnerOfSelected;
  const hasApprovedAccess = shouldAttachChamberContentListeners({
    isSignedIn,
    chamberId: selectedChamberId,
    isOwner: isOwnerOfSelected || selectedPointer?.role === 'TUTOR',
    pointerStatus: selectedPointer?.status ?? null,
    enrollmentStatus: myEnrollment?.status ?? null,
  });

  // Subscribe to core chamber document and current user's enrollment first
  useEffect(() => {
    if (!isSignedIn || !selectedChamberId || !currentUid) {
      setActiveChamber(null);
      setMyEnrollment(null);
      setChamberLoadState('IDLE');
      setChamberSyncError('');
      setSubSyncError('');
      return;
    }

    setChamberLoadState('LOADING');
    setChamberSyncError('');
    setSubSyncError('');

    const unsubChamber = subscribeChamber(
      selectedChamberId,
      (chamber) => {
        if (!chamber) {
          setActiveChamber(null);
          setChamberLoadState('ERROR');
          setChamberSyncError(
            isArabic
              ? 'تعذّر العثور على هذه القاعة أو ربما تم حذفها.'
              : 'This classroom could not be found or may have been removed.',
          );
          return;
        }
        setActiveChamber(chamber);
        setChamberLoadState('READY');
        setChamberSyncError('');
      },
      (err) => {
        setChamberLoadState('ERROR');
        setChamberSyncError(formatTutorChamberError(err, isArabic));
      },
    );

    const unsubMine = subscribeMyEnrollment(
      selectedChamberId,
      currentUid,
      (enrollment) => {
        setMyEnrollment(enrollment);
      },
      (err) => {
        setSubSyncError((prev) => prev || formatTutorChamberError(err, isArabic));
      },
    );

    return () => {
      unsubChamber();
      unsubMine();
    };
  }, [isSignedIn, selectedChamberId, currentUid, isArabic, syncEpoch]);

  // Attach protected subcollection listeners only once access is confirmed
  useEffect(() => {
    if (!isSignedIn || !selectedChamberId || !currentUid || !hasApprovedAccess) {
      setRoster([]);
      setLessons([]);
      setQuizzes([]);
      setGames([]);
      setGameScores([]);
      setRoleplays([]);
      setSubmissions([]);
      setSessions([]);
      setStudentRecords([]);
      setMyStudentRecord(null);
      return;
    }

    const handleSubError = (err: unknown) => {
      setSubSyncError((prev) => prev || formatTutorChamberError(err, isArabic));
    };

    const unsubLessons = subscribeChamberLessons(selectedChamberId, isManager, setLessons, handleSubError);
    const unsubQuizzes = subscribeChamberQuizzes(selectedChamberId, isManager, setQuizzes, handleSubError);
    const unsubGames = subscribeChamberGames(selectedChamberId, isManager, setGames, handleSubError);
    const unsubGameScores = subscribeChamberGameScores(selectedChamberId, setGameScores, handleSubError);
    const unsubRoleplays = subscribeChamberRoleplays(selectedChamberId, isManager, setRoleplays, handleSubError);
    const unsubSubs = subscribeQuizSubmissions(selectedChamberId, currentUid, isManager, setSubmissions, handleSubError);
    const unsubSessions = subscribeLiveSessions(selectedChamberId, setSessions, handleSubError);
    const unsubRoster = isManager ? subscribeChamberRoster(selectedChamberId, setRoster, handleSubError) : () => {};
    const unsubRecords = isManager
      ? subscribeChamberStudentRecords(selectedChamberId, setStudentRecords, handleSubError)
      : () => {};
    const unsubMyRecord = !isManager
      ? subscribeMyStudentRecord(selectedChamberId, currentUid, setMyStudentRecord, handleSubError)
      : () => {};

    return () => {
      unsubLessons();
      unsubQuizzes();
      unsubGames();
      unsubGameScores();
      unsubRoleplays();
      unsubSubs();
      unsubSessions();
      unsubRoster();
      unsubRecords();
      unsubMyRecord();
    };
  }, [isSignedIn, selectedChamberId, currentUid, isManager, hasApprovedAccess, isArabic, syncEpoch]);

  const teachingList = useMemo(
    () => memberships.filter((m) => m.status === 'APPROVED' && isChamberManagerRole(m.role)),
    [memberships],
  );
  const enrolledList = useMemo(
    () => memberships.filter((m) => m.status === 'APPROVED' && !isChamberManagerRole(m.role)),
    [memberships],
  );
  const pendingList = useMemo(
    () => memberships.filter((m) => m.status === 'PENDING' || m.status === 'DECLINED' || m.status === 'REMOVED'),
    [memberships],
  );

  const pendingRosterCount = useMemo(
    () => roster.filter((r) => r.status === 'PENDING').length,
    [roster],
  );

  const approvedStudentsCount = useMemo(
    () => roster.filter((r) => r.status === 'APPROVED' && r.role === 'STUDENT').length,
    [roster],
  );

  const activeLiveSession = useMemo(
    () => sessions.find((s) => s.status === 'ACTIVE') || null,
    [sessions],
  );

  const myAssignedRoles = useMemo(() => {
    if (!currentUid || isManager) return [];
    const live = extractStudentRoleAssignments(roleplays, currentUid);
    return live.length > 0 ? live : myStudentRecord?.assignedRoleplayRoles || [];
  }, [currentUid, isManager, roleplays, myStudentRecord]);

  const handleCopyInvite = useCallback(async (code: string) => {
    const url = buildChamberInviteUrl(window.location.origin, code);
    try {
      await navigator.clipboard.writeText(url || code);
      toast(copy.inviteCopied, 'badge');
    } catch {
      toast(code, 'info');
    }
  }, [copy.inviteCopied, toast]);

  const handleCopyCode = useCallback(async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      toast(copy.codeCopied, 'info');
    } catch {
      toast(code, 'info');
    }
  }, [copy.codeCopied, toast]);

  const handleConfirmDeleteChamber = async () => {
    if (!chamberToDelete || !currentUid) return;
    setDeletingChamber(true);
    try {
      await deleteTutorChamber({
        chamberId: chamberToDelete.chamberId,
        ownerUid: currentUid,
        joinCode: chamberToDelete.joinCode,
      });
      if (selectedChamberId === chamberToDelete.chamberId) {
        setSelectedChamberId(null);
      }
      setChamberToDelete(null);
      toast(isArabic ? 'تم حذف القاعة بنجاح.' : 'Chamber removed.', 'info');
    } catch {
      toast(isArabic ? 'تعذّر حذف القاعة.' : 'Could not remove chamber.', 'error');
    } finally {
      setDeletingChamber(false);
    }
  };

  const myCompletionPct = useMemo(() => {
    const completedIds = new Set(myEnrollment?.completedLessonIds || []);
    let pub = 0;
    let done = 0;
    for (const l of lessons) {
      if (l.status === 'PUBLISHED') {
        pub += 1;
        if (completedIds.has(l.id)) done += 1;
      }
    }
    return pub > 0 ? Math.round((done / pub) * 100) : 0;
  }, [lessons, myEnrollment?.completedLessonIds]);

  const handleCreateChamber = async (input: {
    title: string;
    description: string;
    cefrLevel: string;
    languageMode: TutorLanguageMode;
    scheduleNote: string;
    studentWriteDefault: boolean;
  }) => {
    if (!currentUid) return;
    const created = await createTutorChamber({
      uid: currentUid,
      ownerName: profile.displayName || 'Tutor',
      ...input,
    });
    setSelectedChamberId(created.id);
    setTab('OVERVIEW');
    toast(isArabic ? `تم إنشاء القاعة! الرمز: ${created.joinCode}` : `Chamber created! Code: ${created.joinCode}`, 'badge');
  };

  const handleRequestJoin = async (preview: TutorJoinCodePreview, note: string) => {
    if (!currentUid) return;
    await requestToJoinChamber({
      uid: currentUid,
      displayName: profile.displayName || 'Learner',
      preview,
      note,
    });
    toast(
      isArabic
        ? 'تم إرسال طلبك! سيظهر هنا فور موافقة المعلم.'
        : 'Join request sent! Waiting for tutor approval.',
      'badge',
    );
  };

  const handleInitialRoleplayLaunched = useCallback(() => {
    setPendingRoleplay(null);
  }, []);

  const [starterPackOpen, setStarterPackOpen] = useState(false);
  const [latestRecap, setLatestRecap] = useState<LiveSessionRecapPayload | null>(null);

  const handleExitLiveSession = useCallback(() => {
    setPendingRoleplay(null);
    setInLiveSession(null);
  }, []);

  const handleSessionEndedRecap = useCallback((recap: LiveSessionRecapPayload) => {
    setLatestRecap(recap);
  }, []);

  const handleStartLive = useCallback(async (title: string, studentCanWrite: boolean) => {
    if (!activeChamber || !currentUid) return;
    const ses = await createLiveSessionRecord({
      chamberId: activeChamber.id,
      hostUid: currentUid,
      hostName: profile.displayName || 'Tutor',
      title,
      studentCanWrite,
    });
    void startServerLiveSession({
      chamberId: activeChamber.id,
      sessionId: ses.id,
      studentCanWrite,
    })
      .then((res) => {
        if (res.error && res.code && res.code !== 'AUDIO_NOT_CONFIGURED') {
          toast(formatTutorChamberError(res.error, isArabic), 'error');
        }
      })
      .catch(() => {});
    setInLiveSession(ses);
  }, [activeChamber, currentUid, profile.displayName, isArabic, toast]);

  const handleLeaveChamber = useCallback(async (chamberId: string, isPendingCancel = false) => {
    if (!currentUid) return;
    try {
      await leaveChamber(chamberId, currentUid);
      if (selectedChamberId === chamberId) {
        setSelectedChamberId(null);
      }
      toast(
        isPendingCancel
          ? isArabic ? 'تم إلغاء الطلب.' : 'Request cancelled.'
          : isArabic ? 'غادرت القاعة.' : 'Left the chamber.',
        'info',
      );
    } catch (err) {
      toast(formatTutorChamberError(err, isArabic), 'error');
    }
  }, [currentUid, selectedChamberId, isArabic, toast]);

  // Signed-out / Offline Explorer honest gate
  if (!isSignedIn) {
    return (
      <div className="stack-lg" dir={isArabic ? 'rtl' : 'ltr'} data-testid="tutor-chamber-signed-out">
        <section className="card tutor-hero-card">
          <div className="tutor-hero-main">
            <div
              style={{
                width: 52,
                height: 52,
                borderRadius: 16,
                background: 'var(--primary-soft)',
                color: 'var(--primary)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <GraduationCap size={26} />
            </div>
            <div className="stack-xs" style={{ gap: 4, minWidth: 0 }}>
              <h1 className="display-title" style={{ margin: 0, fontSize: '1.35rem' }}>{copy.signInRequiredTitle}</h1>
              <p className="small muted" style={{ margin: 0, lineHeight: 1.55 }}>{copy.signInRequiredDesc}</p>
            </div>
          </div>

          <button
            type="button"
            className="btn btn-primary tutor-hero-cta"
            onClick={() => void signInWithGoogle()}
          >
            {copy.signInGoogleBtn}
          </button>
        </section>

        <section className="grid-2" style={{ gap: 14 }}>
          {copy.featureCards.map((fc) => (
            <div key={fc.title} className="card stack-xs" style={{ gap: 8, padding: 18 }}>
              <div className="row" style={{ gap: 10, alignItems: 'center' }}>
                <span style={{ fontSize: '1.35rem', lineHeight: 1 }} aria-hidden="true">{fc.icon}</span>
                <strong className="small">{fc.title}</strong>
              </div>
              <p className="xs muted" style={{ margin: 0, lineHeight: 1.55 }}>{fc.desc}</p>
            </div>
          ))}
        </section>
      </div>
    );
  }

  // Live Classroom full focus view (lazy-loaded so the hub stays fast)
  if (inLiveSession && activeChamber) {
    return (
      <Suspense
        fallback={
          <div
            className="tutor-chunk-skeleton"
            dir={isArabic ? 'rtl' : 'ltr'}
            style={{ minHeight: 420, padding: 24 }}
            role="status"
            aria-live="polite"
          >
            <Radio size={26} style={{ color: 'var(--primary)' }} />
            <strong className="small">
              {isArabic ? 'جارٍ تجهيز قاعة البث المباشر...' : 'Preparing live classroom...'}
            </strong>
            <span className="xs muted">
              {isArabic ? 'يتم تحميل الصوت والسبورة والأدوار' : 'Loading stage controls, roles, and board'}
            </span>
          </div>
        }
      >
        <LiveClassroomStage
          chamber={activeChamber}
          session={inLiveSession}
          currentUid={currentUid!}
          displayName={profile.displayName || 'Member'}
          role={effectiveRole}
          isArabic={isArabic}
          lessons={lessons}
          quizzes={quizzes}
          roleplays={roleplays}
          roster={roster}
          studentRecords={studentRecords}
          initialRoleplay={pendingRoleplay}
          onInitialRoleplayLaunched={handleInitialRoleplayLaunched}
          onSessionEndedRecap={handleSessionEndedRecap}
          onExit={handleExitLiveSession}
          toast={toast}
        />
      </Suspense>
    );
  }

  // Honest loading / error card when opening a chamber before data arrives
  if (selectedChamberId && !activeChamber) {
    const BackIcon = isArabic ? ArrowRight : ArrowLeft;
    if (chamberLoadState === 'ERROR') {
      return (
        <div className="stack-md" dir={isArabic ? 'rtl' : 'ltr'} data-testid="tutor-chamber-error">
          <div className="card stack-sm" style={{ padding: 28, textAlign: 'center', alignItems: 'center' }}>
            <AlertCircle size={32} style={{ color: 'var(--secondary)' }} />
            <h2 className="card-title" style={{ margin: 0 }}>
              {isArabic ? 'تعذّر تحميل القاعة' : 'Could not load classroom'}
            </h2>
            <p className="small muted" style={{ margin: 0, maxWidth: 420, lineHeight: 1.55 }}>
              {chamberSyncError || (isArabic ? 'تحقق من صلاحية الدخول والاتصال بالإنترنت.' : 'Check your enrollment status and internet connection.')}
            </p>
            <div className="row" style={{ gap: 8, flexWrap: 'wrap', justifyContent: 'center', marginTop: 4 }}>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => setSyncEpoch((n) => n + 1)}
              >
                <RefreshCw size={15} />
                <span>{isArabic ? 'إعادة المحاولة' : 'Retry'}</span>
              </button>
              <button
                type="button"
                className="btn btn-outline"
                onClick={() => {
                  setSelectedChamberId(null);
                  setChamberLoadState('IDLE');
                  setChamberSyncError('');
                }}
              >
                <BackIcon size={15} />
                <span>{copy.backToHub}</span>
              </button>
            </div>
          </div>
        </div>
      );
    }

    return (
      <div className="stack-md" dir={isArabic ? 'rtl' : 'ltr'} data-testid="tutor-chamber-loading" role="status" aria-live="polite">
        <div className="card stack-sm" style={{ padding: 28, textAlign: 'center', alignItems: 'center' }}>
          <GraduationCap size={30} style={{ color: 'var(--primary)' }} />
          <strong className="small">
            {isArabic ? 'جارٍ تحميل القاعة ومزامنة البيانات...' : 'Loading classroom and syncing data...'}
          </strong>
          <button
            type="button"
            className="btn btn-outline"
            style={{ minHeight: 36, marginTop: 4 }}
            onClick={() => setSelectedChamberId(null)}
          >
            <BackIcon size={14} />
            <span>{copy.backToHub}</span>
          </button>
        </div>
      </div>
    );
  }

  // Inside a Selected Chamber
  if (selectedChamberId && activeChamber) {
    const BackIcon = isArabic ? ArrowRight : ArrowLeft;
    const isOwner = activeChamber.ownerUid === currentUid;

    return (
      <div className="stack-md" dir={isArabic ? 'rtl' : 'ltr'} data-testid="tutor-chamber-detail">
        <div className="card tutor-chamber-hero stack-sm">
          <div className="row-between" style={{ flexWrap: 'wrap', gap: 10 }}>
            <button
              type="button"
              className="btn btn-outline"
              style={{ minHeight: 38 }}
              onClick={() => setSelectedChamberId(null)}
            >
              <BackIcon size={15} />
              <span>{copy.backToHub}</span>
            </button>

            <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn btn-outline"
                style={{ minHeight: 38 }}
                onClick={() => void handleCopyCode(activeChamber.joinCode)}
              >
                <span className="mono tabular-nums" dir="ltr" style={{ fontWeight: 800, letterSpacing: '0.1em' }}>
                  {activeChamber.joinCode}
                </span>
                <Copy size={14} />
              </button>
              <button
                type="button"
                className="btn btn-outline"
                style={{ minHeight: 38 }}
                onClick={() => void handleCopyInvite(activeChamber.joinCode)}
              >
                {copy.copyInviteLink}
              </button>
              {activeLiveSession ? (
                <button
                  type="button"
                  className="btn btn-primary"
                  style={{ minHeight: 38 }}
                  onClick={() => setInLiveSession(activeLiveSession)}
                >
                  <span className="tutor-live-dot" aria-hidden="true" />
                  <span>{copy.joinLiveSession}</span>
                </button>
              ) : isManager ? (
                <button
                  type="button"
                  className="btn btn-primary"
                  style={{ minHeight: 38 }}
                  onClick={() => setStartSessionOpen(true)}
                >
                  <Radio size={15} />
                  <span>{copy.startLiveSession}</span>
                </button>
              ) : null}
              {isOwner ? (
                <button
                  type="button"
                  className="btn-icon"
                  data-testid="detail-delete-chamber-btn"
                  aria-label={copy.deleteChamber}
                  style={{ color: 'var(--secondary)' }}
                  onClick={() =>
                    setChamberToDelete({
                      chamberId: activeChamber.id,
                      title: activeChamber.title,
                      joinCode: activeChamber.joinCode,
                    })
                  }
                >
                  <Trash2 size={16} />
                </button>
              ) : null}
            </div>
          </div>

          <div className="stack-xs" style={{ gap: 5 }}>
            <div className="row" style={{ gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              <h1 className="display-title" style={{ margin: 0, fontSize: '1.5rem' }} dir="auto">
                {activeChamber.title}
              </h1>
              <span className="badge-pill" style={{ background: 'var(--primary-soft)', color: 'var(--primary)' }}>
                {copy.roles[effectiveRole]}
              </span>
              {activeLiveSession ? (
                <span className="badge-pill" style={{ background: 'var(--secondary-soft)', color: 'var(--on-secondary-soft)' }}>
                  <span className="tutor-live-dot" aria-hidden="true" /> {copy.liveNow}
                </span>
              ) : null}
            </div>
            <span className="xs muted">
              {activeChamber.languageMode !== 'AR' ? (
                <>
                  <bdi dir="ltr">{activeChamber.cefrLevel}</bdi> ·{' '}
                </>
              ) : null}
              {copy.langModes[activeChamber.languageMode]} · {copy.membersCount(activeChamber.memberCount)}
              {activeChamber.scheduleNote ? ` · ${activeChamber.scheduleNote}` : ''}
            </span>
            {activeChamber.description ? (
              <p className="small muted" style={{ margin: '2px 0 0', lineHeight: 1.55 }} dir="auto">{activeChamber.description}</p>
            ) : null}
          </div>

          <div className="tutor-tab-rail" role="tablist">
            {([
              { id: 'OVERVIEW', label: copy.tabs.overview },
              { id: 'LESSONS', label: `${copy.tabs.lessons} (${lessons.length})` },
              { id: 'QUIZZES', label: `${copy.tabs.quizzes} (${quizzes.length})` },
              { id: 'GAMES', label: games.length > 0 ? `${copy.tabs.games} (${games.length})` : copy.tabs.games },
              { id: 'ROLEPLAYS', label: `${copy.tabs.roleplays} (${roleplays.length})` },
              ...(isManager
                ? [
                    {
                      id: 'ROSTER',
                      label: pendingRosterCount > 0 ? `${copy.tabs.roster} (${pendingRosterCount})` : copy.tabs.roster,
                    },
                    { id: 'PROGRESS', label: isArabic ? 'سجلات الطلاب' : 'Student Records' },
                  ]
                : []),
              { id: 'HISTORY', label: copy.tabs.history },
            ] as Array<{ id: ChamberTab; label: string }>).map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={tab === t.id}
                className={`tutor-tab-pill${tab === t.id ? ' is-active' : ''}`}
                onClick={() => setTab(t.id)}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        {subSyncError ? (
          <div
            className="card row-between"
            role="alert"
            style={{ padding: '10px 14px', gap: 10, borderColor: 'var(--secondary)', flexWrap: 'wrap' }}
          >
            <div className="row" style={{ gap: 8, minWidth: 0, flex: '1 1 220px' }}>
              <AlertCircle size={16} style={{ color: 'var(--secondary)', flexShrink: 0 }} />
              <span className="xs" style={{ color: 'var(--secondary)' }}>{subSyncError}</span>
            </div>
            <button
              type="button"
              className="btn btn-outline"
              style={{ minHeight: 32, padding: '2px 10px', fontSize: 12 }}
              onClick={() => {
                setSubSyncError('');
                setSyncEpoch((n) => n + 1);
              }}
            >
              <RefreshCw size={13} />
              <span>{isArabic ? 'إعادة المزامنة' : 'Retry'}</span>
            </button>
          </div>
        ) : null}

        {tab === 'OVERVIEW' ? (
          <div className="stack-md">
            {/* KPI summary row */}
            <div className="tutor-kpi-grid">
              <button type="button" className="tutor-kpi-card" onClick={() => setTab('LESSONS')}>
                <div className="row" style={{ gap: 6, alignItems: 'center', color: 'var(--primary)' }}>
                  <BookOpen size={16} />
                  <span className="xs muted">{copy.tabs.lessons}</span>
                </div>
                <strong className="tutor-kpi-value mono tabular-nums">{lessons.length}</strong>
              </button>

              <button type="button" className="tutor-kpi-card" onClick={() => setTab('QUIZZES')}>
                <div className="row" style={{ gap: 6, alignItems: 'center', color: 'var(--tertiary)' }}>
                  <FileQuestion size={16} />
                  <span className="xs muted">{copy.tabs.quizzes}</span>
                </div>
                <strong className="tutor-kpi-value mono tabular-nums">{quizzes.length}</strong>
              </button>

              <button type="button" className="tutor-kpi-card" onClick={() => setTab('GAMES')}>
                <div className="row" style={{ gap: 6, alignItems: 'center', color: 'var(--accent)' }}>
                  <Gamepad2 size={16} />
                  <span className="xs muted">{copy.tabs.games}</span>
                </div>
                <strong className="tutor-kpi-value mono tabular-nums">{games.length}</strong>
              </button>

              <button type="button" className="tutor-kpi-card" onClick={() => setTab('ROLEPLAYS')}>
                <div className="row" style={{ gap: 6, alignItems: 'center', color: 'var(--secondary)' }}>
                  <Theater size={16} />
                  <span className="xs muted">{copy.tabs.roleplays}</span>
                </div>
                <strong className="tutor-kpi-value mono tabular-nums">{roleplays.length}</strong>
              </button>

              {isManager ? (
                <button type="button" className="tutor-kpi-card" onClick={() => setTab('PROGRESS')}>
                  <div className="row" style={{ gap: 6, alignItems: 'center', color: 'var(--primary)' }}>
                    <ClipboardList size={16} />
                    <span className="xs muted">{isArabic ? 'الطلاب المسجّلون' : 'Students'}</span>
                  </div>
                  <strong className="tutor-kpi-value mono tabular-nums">{approvedStudentsCount}</strong>
                </button>
              ) : (
                <button type="button" className="tutor-kpi-card" onClick={() => setTab('LESSONS')}>
                  <span className="xs muted">{isArabic ? 'نسبة إكمال الدروس' : 'My Progress'}</span>
                  <strong className="tutor-kpi-value mono tabular-nums">{myCompletionPct}%</strong>
                </button>
              )}
            </div>

            {isManager ? (
              <div className="card stack-sm">
                <strong className="small">{isArabic ? 'إجراءات سريعة للمعلم' : 'Quick Create'}</strong>
                <div className="tutor-quick-strip">
                  <button
                    type="button"
                    className="btn btn-primary"
                    data-testid="open-starter-pack-btn"
                    onClick={() => setStarterPackOpen(true)}
                  >
                    <Sparkles size={15} />
                    <span>{isArabic ? 'حزمة ذكية (درس+اختبار+لعبة)' : 'AI Starter Pack'}</span>
                  </button>
                  <button type="button" className="btn btn-outline" onClick={() => setTab('LESSONS')}>
                    <BookOpen size={15} />
                    <span>{copy.addLesson}</span>
                  </button>
                  <button type="button" className="btn btn-outline" onClick={() => setTab('QUIZZES')}>
                    <FileQuestion size={15} />
                    <span>{isArabic ? 'إنشاء اختبار' : 'Build Quiz'}</span>
                  </button>
                  <button type="button" className="btn btn-outline" onClick={() => setTab('GAMES')}>
                    <Gamepad2 size={15} />
                    <span>{copy.createGame}</span>
                  </button>
                  <button type="button" className="btn btn-outline" onClick={() => setTab('ROLEPLAYS')}>
                    <Theater size={15} />
                    <span>{copy.newRoleplay}</span>
                  </button>
                  <button type="button" className="btn btn-outline" onClick={() => setTab('PROGRESS')}>
                    <ClipboardList size={15} />
                    <span>{isArabic ? 'سجلات الطلاب' : 'Student Records'}</span>
                  </button>
                </div>
              </div>
            ) : null}

            <div className="grid-2" style={{ gap: 14 }}>
              <div className="card stack-sm">
                <strong className="small">
                  {isManager
                    ? isArabic ? 'حالة الجلسة المباشرة' : 'Live Classroom'
                    : isArabic ? 'سجلي مع المعلم' : 'My Saved Tutor Record'}
                </strong>

                {!isManager ? (
                  <div className="stack-xs" style={{ gap: 8 }}>
                    <div className="row" style={{ gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                      {myStudentRecord ? (
                        <span className={`tutor-status-badge is-${myStudentRecord.statusTag.toLowerCase()}`}>
                          {getStudentStatusLabel(myStudentRecord.statusTag, isArabic)}
                        </span>
                      ) : null}
                      <span className="xs surface-soft" style={{ padding: '2px 8px', borderRadius: 999 }}>
                        {isArabic ? 'الحضور:' : 'Sessions:'}{' '}
                        <strong className="mono tabular-nums">{myStudentRecord?.attendanceCount || 0}</strong>
                      </span>
                    </div>
                    {myStudentRecord?.tutorNotes ? (
                      <div className="surface-soft" style={{ padding: '10px 12px', borderRadius: 12 }}>
                        <span className="xs muted strong" style={{ display: 'block', marginBottom: 4 }}>
                          {isArabic ? 'ملاحظات المعلم لك:' : 'Tutor feedback:'}
                        </span>
                        <p className="small" style={{ margin: 0, lineHeight: 1.55 }} dir="auto">
                          {myStudentRecord.tutorNotes}
                        </p>
                      </div>
                    ) : (
                      <span className="xs muted">
                        {isArabic
                          ? 'سيظهر هنا تقييم المعلم وملاحظاته بعد حفظ سجلك.'
                          : 'Your tutor feedback and attendance updates will appear here.'}
                      </span>
                    )}
                    {myAssignedRoles.length > 0 ? (
                      <div className="stack-xs" style={{ gap: 4 }}>
                        <span className="xs strong" style={{ color: 'var(--primary)' }}>
                          {isArabic ? 'أدوارك المعيّنة في تمثيل الأدوار:' : 'Your assigned roleplay roles:'}
                        </span>
                        {myAssignedRoles.map((entry) => (
                          <button
                            key={`${entry.roleplayId}_${entry.roleId}`}
                            type="button"
                            className="row-between surface-soft"
                            style={{ padding: '7px 10px', borderRadius: 10, border: 'none', cursor: 'pointer', width: '100%' }}
                            onClick={() => setTab('ROLEPLAYS')}
                          >
                            <span className="xs strong" dir="auto">{entry.roleplayTitle}</span>
                            <span className="badge-pill" style={{ background: 'var(--primary-soft)', color: 'var(--primary)' }} dir="auto">
                              {entry.roleName}
                            </span>
                          </button>
                        ))}
                      </div>
                    ) : null}
                  </div>
                ) : null}

                {activeLiveSession ? (
                  <button type="button" className="btn btn-primary" onClick={() => setInLiveSession(activeLiveSession)}>
                    <span className="tutor-live-dot" aria-hidden="true" />
                    <span>{copy.liveNow}: {activeLiveSession.title}</span>
                  </button>
                ) : isManager ? (
                  <button type="button" className="btn btn-primary" onClick={() => setStartSessionOpen(true)}>
                    <Radio size={15} />
                    <span>{copy.startLiveSession}</span>
                  </button>
                ) : null}
              </div>

              <div className="card stack-sm">
                <strong className="small">{isArabic ? 'مشاركة القاعة' : 'Invite Students'}</strong>
                <div className="row-between" style={{ gap: 8, flexWrap: 'wrap' }}>
                  <span className="mono tabular-nums" dir="ltr" style={{ fontSize: '1.35rem', fontWeight: 800, letterSpacing: '0.16em' }}>
                    {activeChamber.joinCode}
                  </span>
                  <button type="button" className="btn btn-outline" onClick={() => void handleCopyInvite(activeChamber.joinCode)}>
                    <Copy size={14} />
                    <span>{copy.copyInviteLink}</span>
                  </button>
                </div>
                {!isManager ? (
                  <button
                    type="button"
                    className="btn btn-outline"
                    style={{ color: 'var(--secondary)', alignSelf: 'flex-start' }}
                    onClick={() => void handleLeaveChamber(activeChamber.id, false)}
                  >
                    <LogOut size={14} />
                    <span>{copy.leaveChamber}</span>
                  </button>
                ) : isOwner ? (
                  <button
                    type="button"
                    className="btn btn-outline"
                    style={{ color: 'var(--secondary)', alignSelf: 'flex-start' }}
                    onClick={() =>
                      setChamberToDelete({
                        chamberId: activeChamber.id,
                        title: activeChamber.title,
                        joinCode: activeChamber.joinCode,
                      })
                    }
                  >
                    <Trash2 size={14} />
                    <span>{copy.deleteChamber}</span>
                  </button>
                ) : null}
              </div>
            </div>
          </div>
        ) : null}

        {tab !== 'OVERVIEW' ? (
          <Suspense fallback={<TabLoadingFallback />}>
            {tab === 'LESSONS' ? (
              <ChamberLessonsTab
                chamberId={activeChamber.id}
                currentUid={currentUid!}
                displayName={profile.displayName || 'Learner'}
                isManager={isManager}
                isArabic={isArabic}
                lessons={lessons}
                quizzes={quizzes}
                completedLessonIds={myEnrollment?.completedLessonIds || []}
                onOpenQuizzes={() => setTab('QUIZZES')}
                toast={toast}
              />
            ) : null}

            {tab === 'QUIZZES' ? (
              <ChamberQuizzesTab
                chamberId={activeChamber.id}
                currentUid={currentUid!}
                displayName={profile.displayName || 'Learner'}
                cefrLevel={activeChamber.cefrLevel}
                languageMode={activeChamber.languageMode}
                isManager={isManager}
                isArabic={isArabic}
                lessons={lessons}
                quizzes={quizzes}
                submissions={submissions}
                toast={toast}
              />
            ) : null}

            {tab === 'GAMES' ? (
              <ChamberGamesTab
                chamberId={activeChamber.id}
                currentUid={currentUid!}
                displayName={profile.displayName || 'Learner'}
                languageMode={activeChamber.languageMode}
                isManager={isManager}
                isArabic={isArabic}
                lessons={lessons}
                games={games}
                gameScores={gameScores}
                toast={toast}
              />
            ) : null}

            {tab === 'ROLEPLAYS' ? (
              <ChamberRoleplaysTab
                chamberId={activeChamber.id}
                currentUid={currentUid!}
                languageMode={activeChamber.languageMode}
                isManager={isManager}
                isArabic={isArabic}
                roleplays={roleplays}
                roster={roster}
                studentRecords={studentRecords}
                onStartLiveWithRoleplay={(rp) => {
                  setPendingRoleplay(rp);
                  if (activeLiveSession) {
                    setInLiveSession(activeLiveSession);
                  } else {
                    setStartSessionOpen(true);
                  }
                }}
                toast={toast}
              />
            ) : null}

            {tab === 'ROSTER' && isManager ? (
              <ChamberRosterTab
                chamber={activeChamber}
                actorRole={effectiveRole}
                roster={roster}
                isArabic={isArabic}
                onOpenStudentRecord={(studentUid) => {
                  setRecordFocusUid(studentUid);
                  setTab('PROGRESS');
                }}
                toast={toast}
              />
            ) : null}

            {tab === 'PROGRESS' && isManager ? (
              <ChamberProgressTab
                chamber={activeChamber}
                tutorUid={currentUid!}
                roster={roster}
                lessons={lessons}
                quizzes={quizzes}
                roleplays={roleplays}
                submissions={submissions}
                studentRecords={studentRecords}
                initialSelectedStudentUid={recordFocusUid}
                onClearSelectedStudent={() => setRecordFocusUid(null)}
                isArabic={isArabic}
                toast={toast}
              />
            ) : null}

            {tab === 'HISTORY' ? (
              <ChamberHistoryTab
                sessions={sessions}
                chamberTitle={activeChamber.title}
                isArabic={isArabic}
                toast={toast}
              />
            ) : null}
          </Suspense>
        ) : null}

        {startSessionOpen ? (
          <StartSessionModal
            isArabic={isArabic}
            defaultTitle={`${activeChamber.title} — ${isArabic ? 'جلسة مباشرة' : 'Live Session'}`}
            defaultStudentWrite={activeChamber.studentWriteDefault}
            onClose={() => {
              setStartSessionOpen(false);
              setPendingRoleplay(null);
            }}
            onStart={handleStartLive}
          />
        ) : null}

        {starterPackOpen && isManager ? (
          <Suspense fallback={null}>
            <ChamberStarterPackModal
              chamberId={activeChamber.id}
              authorUid={currentUid!}
              cefrLevel={activeChamber.cefrLevel}
              languageMode={activeChamber.languageMode}
              nextOrderIndex={lessons.length}
              isArabic={isArabic}
              onClose={() => setStarterPackOpen(false)}
              onNavigateTab={(nextTab) => setTab(nextTab)}
              toast={toast}
            />
          </Suspense>
        ) : null}

        {latestRecap ? (
          <Suspense fallback={null}>
            <LiveSessionRecapModal
              chamberTitle={activeChamber.title}
              recap={latestRecap}
              isArabic={isArabic}
              onClose={() => setLatestRecap(null)}
              onOpenStudentRecords={() => setTab('PROGRESS')}
              onOpenHistory={() => setTab('HISTORY')}
              toast={toast}
            />
          </Suspense>
        ) : null}

        {chamberToDelete ? (
          <ConfirmDeleteModal
            isArabic={isArabic}
            title={copy.deleteChamberTitle}
            description={copy.deleteChamberDesc(chamberToDelete.title)}
            confirmLabel={copy.deleteChamberConfirm}
            busy={deletingChamber}
            testId="confirm-delete-chamber-modal"
            onCancel={() => setChamberToDelete(null)}
            onConfirm={handleConfirmDeleteChamber}
          />
        ) : null}
      </div>
    );
  }

  // Main Tutor Chamber Hub
  return (
    <div className="stack-lg" dir={isArabic ? 'rtl' : 'ltr'} data-testid="tutor-chamber-hub">
      <section className="card tutor-chamber-hero stack-md">
        <div className="row-between" style={{ gap: 14, flexWrap: 'wrap', alignItems: 'flex-start' }}>
          <div className="stack-xs" style={{ flex: '1 1 300px', gap: 4 }}>
            <h1 className="display-title" style={{ margin: 0, fontSize: '1.65rem' }}>{copy.hubTitle}</h1>
            <p className="small muted" style={{ margin: 0, lineHeight: 1.55 }}>{copy.hubSubtitle}</p>
          </div>
          <div className="row tutor-hub-actions" style={{ gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-outline" onClick={() => setJoinOpen(true)}>
              <KeyRound size={16} />
              <span>{copy.joinWithCode}</span>
            </button>
            <button type="button" className="btn btn-primary" onClick={() => setCreateOpen(true)}>
              <Plus size={16} />
              <span>{copy.createChamber}</span>
            </button>
          </div>
        </div>
      </section>

      {membershipsError ? (
        <div
          className="card row-between"
          role="alert"
          style={{ padding: '10px 14px', gap: 10, borderColor: 'var(--secondary)', flexWrap: 'wrap' }}
        >
          <div className="row" style={{ gap: 8, minWidth: 0, flex: '1 1 220px' }}>
            <AlertCircle size={16} style={{ color: 'var(--secondary)', flexShrink: 0 }} />
            <span className="xs" style={{ color: 'var(--secondary)' }}>{membershipsError}</span>
          </div>
          <button
            type="button"
            className="btn btn-outline"
            style={{ minHeight: 32, padding: '2px 10px', fontSize: 12 }}
            onClick={() => {
              setMembershipsError('');
              setSyncEpoch((n) => n + 1);
            }}
          >
            <RefreshCw size={13} />
            <span>{isArabic ? 'إعادة المحاولة' : 'Retry'}</span>
          </button>
        </div>
      ) : null}

      {teachingList.length === 0 && enrolledList.length === 0 && pendingList.length === 0 ? (
        <div className="card stack-sm" style={{ textAlign: 'center', padding: 36 }}>
          <Users size={34} style={{ margin: '0 auto', color: 'var(--primary)' }} />
          <strong className="card-title" style={{ margin: 0 }}>{copy.emptyChambersTitle}</strong>
          <p className="small muted" style={{ margin: '0 auto', maxWidth: 440 }}>{copy.emptyChambersDesc}</p>
        </div>
      ) : null}

      {teachingList.length > 0 ? (
        <section className="stack-sm">
          <h2 className="card-title" style={{ margin: 0 }}>{copy.teachingHeading}</h2>
          <div className="grid-2" style={{ gap: 12 }}>
            {teachingList.map((m) => (
              <div key={m.chamberId} className="card tutor-hub-card">
                <div className="stack-xs" style={{ gap: 3 }}>
                  <div className="row-between" style={{ gap: 8 }}>
                    <strong dir="auto">{m.title}</strong>
                    <span className="badge-pill" style={{ background: 'var(--primary-soft)', color: 'var(--primary)' }}>
                      {copy.roles[m.role]}
                    </span>
                  </div>
                  <span className="xs muted">
                    {m.languageMode !== 'AR' ? (
                      <>
                        <bdi dir="ltr">{m.cefrLevel}</bdi> ·{' '}
                      </>
                    ) : null}
                    {copy.langModes[m.languageMode]} · <bdi dir="ltr" className="mono">{m.joinCode}</bdi>
                  </span>
                </div>
                <div className="row" style={{ gap: 8, alignItems: 'center' }}>
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => {
                      setSelectedChamberId(m.chamberId);
                      setTab('OVERVIEW');
                    }}
                  >
                    {copy.openChamber}
                  </button>
                  <button
                    type="button"
                    className="btn btn-outline"
                    aria-label={copy.copyInviteLink}
                    onClick={() => void handleCopyInvite(m.joinCode)}
                  >
                    <Copy size={14} />
                  </button>
                  {m.role === 'TUTOR' ? (
                    <button
                      type="button"
                      className="btn-icon"
                      data-testid={`hub-delete-chamber-btn-${m.chamberId}`}
                      aria-label={`${copy.deleteChamber} ${m.title}`}
                      style={{ color: 'var(--secondary)', marginInlineStart: 'auto' }}
                      onClick={() =>
                        setChamberToDelete({
                          chamberId: m.chamberId,
                          title: m.title,
                          joinCode: m.joinCode,
                        })
                      }
                    >
                      <Trash2 size={15} />
                    </button>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {enrolledList.length > 0 ? (
        <section className="stack-sm">
          <h2 className="card-title" style={{ margin: 0 }}>{copy.enrolledHeading}</h2>
          <div className="grid-2" style={{ gap: 12 }}>
            {enrolledList.map((m) => (
              <div key={m.chamberId} className="card tutor-hub-card">
                <div className="stack-xs" style={{ gap: 3 }}>
                  <div className="row-between" style={{ gap: 8 }}>
                    <strong dir="auto">{m.title}</strong>
                    <span className="badge-pill">{copy.roles[m.role]}</span>
                  </div>
                  <span className="xs muted">
                    {m.tutorName}
                    {m.languageMode !== 'AR' ? (
                      <>
                        {' · '}
                        <bdi dir="ltr">{m.cefrLevel}</bdi>
                      </>
                    ) : null}
                    {' · '}
                    {copy.langModes[m.languageMode]}
                  </span>
                </div>
                <button
                  type="button"
                  className="btn btn-primary"
                  style={{ alignSelf: 'flex-start' }}
                  onClick={() => {
                    setSelectedChamberId(m.chamberId);
                    setTab('OVERVIEW');
                  }}
                >
                  {copy.openChamber}
                </button>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {pendingList.length > 0 ? (
        <section className="stack-sm">
          <h2 className="card-title" style={{ margin: 0 }}>{copy.pendingHeading}</h2>
          <div className="stack-xs">
            {pendingList.map((m) => (
              <div key={m.chamberId} className="card row-between" style={{ gap: 10, padding: '12px 14px' }}>
                <div className="stack-xs" style={{ gap: 2 }}>
                  <strong className="small" dir="auto">{m.title}</strong>
                  <span className="xs muted">
                    {m.tutorName} ·{' '}
                    {m.status === 'PENDING'
                      ? copy.awaitingApproval
                      : m.status === 'DECLINED'
                      ? copy.declinedLabel
                      : copy.removedLabel}
                  </span>
                </div>
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={() => void handleLeaveChamber(m.chamberId, true)}
                >
                  {isArabic ? 'إلغاء' : 'Cancel'}
                </button>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {createOpen ? (
        <CreateChamberModal
          isArabic={isArabic}
          defaultCefr={profile.learningLevel || 'B1'}
          onClose={() => setCreateOpen(false)}
          onCreate={handleCreateChamber}
        />
      ) : null}

      {joinOpen ? (
        <JoinChamberModal
          isArabic={isArabic}
          initialCode={joinInitialCode}
          onClose={() => {
            setJoinOpen(false);
            setJoinInitialCode('');
          }}
          onRequestJoin={handleRequestJoin}
        />
      ) : null}

      {chamberToDelete ? (
        <ConfirmDeleteModal
          isArabic={isArabic}
          title={copy.deleteChamberTitle}
          description={copy.deleteChamberDesc(chamberToDelete.title)}
          confirmLabel={copy.deleteChamberConfirm}
          busy={deletingChamber}
          testId="confirm-delete-chamber-modal"
          onCancel={() => setChamberToDelete(null)}
          onConfirm={handleConfirmDeleteChamber}
        />
      ) : null}
    </div>
  );
};
