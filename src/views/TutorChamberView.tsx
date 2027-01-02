import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BarChart3,
  BookOpen,
  ClipboardList,
  Copy,
  FileJson,
  FileQuestion,
  Gamepad2,
  GraduationCap,
  KeyRound,
  LogOut,
  Plus,
  QrCode,
  Radio,
  RefreshCw,
  Sparkles,
  Theater,
  Trash2,
  Upload,
  Users,
  AlertCircle,
  Check,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import type {
  ClassroomPlaylistItem,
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
  TutorPlaylistPreset,
  TutorQuiz,
  TutorQuizSubmission,
  TutorRoleplay,
  TutorStudentRecord,
} from '../types/tutor';
import {
  PENDING_JOIN_CODE_STORAGE_KEY,
  buildChamberInviteUrl,
  extractStudentRoleAssignments,
  formatTutorChamberError,
  isChamberManagerRole,
  resolvePendingJoinCode,
  shouldAttachChamberContentListeners,
} from '../utils/tutorChamber';
import { buildPlaylistFromLesson } from '../utils/lessonPlaylistLinks';
import {
  createLiveSessionRecord,
  createTutorChamber,
  deleteChamberPlaylistPreset,
  deleteTutorChamber,
  leaveChamber,
  requestToJoinChamber,
  saveChamberLesson,
  saveChamberPlaylistPreset,
  saveChamberQuiz,
  startServerLiveSession,
  subscribeChamber,
  subscribeChamberGameScores,
  subscribeChamberGames,
  subscribeChamberLessons,
  subscribeChamberPlaylistPresets,
  subscribeChamberQuizzes,
  subscribeChamberRoleplays,
  subscribeChamberRoster,
  subscribeChamberStudentRecords,
  subscribeLiveSessions,
  subscribeMyEnrollment,
  subscribeMyMemberships,
  subscribeMyStudentRecord,
  subscribeQuizSubmissions,
  quickReviewChamberJoinRequest,
  toggleLessonCompleted,
} from '../services/tutorChamberService';
import { canAccessDocs, canCreateChamber, canJoinTutorChamber } from '../utils/accountRole';
import { getTutorCopy } from '../components/tutor/tutorCopy';
import {
  ConfirmDeleteModal,
  CreateChamberModal,
  JoinChamberModal,
  StartSessionModal,
} from '../components/tutor/ChamberModals';
import { getStudentStatusLabel } from '../components/tutor/StudentRecordModal';
import { getLatestSessionWithNextSteps } from '../utils/afterClassHelpers';

const ChamberLessonsTab = lazy(() =>
  import('../components/tutor/ChamberLessonsTab').then((m) => ({ default: m.ChamberLessonsTab })),
);
const ChamberVocabsTab = lazy(() =>
  import('../components/tutor/ChamberVocabsTab').then((m) => ({ default: m.ChamberVocabsTab })),
);
const ChamberPlaylistsTab = lazy(() =>
  import('../components/tutor/ChamberPlaylistsTab').then((m) => ({ default: m.ChamberPlaylistsTab })),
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
const TutorPackIOModal = lazy(() =>
  import('../components/tutor/TutorPackIOModal').then((m) => ({
    default: m.TutorPackIOModal,
  })),
);
const LiveSessionRecapModal = lazy(() =>
  import('../components/tutor/LiveSessionRecapModal').then((m) => ({
    default: m.LiveSessionRecapModal,
  })),
);
const StudentNextStepsCard = lazy(() =>
  import('../components/tutor/StudentNextStepsCard').then((m) => ({
    default: m.StudentNextStepsCard,
  })),
);
const ChamberQrModal = lazy(() =>
  import('../components/tutor/ChamberQrModal').then((m) => ({
    default: m.ChamberQrModal,
  })),
);

const TabLoadingFallback: React.FC = () => (
  <div className="card tutor-chunk-skeleton" style={{ minHeight: 160, padding: 24 }} role="status" aria-live="polite">
    <span className="small muted">...</span>
  </div>
);

type ChamberTab = 'OVERVIEW' | 'LESSONS' | 'VOCABS' | 'PLAYLISTS' | 'QUIZZES' | 'GAMES' | 'ROLEPLAYS' | 'ROSTER' | 'PROGRESS' | 'HISTORY';

export const TutorChamberView: React.FC = () => {
  const {
    currentUid,
    profile,
    accountRole,
    setRolePickerOpen,
    pendingJoinRequests,
    isOfflineMode,
    isArabic,
    toast,
    signInWithGoogle,
    navigate,
  } = useApp();
  const copy = getTutorCopy(isArabic);
  const isSignedIn = Boolean(currentUid && !isOfflineMode);
  const allowCreateChamber = canCreateChamber(accountRole);
  const allowDocs = canAccessDocs(accountRole, isSignedIn);
  const allowJoinChamber = canJoinTutorChamber(accountRole);
  const [reviewingKey, setReviewingKey] = useState<string | null>(null);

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
  const [playlistPresets, setPlaylistPresets] = useState<TutorPlaylistPreset[]>([]);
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
  const [pendingGame, setPendingGame] = useState<TutorGamePack | null>(null);
  const [pendingPlaylistLesson, setPendingPlaylistLesson] = useState<TutorLesson | null>(null);
  const [pendingPlaylistItems, setPendingPlaylistItems] = useState<ClassroomPlaylistItem[] | null>(null);
  const [quizFilterLessonId, setQuizFilterLessonId] = useState<string>('');
  const [pendingLiveTool, setPendingLiveTool] = useState<'POLL' | 'QUIZ' | 'GAME' | null>(null);
  const [quickPackOpen, setQuickPackOpen] = useState(false);
  const [quickPackRaw, setQuickPackRaw] = useState('');
  const [quickPackFileName, setQuickPackFileName] = useState('');
  const [quickPackDragging, setQuickPackDragging] = useState(false);
  const [qrModalTarget, setQrModalTarget] = useState<{
    chamberTitle: string;
    joinCode: string;
    liveSessionTitle?: string;
  } | null>(null);
  const quickPackInputRef = React.useRef<HTMLInputElement | null>(null);

  // Detect invite URL ?view=tutor&join=ABCDEF and preserve across Google sign-in
  useEffect(() => {
    if (typeof window === 'undefined') return;
    let stored: string | null = null;
    try {
      stored = window.sessionStorage.getItem(PENDING_JOIN_CODE_STORAGE_KEY);
    } catch {
      // Ignore storage access errors
    }
    const code = resolvePendingJoinCode(window.location.search, stored);
    if (code) {
      setJoinInitialCode(code);
      try {
        window.sessionStorage.setItem(PENDING_JOIN_CODE_STORAGE_KEY, code);
      } catch {
        // Ignore storage access errors
      }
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
        setMembershipsError(formatTutorChamberError(err, isArabic, undefined, { context: 'MEMBERSHIPS' }));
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
  const isManagerRef = useRef(isManager);
  useEffect(() => {
    isManagerRef.current = isManager;
  }, [isManager]);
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
        setChamberSyncError(formatTutorChamberError(err, isArabic, undefined, { isManager: isManagerRef.current }));
      },
    );

    const unsubMine = subscribeMyEnrollment(
      selectedChamberId,
      currentUid,
      (enrollment) => {
        setMyEnrollment(enrollment);
      },
      (err) => {
        setSubSyncError((prev) =>
          prev || formatTutorChamberError(err, isArabic, undefined, { isManager: isManagerRef.current }),
        );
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
      setPlaylistPresets([]);
      return;
    }

    setSubSyncError('');
    const handleSubError = (err: unknown) => {
      setSubSyncError((prev) =>
        prev || formatTutorChamberError(err, isArabic, undefined, { isManager }),
      );
    };

    const unsubLessons = subscribeChamberLessons(selectedChamberId, isManager, setLessons, handleSubError);
    const unsubQuizzes = subscribeChamberQuizzes(selectedChamberId, isManager, setQuizzes, handleSubError);
    const unsubGames = subscribeChamberGames(selectedChamberId, isManager, setGames, handleSubError);
    const unsubGameScores = subscribeChamberGameScores(selectedChamberId, setGameScores, handleSubError);
    const unsubRoleplays = subscribeChamberRoleplays(selectedChamberId, isManager, setRoleplays, handleSubError);
    const unsubSubs = subscribeQuizSubmissions(selectedChamberId, currentUid, isManager, setSubmissions, handleSubError);
    const unsubSessions = subscribeLiveSessions(selectedChamberId, setSessions, handleSubError);
    const unsubPresets = isManager
      ? subscribeChamberPlaylistPresets(selectedChamberId, setPlaylistPresets, handleSubError)
      : () => {
          setPlaylistPresets([]);
        };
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
      unsubPresets();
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

  const handleInitialGameLaunched = useCallback(() => {
    setPendingGame(null);
  }, []);

  const handleInitialPlaylistLessonLoaded = useCallback(() => {
    setPendingPlaylistLesson(null);
  }, []);

  const handleInitialPlaylistItemsLoaded = useCallback(() => {
    setPendingPlaylistItems(null);
  }, []);

  const handleInitialToolHandled = useCallback(() => {
    setPendingLiveTool(null);
  }, []);

  const handleQuickLaunchTool = useCallback(
    (tool: 'POLL' | 'QUIZ' | 'GAME') => {
      setPendingLiveTool(tool);
      if (activeLiveSession) {
        setInLiveSession(activeLiveSession);
      } else {
        setStartSessionOpen(true);
      }
    },
    [activeLiveSession],
  );

  const [starterPackOpen, setStarterPackOpen] = useState(false);
  const [latestRecap, setLatestRecap] = useState<LiveSessionRecapPayload | null>(null);

  const handleExitLiveSession = useCallback(() => {
    setPendingRoleplay(null);
    setPendingGame(null);
    setPendingPlaylistLesson(null);
    setPendingPlaylistItems(null);
    setPendingLiveTool(null);
    setInLiveSession(null);
  }, []);

  const handleSessionEndedRecap = useCallback((recap: LiveSessionRecapPayload) => {
    setLatestRecap(recap);
  }, []);

  const handleAutoCompleteLesson = useCallback(async (lessonId: string, reason: 'QUIZ' | 'VOCAB') => {
    if (!activeChamber || !currentUid || isManager) return;
    const existing = myEnrollment?.completedLessonIds || [];
    if (existing.includes(lessonId)) return;
    try {
      await toggleLessonCompleted({
        chamberId: activeChamber.id,
        memberUid: currentUid,
        displayName: profile.displayName || 'Learner',
        currentCompletedIds: existing,
        lessonId,
      });
      toast(
        reason === 'QUIZ'
          ? (isArabic
              ? 'تم إكمال الدرس تلقائياً بعد اجتياز الاختبار!'
              : 'Lesson auto-completed after passing the quiz!')
          : (isArabic
              ? 'تم إكمال الدرس تلقائياً بعد إتقان كل المفردات!'
              : 'Lesson auto-completed after mastering all vocab!'),
        'badge',
      );
    } catch {
      // silent fallback; local mastery stays saved
    }
  }, [activeChamber, currentUid, isManager, myEnrollment?.completedLessonIds, profile.displayName, isArabic, toast]);

  const handleStartLive = useCallback(async (
    title: string,
    studentCanWrite: boolean,
    presetItems?: ClassroomPlaylistItem[],
  ) => {
    if (!activeChamber || !currentUid) return;
    const ses = await createLiveSessionRecord({
      chamberId: activeChamber.id,
      hostUid: currentUid,
      hostName: profile.displayName || 'Tutor',
      title,
      studentCanWrite,
      playlistItems: presetItems,
    });
    void startServerLiveSession({
      chamberId: activeChamber.id,
      sessionId: ses.id,
      studentCanWrite,
      initialPlaylistItems: presetItems,
    })
      .then((res) => {
        if (res.error && res.code && res.code !== 'AUDIO_NOT_CONFIGURED') {
          toast(formatTutorChamberError(res.error, isArabic, undefined, { isManager: true }), 'error');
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

          <div className="qr-pending-cta-group">
            {joinInitialCode ? (
              <div className="qr-pending-banner" role="status" data-testid="tutor-pending-join-banner">
                <QrCode size={16} aria-hidden="true" />
                <span className="xs" style={{ fontWeight: 700 }}>
                  {copy.qrPendingBanner(joinInitialCode)}
                </span>
              </div>
            ) : null}
            <button
              type="button"
              className="btn btn-primary tutor-hero-cta"
              onClick={() => void signInWithGoogle()}
            >
              {copy.signInGoogleBtn}
            </button>
          </div>
        </section>

        <section className="tutor-cards-grid">
          {copy.featureCards.map((fc) => (
            <div key={fc.title} className="card tutor-feature-card">
              <div className="row" style={{ gap: 10, alignItems: 'center' }}>
                <span className="tutor-feature-icon" aria-hidden="true">{fc.icon}</span>
                <strong className="small" style={{ overflowWrap: 'anywhere', minWidth: 0 }}>{fc.title}</strong>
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
          games={games}
          roleplays={roleplays}
          playlistPresets={playlistPresets}
          roster={roster}
          studentRecords={studentRecords}
          initialRoleplay={pendingRoleplay}
          onInitialRoleplayLaunched={handleInitialRoleplayLaunched}
          initialGame={pendingGame}
          onInitialGameLaunched={handleInitialGameLaunched}
          initialPlaylistLesson={pendingPlaylistLesson}
          onInitialPlaylistLessonLoaded={handleInitialPlaylistLessonLoaded}
          initialPlaylistItems={pendingPlaylistItems}
          onInitialPlaylistItemsLoaded={handleInitialPlaylistItemsLoaded}
          initialTool={pendingLiveTool}
          onInitialToolHandled={handleInitialToolHandled}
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
          <div className="card tutor-empty-card">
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
        <div className="card tutor-empty-card">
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
          <div className="tutor-detail-topbar">
            <button
              type="button"
              className="btn btn-outline"
              style={{ minHeight: 40 }}
              onClick={() => setSelectedChamberId(null)}
            >
              <BackIcon size={15} />
              <span>{copy.backToHub}</span>
            </button>

            <div className="tutor-detail-actions">
              <button
                type="button"
                className="btn btn-outline"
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
                onClick={() => void handleCopyInvite(activeChamber.joinCode)}
              >
                <span>{copy.copyInviteLink}</span>
              </button>
              <button
                type="button"
                className="btn btn-outline"
                data-testid="tutor-detail-qr-btn"
                aria-label={copy.showQrCode}
                title={copy.showQrCode}
                onClick={() =>
                  setQrModalTarget({
                    chamberTitle: activeChamber.title,
                    joinCode: activeChamber.joinCode,
                    liveSessionTitle: activeLiveSession?.title,
                  })
                }
              >
                <QrCode size={15} />
                <span>{copy.showQrCode}</span>
              </button>
              {activeLiveSession ? (
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => setInLiveSession(activeLiveSession)}
                >
                  <span className="tutor-live-dot" aria-hidden="true" />
                  <span>{copy.joinLiveSession}</span>
                </button>
              ) : isManager ? (
                <button
                  type="button"
                  className="btn btn-primary"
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
                  style={{ color: 'var(--secondary)', width: 40, height: 40, minHeight: 40 }}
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

          <div className="stack-xs" style={{ gap: 6 }}>
            <div className="row" style={{ gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              <h1
                className="display-title"
                style={{ margin: 0, fontSize: '1.48rem', overflowWrap: 'anywhere' }}
                dir="auto"
              >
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
            <div className="tutor-meta-chips">
              {activeChamber.languageMode !== 'AR' ? (
                <span className="tutor-meta-chip">
                  <bdi dir="ltr">{activeChamber.cefrLevel}</bdi>
                </span>
              ) : null}
              <span className="tutor-meta-chip">{copy.langModes[activeChamber.languageMode]}</span>
              <span className="tutor-meta-chip">
                <Users size={12} />
                <span>{copy.membersCount(activeChamber.memberCount)}</span>
              </span>
              {activeChamber.scheduleNote ? (
                <span className="tutor-meta-chip" dir="auto">{activeChamber.scheduleNote}</span>
              ) : null}
            </div>
            {activeChamber.description ? (
              <p className="small muted" style={{ margin: '2px 0 0', lineHeight: 1.55 }} dir="auto">{activeChamber.description}</p>
            ) : null}
          </div>

          {/* Quick Actions Bar for instant live polls, quizzes & games */}
          <div
            className="tutor-hero-quickbar"
            role="toolbar"
            aria-label={isArabic ? 'إجراءات سريعة للبث المباشر' : 'Quick live actions'}
            data-testid="tutor-hero-quick-actions"
          >
            <span className="tutor-hero-quick-label">
              <Sparkles size={13} aria-hidden="true" />
              <span>{isArabic ? 'وصول سريع' : 'Quick Live'}</span>
            </span>

            {isManager ? (
              <>
                <button
                  type="button"
                  className="tutor-hero-quick-btn is-poll"
                  data-testid="hero-quick-poll-btn"
                  onClick={() => handleQuickLaunchTool('POLL')}
                >
                  <BarChart3 size={15} aria-hidden="true" />
                  <span>{isArabic ? 'تصويت مباشر' : 'Live Poll'}</span>
                </button>
                <button
                  type="button"
                  className="tutor-hero-quick-btn is-quiz"
                  data-testid="hero-quick-quiz-btn"
                  onClick={() => handleQuickLaunchTool('QUIZ')}
                >
                  <FileQuestion size={15} aria-hidden="true" />
                  <span>{isArabic ? 'اختبار مباشر' : 'Live Quiz'}</span>
                  {quizzes.length > 0 ? (
                    <bdi dir="ltr" className="tutor-hero-quick-count mono tabular-nums">
                      {quizzes.length}
                    </bdi>
                  ) : null}
                </button>
                <button
                  type="button"
                  className="tutor-hero-quick-btn is-game"
                  data-testid="hero-quick-game-btn"
                  onClick={() => handleQuickLaunchTool('GAME')}
                >
                  <Gamepad2 size={15} aria-hidden="true" />
                  <span>{isArabic ? 'لعبة مباشرة' : 'Live Game'}</span>
                  {games.length > 0 ? (
                    <bdi dir="ltr" className="tutor-hero-quick-count mono tabular-nums">
                      {games.length}
                    </bdi>
                  ) : null}
                </button>
                <span className="tutor-hero-quick-hint">
                  {activeLiveSession ? (
                    <>
                      <span className="tutor-live-dot" aria-hidden="true" />
                      <span>{isArabic ? 'يفتح داخل الجلسة النشطة' : 'Opens in active class'}</span>
                    </>
                  ) : (
                    <>
                      <Radio size={12} aria-hidden="true" />
                      <span>{isArabic ? 'يبدأ جلسة مباشرة فوراً' : 'Starts a live session'}</span>
                    </>
                  )}
                </span>
              </>
            ) : (
              <>
                {activeLiveSession ? (
                  <button
                    type="button"
                    className="tutor-hero-quick-btn is-poll"
                    data-testid="hero-quick-join-live-btn"
                    onClick={() => setInLiveSession(activeLiveSession)}
                  >
                    <span className="tutor-live-dot" aria-hidden="true" />
                    <span>{isArabic ? 'انضم للتصويت والجلسة' : 'Join Live Polls & Class'}</span>
                  </button>
                ) : null}
                <button
                  type="button"
                  className="tutor-hero-quick-btn is-quiz"
                  data-testid="hero-quick-quiz-tab-btn"
                  onClick={() => setTab('QUIZZES')}
                >
                  <FileQuestion size={15} aria-hidden="true" />
                  <span>{copy.tabs.quizzes}</span>
                  {quizzes.length > 0 ? (
                    <bdi dir="ltr" className="tutor-hero-quick-count mono tabular-nums">
                      {quizzes.length}
                    </bdi>
                  ) : null}
                </button>
                <button
                  type="button"
                  className="tutor-hero-quick-btn is-game"
                  data-testid="hero-quick-game-tab-btn"
                  onClick={() => setTab('GAMES')}
                >
                  <Gamepad2 size={15} aria-hidden="true" />
                  <span>{copy.tabs.games}</span>
                  {games.length > 0 ? (
                    <bdi dir="ltr" className="tutor-hero-quick-count mono tabular-nums">
                      {games.length}
                    </bdi>
                  ) : null}
                </button>
              </>
            )}
          </div>

          <div className="tutor-tab-rail" role="tablist">
            {([
              { id: 'OVERVIEW', label: copy.tabs.overview },
              { id: 'LESSONS', label: `${copy.tabs.lessons} (${lessons.length})` },
              {
                id: 'VOCABS' as ChamberTab,
                label: `${copy.tabs.vocabs} (${lessons.reduce((sum, l) => sum + (Array.isArray(l.vocab) ? l.vocab.length : 0), 0)})`,
              },
              ...(isManager
                ? [{ id: 'PLAYLISTS' as ChamberTab, label: `${copy.tabs.playlists} (${playlistPresets.length})` }]
                : []),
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
            {(() => {
              const latestNext = getLatestSessionWithNextSteps(sessions);
              const hasNext =
                latestNext &&
                ((latestNext.afterClassSummary && latestNext.afterClassSummary.trim()) ||
                  (latestNext.homeworkItems && latestNext.homeworkItems.length > 0));
              if (!hasNext || !latestNext) return null;
              return (
                <Suspense fallback={null}>
                  <StudentNextStepsCard
                    chamberId={activeChamber.id}
                    currentUid={currentUid!}
                    session={latestNext}
                    completedLessonIds={myEnrollment?.completedLessonIds || []}
                    submissions={submissions}
                    isManager={isManager}
                    isArabic={isArabic}
                    onNavigateTab={(nextTab) => setTab(nextTab)}
                    onEditHomework={(ses) =>
                      setLatestRecap({
                        sessionId: ses.id,
                        title: ses.title,
                        startedAtMs: ses.startedAtMs || 0,
                        endedAtMs: ses.endedAtMs || Date.now(),
                        sharedNotes: ses.sharedNotes,
                        boardStrokeCount: 0,
                        attendeeNames: ses.attendeeNames,
                        updatedStudentCount: 0,
                        updatedStudentNames: [],
                        afterClassSummary: ses.afterClassSummary,
                        homeworkItems: ses.homeworkItems,
                      })
                    }
                  />
                </Suspense>
              );
            })()}
            {/* KPI summary row */}
            <div className="tutor-kpi-grid tutor-kpi-grid--5">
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
                  <div className="row" style={{ gap: 6, alignItems: 'center', color: 'var(--primary)' }}>
                    <GraduationCap size={16} />
                    <span className="xs muted">{isArabic ? 'نسبة إكمال الدروس' : 'My Progress'}</span>
                  </div>
                  <strong className="tutor-kpi-value mono tabular-nums">{myCompletionPct}%</strong>
                </button>
              )}
            </div>

            {isManager ? (
              <div className="card tutor-overview-card">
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

            <div className="tutor-cards-grid">
              <div className="card tutor-overview-card">
                <div className="row-between" style={{ gap: 8, flexWrap: 'wrap' }}>
                  <strong className="small">
                    {isManager
                      ? isArabic ? 'حالة الجلسة المباشرة' : 'Live Classroom'
                      : isArabic ? 'سجلي مع المعلم' : 'My Saved Tutor Record'}
                  </strong>
                  {activeLiveSession ? (
                    <span className="badge-pill" style={{ background: 'var(--secondary-soft)', color: 'var(--on-secondary-soft)' }}>
                      <span className="tutor-live-dot" aria-hidden="true" /> {copy.liveNow}
                    </span>
                  ) : null}
                </div>

                {isManager ? (
                  <div className="stack-xs" style={{ gap: 8 }}>
                    <span className="xs muted" style={{ lineHeight: 1.55 }}>
                      {activeLiveSession
                        ? isArabic
                          ? `جلسة "${activeLiveSession.title}" نشطة الآن ويمكن للطلاب الانضمام فوراً.`
                          : `"${activeLiveSession.title}" is live right now for students to join.`
                        : isArabic
                        ? 'ابدأ حصة مباشرة بالصوت والسبورة والألعاب التفاعلية مع طلابك.'
                        : 'Start a live audio session with the whiteboard, roleplays, and synced games.'}
                    </span>
                    <div className="tutor-meta-chips">
                      <span className="tutor-meta-chip">
                        <Users size={12} />
                        <span>{approvedStudentsCount} {isArabic ? 'طالب' : approvedStudentsCount === 1 ? 'student' : 'students'}</span>
                      </span>
                      {pendingRosterCount > 0 ? (
                        <button
                          type="button"
                          className="tutor-meta-chip"
                          style={{
                            cursor: 'pointer',
                            borderColor: 'var(--accent)',
                            background: 'var(--accent-soft)',
                            color: 'var(--on-accent-soft)',
                          }}
                          onClick={() => setTab('ROSTER')}
                        >
                          <span>{copy.pendingBadge(pendingRosterCount)}</span>
                        </button>
                      ) : null}
                    </div>
                  </div>
                ) : (
                  <div className="stack-xs" style={{ gap: 8 }}>
                    <div className="tutor-meta-chips">
                      {myStudentRecord ? (
                        <span className={`tutor-status-badge is-${myStudentRecord.statusTag.toLowerCase()}`}>
                          {getStudentStatusLabel(myStudentRecord.statusTag, isArabic)}
                        </span>
                      ) : null}
                      <span className="tutor-meta-chip">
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
                            className="surface-soft tutor-role-assignment-btn"
                            onClick={() => setTab('ROLEPLAYS')}
                          >
                            <span className="xs strong" dir="auto" style={{ minWidth: 0, flex: '1 1 120px', overflowWrap: 'anywhere' }}>
                              {entry.roleplayTitle}
                            </span>
                            <span className="badge-pill" style={{ background: 'var(--primary-soft)', color: 'var(--primary)', flexShrink: 0 }} dir="auto">
                              {entry.roleName}
                            </span>
                          </button>
                        ))}
                      </div>
                    ) : null}
                  </div>
                )}

                {activeLiveSession || isManager ? (
                  <div className="tutor-card-footer">
                    {activeLiveSession ? (
                      <button type="button" className="btn btn-primary" onClick={() => setInLiveSession(activeLiveSession)}>
                        <span className="tutor-live-dot" aria-hidden="true" />
                        <span>{copy.liveNow}: {activeLiveSession.title}</span>
                      </button>
                    ) : (
                      <button type="button" className="btn btn-primary" onClick={() => setStartSessionOpen(true)}>
                        <Radio size={15} />
                        <span>{copy.startLiveSession}</span>
                      </button>
                    )}
                  </div>
                ) : null}
              </div>

              <div className="card tutor-overview-card">
                <strong className="small">{isArabic ? 'مشاركة القاعة' : 'Invite Students'}</strong>
                <div className="surface-soft tutor-invite-code-box">
                  <span className="mono tabular-nums" dir="ltr" style={{ fontSize: '1.35rem', fontWeight: 800, letterSpacing: '0.16em' }}>
                    {activeChamber.joinCode}
                  </span>
                  <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="btn btn-outline"
                      style={{ minHeight: 38 }}
                      onClick={() => void handleCopyInvite(activeChamber.joinCode)}
                    >
                      <Copy size={14} />
                      <span>{copy.copyInviteLink}</span>
                    </button>
                    <button
                      type="button"
                      className="btn btn-primary"
                      style={{ minHeight: 38 }}
                      data-testid="tutor-overview-qr-btn"
                      onClick={() =>
                        setQrModalTarget({
                          chamberTitle: activeChamber.title,
                          joinCode: activeChamber.joinCode,
                          liveSessionTitle: activeLiveSession?.title,
                        })
                      }
                    >
                      <QrCode size={14} />
                      <span>{copy.showQrCode}</span>
                    </button>
                  </div>
                </div>
                <span className="xs muted" style={{ lineHeight: 1.5 }}>
                  {isArabic
                    ? 'شارك رمز الدخول أو رابط الدعوة مع طلابك لإرسال طلبات الانضمام.'
                    : 'Share the join code or invite link so learners can request access.'}
                </span>
                {!isManager || isOwner ? (
                  <div className="tutor-card-footer">
                    {!isManager ? (
                      <button
                        type="button"
                        className="btn btn-outline"
                        style={{ color: 'var(--secondary)' }}
                        onClick={() => void handleLeaveChamber(activeChamber.id, false)}
                      >
                        <LogOut size={14} />
                        <span>{copy.leaveChamber}</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="btn btn-outline"
                        style={{ color: 'var(--secondary)' }}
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
                    )}
                  </div>
                ) : null}
              </div>
            </div>

            {isManager ? (
              <div
                className={`pack-quick-dropzone${quickPackDragging ? ' is-dragging' : ''}`}
                role="button"
                tabIndex={0}
                data-testid="chamber-quick-setup-dropzone"
                onDragOver={(e) => {
                  e.preventDefault();
                  setQuickPackDragging(true);
                }}
                onDragLeave={() => setQuickPackDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setQuickPackDragging(false);
                  const file = e.dataTransfer.files?.[0];
                  if (!file) return;
                  const reader = new FileReader();
                  reader.onload = () => {
                    setQuickPackRaw(String(reader.result || ''));
                    setQuickPackFileName(file.name);
                    setQuickPackOpen(true);
                  };
                  reader.readAsText(file, 'utf-8');
                }}
                onClick={() => quickPackInputRef.current?.click()}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    quickPackInputRef.current?.click();
                  }
                }}
              >
                <div className="row" style={{ gap: 10, alignItems: 'center', minWidth: 0, flex: '1 1 220px' }}>
                  <FileJson size={22} style={{ color: 'var(--primary)', flexShrink: 0 }} aria-hidden="true" />
                  <div className="stack-xs" style={{ gap: 2, minWidth: 0 }}>
                    <strong className="small">
                      {isArabic
                        ? 'إعداد سريع للقاعة بملف .lingoclub.json'
                        : 'Instant Classroom Setup (.lingoclub.json)'}
                    </strong>
                    <span className="xs muted">
                      {isArabic
                        ? 'اسحب وأفلت ملف حزمة دروس أو اختبارات هنا لفحصه واستيراده فوراً.'
                        : 'Drop a lesson or bundle pack here to validate JSON and import in one click.'}
                    </span>
                  </div>
                </div>
                <span className="btn btn-outline" style={{ minHeight: 38, pointerEvents: 'none' }}>
                  <Upload size={14} aria-hidden="true" />
                  <span>{isArabic ? 'اختيار ملف' : 'Browse / Validate'}</span>
                </span>
                <input
                  ref={quickPackInputRef}
                  type="file"
                  accept=".json,.lingoclub.json,application/json"
                  style={{ display: 'none' }}
                  data-testid="chamber-quick-setup-file-input"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (!file) return;
                    const reader = new FileReader();
                    reader.onload = () => {
                      setQuickPackRaw(String(reader.result || ''));
                      setQuickPackFileName(file.name);
                      setQuickPackOpen(true);
                    };
                    reader.readAsText(file, 'utf-8');
                  }}
                />
              </div>
            ) : null}

            {isManager && playlistPresets.length > 0 ? (
              <div className="card stack-sm" data-testid="chamber-playlist-presets-card">
                <div className="row-between" style={{ flexWrap: 'wrap', gap: 8 }}>
                  <div className="row" style={{ gap: 8, alignItems: 'center' }}>
                    <ClipboardList size={18} style={{ color: 'var(--primary)', flexShrink: 0 }} aria-hidden="true" />
                    <h3 className="card-title" style={{ margin: 0, fontSize: '1rem' }}>
                      {isArabic ? 'قوائم الجلسة المحفوظة' : 'Saved Session Presets'}
                    </h3>
                  </div>
                  <div className="row" style={{ gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                    <span className="xs muted">
                      {playlistPresets.length}{' '}
                      {isArabic ? 'جاهز للإطلاق' : playlistPresets.length === 1 ? 'preset ready' : 'presets ready'}
                    </span>
                    <button
                      type="button"
                      className="btn btn-outline"
                      style={{ minHeight: 34, padding: '2px 10px', fontSize: 12 }}
                      data-testid="overview-manage-playlists-btn"
                      onClick={() => setTab('PLAYLISTS')}
                    >
                      {isArabic ? 'إدارة الكل' : 'Manage All'}
                    </button>
                  </div>
                </div>
                <div className="stack-xs">
                  {playlistPresets.map((preset) => (
                    <div
                      key={preset.id}
                      className="row-between"
                      style={{
                        gap: 10,
                        flexWrap: 'wrap',
                        padding: '10px 12px',
                        borderRadius: 'var(--radius-sm)',
                        border: '1px solid var(--border)',
                        background: 'var(--surface-2)',
                      }}
                      data-testid={`playlist-preset-row-${preset.id}`}
                    >
                      <div className="stack-xs" style={{ gap: 2, minWidth: 0, flex: '1 1 180px' }}>
                        <strong className="small" dir="auto">{preset.title}</strong>
                        <span className="xs muted">
                          {preset.items.length}{' '}
                          {isArabic ? 'عنصر' : preset.items.length === 1 ? 'item' : 'items'}
                        </span>
                      </div>
                      <div className="row" style={{ gap: 6, flexShrink: 0 }}>
                        <button
                          type="button"
                          className="btn btn-primary"
                          style={{ minHeight: 40 }}
                          data-testid={`launch-preset-btn-${preset.id}`}
                          onClick={() => {
                            if (activeLiveSession) {
                              toast(
                                isArabic
                                  ? 'توجد جلسة مباشرة حالية بالفعل. انضم إليها أو أنهِها أولاً.'
                                  : 'A live session is already running. Join or end it first.',
                                'info',
                              );
                              return;
                            }
                            void handleStartLive(preset.title, activeChamber.studentWriteDefault, preset.items);
                          }}
                        >
                          <Radio size={14} aria-hidden="true" />
                          <span>{isArabic ? 'إطلاق' : 'Launch'}</span>
                        </button>
                        <button
                          type="button"
                          className="btn-icon"
                          aria-label={isArabic ? `حذف ${preset.title}` : `Delete ${preset.title}`}
                          style={{ minWidth: 40, minHeight: 40, color: 'var(--secondary)' }}
                          data-testid={`delete-preset-btn-${preset.id}`}
                          onClick={() => {
                            void deleteChamberPlaylistPreset(activeChamber.id, preset.id)
                              .then(() => {
                                toast(
                                  isArabic ? 'تم حذف القائمة المحفوظة.' : 'Playlist preset deleted.',
                                  'info',
                                );
                              })
                              .catch((err) => {
                                toast(formatTutorChamberError(err, isArabic, undefined, { isManager: true }), 'error');
                              });
                          }}
                        >
                          <Trash2 size={15} aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        ) : null}

        {tab !== 'OVERVIEW' ? (
          <Suspense fallback={<TabLoadingFallback />}>
            {tab === 'LESSONS' ? (
              <ChamberLessonsTab
                chamberId={activeChamber.id}
                chamberTitle={activeChamber.title}
                currentUid={currentUid!}
                displayName={profile.displayName || 'Learner'}
                isManager={isManager}
                isArabic={isArabic}
                lessons={lessons}
                quizzes={quizzes}
                games={games}
                roleplays={roleplays}
                presets={playlistPresets}
                submissions={submissions}
                gameScores={gameScores}
                completedLessonIds={myEnrollment?.completedLessonIds || []}
                onOpenQuizzes={(lessonId) => {
                  setQuizFilterLessonId(lessonId || '');
                  setTab('QUIZZES');
                }}
                onOpenGames={() => setTab('GAMES')}
                onAutoCompleteLesson={handleAutoCompleteLesson}
                onSaveLessonPreset={
                  isManager
                    ? async (lesson, linkedQuizzes, linkedGames, linkedRoleplays) => {
                        const items = buildPlaylistFromLesson(lesson, linkedQuizzes, {
                          authorUid: currentUid!,
                          revealImmediately: true,
                          linkedGames,
                          linkedRoleplays,
                          isArabic,
                        });
                        await saveChamberPlaylistPreset({
                          chamberId: activeChamber.id,
                          authorUid: currentUid!,
                          title: lesson.title.slice(0, 80),
                          linkedLessonId: lesson.id,
                          items,
                        });
                        toast(
                          isArabic
                            ? `تم حفظ قائمة "${lesson.title}" (${items.length} خطوات)!`
                            : `Saved "${lesson.title}" playlist preset (${items.length} steps)!`,
                          'badge',
                        );
                      }
                    : undefined
                }
                onStartLiveWithLesson={
                  isManager
                    ? (lesson, linkedQuizzes, linkedGames, linkedRoleplays) => {
                        if (activeLiveSession) {
                          setPendingPlaylistLesson(lesson);
                          setInLiveSession(activeLiveSession);
                        } else {
                          const items = buildPlaylistFromLesson(lesson, linkedQuizzes, {
                            authorUid: currentUid!,
                            revealImmediately: true,
                            linkedGames,
                            linkedRoleplays,
                            isArabic,
                          });
                          void handleStartLive(
                            lesson.title.slice(0, 80),
                            activeChamber.studentWriteDefault,
                            items,
                          );
                        }
                      }
                    : undefined
                }
                toast={toast}
              />
            ) : null}

            {tab === 'VOCABS' ? (
              <ChamberVocabsTab
                chamberId={activeChamber.id}
                chamberTitle={activeChamber.title}
                currentUid={currentUid!}
                isManager={isManager}
                isArabic={isArabic}
                lessons={lessons}
                quizzes={quizzes}
                games={games}
                roleplays={roleplays}
                presets={playlistPresets}
                onOpenLessons={() => setTab('LESSONS')}
                toast={toast}
              />
            ) : null}

            {tab === 'PLAYLISTS' && isManager ? (
              <ChamberPlaylistsTab
                chamberId={activeChamber.id}
                currentUid={currentUid!}
                isArabic={isArabic}
                hasActiveSession={Boolean(activeLiveSession)}
                lessons={lessons}
                quizzes={quizzes}
                games={games}
                roleplays={roleplays}
                presets={playlistPresets}
                onLaunchCombined={(title, items) => {
                  if (activeLiveSession) {
                    setPendingPlaylistItems(items);
                    setInLiveSession(activeLiveSession);
                  } else {
                    void handleStartLive(title, activeChamber.studentWriteDefault, items);
                  }
                }}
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
                filterLessonId={quizFilterLessonId}
                onFilterLessonChange={setQuizFilterLessonId}
                onAutoCompleteLesson={handleAutoCompleteLesson}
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
                onStartLiveWithGame={(gm) => {
                  setPendingGame(gm);
                  if (activeLiveSession) {
                    setInLiveSession(activeLiveSession);
                  } else {
                    setStartSessionOpen(true);
                  }
                }}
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
                isManager={isManager}
                isArabic={isArabic}
                onEditHomework={(ses) =>
                  setLatestRecap({
                    sessionId: ses.id,
                    title: ses.title,
                    startedAtMs: ses.startedAtMs || 0,
                    endedAtMs: ses.endedAtMs || Date.now(),
                    sharedNotes: ses.sharedNotes,
                    boardStrokeCount: 0,
                    attendeeNames: ses.attendeeNames,
                    updatedStudentCount: 0,
                    updatedStudentNames: [],
                    afterClassSummary: ses.afterClassSummary,
                    homeworkItems: ses.homeworkItems,
                  })
                }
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
            presets={playlistPresets}
            lessons={lessons}
            onClose={() => {
              setStartSessionOpen(false);
              setPendingRoleplay(null);
              setPendingGame(null);
              setPendingLiveTool(null);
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
              chamberId={activeChamber.id}
              chamberTitle={activeChamber.title}
              languageMode={activeChamber.languageMode}
              recap={latestRecap}
              isManager={isManager}
              isArabic={isArabic}
              lessons={lessons}
              quizzes={quizzes}
              roleplays={roleplays}
              games={games}
              onClose={() => setLatestRecap(null)}
              onOpenStudentRecords={() => setTab('PROGRESS')}
              onOpenHistory={() => setTab('HISTORY')}
              onOpenOverview={() => setTab('OVERVIEW')}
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

        {quickPackOpen ? (
          <Suspense fallback={null}>
            <TutorPackIOModal
              mode="BUNDLE"
              initialTab="IMPORT"
              initialRawText={quickPackRaw}
              initialFileName={quickPackFileName}
              isArabic={isArabic}
              authorUid={currentUid}
              lessons={lessons}
              quizzes={quizzes}
              onNotify={toast}
              onClose={() => {
                setQuickPackOpen(false);
                setQuickPackRaw('');
                setQuickPackFileName('');
              }}
              onImportBundle={async (pack, importAsDraft) => {
                for (let i = 0; i < pack.lessons.length; i += 1) {
                  const l = pack.lessons[i];
                  await saveChamberLesson({
                    chamberId: activeChamber.id,
                    authorUid: currentUid,
                    title: l.title,
                    summary: l.summary,
                    bodyEn: l.bodyEn,
                    bodyAr: l.bodyAr,
                    vocab: l.vocab,
                    resourceUrl: l.resourceUrl,
                    boardSnapshotJson: l.boardSnapshotJson,
                    status: importAsDraft ? 'DRAFT' : l.status,
                    orderIndex: lessons.length + i,
                  });
                }
                for (const q of pack.quizzes) {
                  await saveChamberQuiz({
                    chamberId: activeChamber.id,
                    authorUid: currentUid,
                    title: q.title,
                    topic: q.topic,
                    cefrLevel: q.cefrLevel,
                    language: q.language,
                    dueDateKey: q.dueDateKey,
                    maxAttempts: q.maxAttempts,
                    linkedLessonId: q.linkedLessonId,
                    status: importAsDraft ? 'DRAFT' : q.status,
                    shareStudentAnswers: q.shareStudentAnswers,
                    questions: q.questions,
                  });
                }
                if (pack.playlistItems.length > 0) {
                  await saveChamberPlaylistPreset({
                    chamberId: activeChamber.id,
                    authorUid: currentUid,
                    title: pack.title || (isArabic ? 'قائمة جلسة مستوردة' : 'Imported Session Preset'),
                    items: pack.playlistItems,
                  });
                }
              }}
            />
          </Suspense>
        ) : null}
        {qrModalTarget ? (
          <Suspense fallback={null}>
            <ChamberQrModal
              chamberTitle={qrModalTarget.chamberTitle}
              joinCode={qrModalTarget.joinCode}
              liveSessionTitle={qrModalTarget.liveSessionTitle}
              isArabic={isArabic}
              toast={toast}
              onClose={() => setQrModalTarget(null)}
            />
          </Suspense>
        ) : null}
      </div>
    );
  }

  const handleQuickReviewRequest = async (
    chamberId: string,
    member: TutorEnrollment,
    nextStatus: 'APPROVED' | 'DECLINED',
  ) => {
    const key = `${chamberId}:${member.memberUid}`;
    setReviewingKey(key);
    try {
      await quickReviewChamberJoinRequest({ chamberId, member, nextStatus });
      toast(
        nextStatus === 'APPROVED'
          ? isArabic ? `تم قبول ${member.displayName}` : `Approved ${member.displayName}`
          : isArabic ? `تم رفض ${member.displayName}` : `Declined ${member.displayName}`,
        nextStatus === 'APPROVED' ? 'badge' : 'info',
      );
    } catch (err) {
      toast(formatTutorChamberError(err, isArabic, undefined, { isManager: true }), 'error');
    } finally {
      setReviewingKey((prev) => (prev === key ? null : prev));
    }
  };

  // Hobbyist accounts with no existing memberships get a clean redirect notice instead of classroom setup clutter
  if (
    isSignedIn &&
    accountRole === 'HOBBYIST' &&
    memberships.length === 0
  ) {
    return (
      <div className="stack-lg" dir={isArabic ? 'rtl' : 'ltr'} data-testid="tutor-hobbyist-notice">
        <div className="card stack-md" style={{ maxWidth: 560, margin: '24px auto', textAlign: 'center', padding: 28 }}>
          <div style={{ fontSize: '2.2rem', lineHeight: 1 }} aria-hidden="true">🎮</div>
          <h1 className="card-title" style={{ margin: 0 }}>
            {isArabic ? 'أنت في وضع الهاوي للتعلم' : 'You Are in Hobbyist Mode'}
          </h1>
          <p className="small muted" style={{ margin: 0, lineHeight: 1.6 }}>
            {isArabic
              ? 'يمكنك الاستمتاع بجميع الألعاب والاختبارات والغرف العامة بدون أدوات التدريس. إذا كنت طالباً أو معلماً يمكنك تغيير نوع حسابك.'
              : 'Enjoy all games, quizzes, and public rooms without teaching clutter. Switch your account role anytime if you want to join or run classrooms.'}
          </p>
          <div className="row" style={{ justifyContent: 'center', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-primary" onClick={() => navigate('arcade')}>
              {isArabic ? 'فتح الأركيد' : 'Play Arcade'}
            </button>
            <button type="button" className="btn btn-outline" onClick={() => setRolePickerOpen(true)}>
              {isArabic ? 'تغيير نوع الحساب' : 'Switch Role'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Main Tutor Chamber Hub
  return (
    <div className="stack-lg" dir={isArabic ? 'rtl' : 'ltr'} data-testid="tutor-chamber-hub">
      <section className="card tutor-chamber-hero">
        <div className="tutor-hub-hero-row">
          <div className="tutor-hub-hero-identity">
            <div className="tutor-hub-icon-emblem" aria-hidden="true">
              <GraduationCap size={24} />
            </div>
            <div className="stack-xs" style={{ gap: 4, minWidth: 0 }}>
              <h1 className="display-title" style={{ margin: 0, fontSize: '1.55rem' }}>{copy.hubTitle}</h1>
              <p className="small muted" style={{ margin: 0, lineHeight: 1.55 }}>
                {allowCreateChamber
                  ? copy.hubSubtitle
                  : isArabic
                    ? 'انضم لقاعة معلمك بالرمز أو امسح رمز QR للمشاركة في الجلسات والاختبارات المباشرة.'
                    : 'Join your tutor’s classroom with a code or QR link to attend live sessions and quizzes.'}
              </p>
            </div>
          </div>
          <div className="row tutor-hub-actions" style={{ gap: 8, flexWrap: 'wrap' }}>
            {allowDocs ? (
              <button
                type="button"
                className="btn btn-outline"
                data-testid="tutor-hub-docs-btn"
                onClick={() => navigate('docs')}
              >
                <BookOpen size={16} />
                <span>{copy.docsLabel}</span>
              </button>
            ) : null}
            {allowJoinChamber ? (
              <button type="button" className="btn btn-outline" data-testid="tutor-hub-join-btn" onClick={() => setJoinOpen(true)}>
                <KeyRound size={16} />
                <span>{copy.joinWithCode}</span>
              </button>
            ) : null}
            {allowCreateChamber ? (
              <button type="button" className="btn btn-primary" data-testid="tutor-hub-create-btn" onClick={() => setCreateOpen(true)}>
                <Plus size={16} />
                <span>{copy.createChamber}</span>
              </button>
            ) : null}
          </div>
        </div>
      </section>

      {pendingJoinRequests.length > 0 ? (
        <section
          className="card stack-sm"
          style={{ borderColor: 'var(--accent)', background: 'var(--accent-soft)' }}
          data-testid="hub-live-pending-requests"
        >
          <div className="row-between" style={{ gap: 8, flexWrap: 'wrap' }}>
            <strong className="small" style={{ color: 'var(--on-accent-soft)' }}>
              {isArabic
                ? `طلبات انضمام فورية (${pendingJoinRequests.length})`
                : `Incoming Join Requests (${pendingJoinRequests.length})`}
            </strong>
            <span className="xs muted">
              {isArabic ? 'يتحدث تلقائياً بدون إعادة تحميل' : 'Updates live without reloading'}
            </span>
          </div>
          <div className="stack-xs">
            {pendingJoinRequests.map((req) => {
              const key = `${req.chamberId}:${req.enrollment.memberUid}`;
              const busy = reviewingKey === key;
              return (
                <div
                  key={key}
                  className="surface-card row-between"
                  style={{ padding: '10px 12px', gap: 10, flexWrap: 'wrap', borderRadius: 12 }}
                  data-testid={`hub-pending-req-${req.enrollment.memberUid}`}
                >
                  <div className="stack-xs" style={{ gap: 2, minWidth: 0, flex: '1 1 180px' }}>
                    <strong className="small" dir="auto">{req.enrollment.displayName}</strong>
                    <span className="xs muted" dir="auto">
                      {req.chamberTitle}
                      {req.enrollment.note ? ` · ${req.enrollment.note}` : ''}
                    </span>
                  </div>
                  <div className="row" style={{ gap: 6, flexShrink: 0 }}>
                    <button
                      type="button"
                      className="btn btn-primary"
                      style={{ minHeight: 40 }}
                      disabled={busy}
                      data-testid={`hub-approve-${req.enrollment.memberUid}`}
                      onClick={() => void handleQuickReviewRequest(req.chamberId, req.enrollment, 'APPROVED')}
                    >
                      <Check size={14} aria-hidden="true" />
                      <span>{copy.approve}</span>
                    </button>
                    <button
                      type="button"
                      className="btn btn-outline"
                      style={{ minHeight: 40 }}
                      disabled={busy}
                      data-testid={`hub-decline-${req.enrollment.memberUid}`}
                      onClick={() => void handleQuickReviewRequest(req.chamberId, req.enrollment, 'DECLINED')}
                    >
                      <X size={14} aria-hidden="true" />
                      <span>{copy.decline}</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      ) : null}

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
        <div className="card tutor-empty-card">
          <Users size={34} style={{ color: 'var(--primary)' }} />
          <strong className="card-title" style={{ margin: 0 }}>{copy.emptyChambersTitle}</strong>
          <p className="small muted" style={{ margin: 0, maxWidth: 440, lineHeight: 1.55 }}>{copy.emptyChambersDesc}</p>
        </div>
      ) : null}

      {teachingList.length > 0 ? (
        <section className="stack-sm">
          <h2 className="card-title" style={{ margin: 0 }}>{copy.teachingHeading}</h2>
          <div className="tutor-cards-grid">
            {teachingList.map((m) => (
              <div key={m.chamberId} className="card tutor-hub-card is-teaching">
                <div className="stack-xs" style={{ gap: 8 }}>
                  <div className="tutor-hub-card-head">
                    <strong className="tutor-hub-card-title" dir="auto">{m.title}</strong>
                    <span className="badge-pill" style={{ background: 'var(--primary-soft)', color: 'var(--primary)', flexShrink: 0 }}>
                      {copy.roles[m.role]}
                    </span>
                  </div>
                  <div className="tutor-meta-chips">
                    {m.languageMode !== 'AR' ? (
                      <span className="tutor-meta-chip">
                        <bdi dir="ltr">{m.cefrLevel}</bdi>
                      </span>
                    ) : null}
                    <span className="tutor-meta-chip">{copy.langModes[m.languageMode]}</span>
                    <span className="tutor-meta-chip mono tabular-nums">
                      <bdi dir="ltr">{m.joinCode}</bdi>
                    </span>
                  </div>
                </div>
                <div className="tutor-card-footer">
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
                    title={copy.copyInviteLink}
                    onClick={() => void handleCopyInvite(m.joinCode)}
                  >
                    <Copy size={14} />
                  </button>
                  <button
                    type="button"
                    className="btn btn-outline"
                    data-testid={`hub-qr-btn-${m.chamberId}`}
                    aria-label={`${copy.showQrCode} — ${m.title}`}
                    title={copy.showQrCode}
                    onClick={() =>
                      setQrModalTarget({
                        chamberTitle: m.title,
                        joinCode: m.joinCode,
                      })
                    }
                  >
                    <QrCode size={14} />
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
          <div className="tutor-cards-grid">
            {enrolledList.map((m) => (
              <div key={m.chamberId} className="card tutor-hub-card is-enrolled">
                <div className="stack-xs" style={{ gap: 8 }}>
                  <div className="tutor-hub-card-head">
                    <strong className="tutor-hub-card-title" dir="auto">{m.title}</strong>
                    <span className="badge-pill" style={{ flexShrink: 0 }}>{copy.roles[m.role]}</span>
                  </div>
                  <div className="tutor-meta-chips">
                    <span className="tutor-meta-chip" dir="auto">{m.tutorName}</span>
                    {m.languageMode !== 'AR' ? (
                      <span className="tutor-meta-chip">
                        <bdi dir="ltr">{m.cefrLevel}</bdi>
                      </span>
                    ) : null}
                    <span className="tutor-meta-chip">{copy.langModes[m.languageMode]}</span>
                  </div>
                </div>
                <div className="tutor-card-footer">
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
                </div>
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
              <div key={m.chamberId} className="card tutor-pending-card">
                <div className="tutor-pending-identity">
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
                  style={{ flexShrink: 0 }}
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
            try {
              window.sessionStorage.removeItem(PENDING_JOIN_CODE_STORAGE_KEY);
            } catch {
              // Ignore storage access errors
            }
          }}
          onRequestJoin={handleRequestJoin}
        />
      ) : null}

      {qrModalTarget ? (
        <Suspense fallback={null}>
          <ChamberQrModal
            chamberTitle={qrModalTarget.chamberTitle}
            joinCode={qrModalTarget.joinCode}
            liveSessionTitle={qrModalTarget.liveSessionTitle}
            isArabic={isArabic}
            toast={toast}
            onClose={() => setQrModalTarget(null)}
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
};
