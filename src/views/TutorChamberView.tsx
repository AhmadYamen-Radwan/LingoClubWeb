import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Copy,
  GraduationCap,
  KeyRound,
  LogOut,
  Plus,
  Radio,
  Users,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import type {
  TutorChamber,
  TutorEnrollment,
  TutorJoinCodePreview,
  TutorLanguageMode,
  TutorLesson,
  TutorLiveSession,
  TutorMemberRole,
  TutorMembershipPointer,
  TutorQuiz,
  TutorQuizSubmission,
} from '../types/tutor';
import {
  buildChamberInviteUrl,
  extractJoinCodeFromSearch,
  isChamberManagerRole,
} from '../utils/tutorChamber';
import {
  createLiveSessionRecord,
  createTutorChamber,
  leaveChamber,
  requestToJoinChamber,
  startServerLiveSession,
  subscribeChamber,
  subscribeChamberLessons,
  subscribeChamberQuizzes,
  subscribeChamberRoster,
  subscribeLiveSessions,
  subscribeMyEnrollment,
  subscribeMyMemberships,
  subscribeQuizSubmissions,
} from '../services/tutorChamberService';
import { getTutorCopy } from '../components/tutor/tutorCopy';
import {
  CreateChamberModal,
  JoinChamberModal,
  StartSessionModal,
} from '../components/tutor/ChamberModals';
import { ChamberLessonsTab } from '../components/tutor/ChamberLessonsTab';
import { ChamberQuizzesTab } from '../components/tutor/ChamberQuizzesTab';
import {
  ChamberHistoryTab,
  ChamberProgressTab,
  ChamberRosterTab,
} from '../components/tutor/ChamberRosterAndProgress';
import { LiveClassroomStage } from '../components/tutor/LiveClassroomStage';

type ChamberTab = 'OVERVIEW' | 'LESSONS' | 'QUIZZES' | 'ROSTER' | 'PROGRESS' | 'HISTORY';

export const TutorChamberView: React.FC = () => {
  const { currentUid, profile, isOfflineMode, isArabic, toast, signInWithGoogle } = useApp();
  const copy = getTutorCopy(isArabic);
  const isSignedIn = Boolean(currentUid && !isOfflineMode);

  const [memberships, setMemberships] = useState<TutorMembershipPointer[]>([]);
  const [selectedChamberId, setSelectedChamberId] = useState<string | null>(null);
  const [activeChamber, setActiveChamber] = useState<TutorChamber | null>(null);
  const [myEnrollment, setMyEnrollment] = useState<TutorEnrollment | null>(null);
  const [roster, setRoster] = useState<TutorEnrollment[]>([]);
  const [lessons, setLessons] = useState<TutorLesson[]>([]);
  const [quizzes, setQuizzes] = useState<TutorQuiz[]>([]);
  const [submissions, setSubmissions] = useState<TutorQuizSubmission[]>([]);
  const [sessions, setSessions] = useState<TutorLiveSession[]>([]);
  const [tab, setTab] = useState<ChamberTab>('OVERVIEW');
  const [inLiveSession, setInLiveSession] = useState<TutorLiveSession | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [joinOpen, setJoinOpen] = useState(false);
  const [joinInitialCode, setJoinInitialCode] = useState('');
  const [startSessionOpen, setStartSessionOpen] = useState(false);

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
      return;
    }
    return subscribeMyMemberships(
      currentUid,
      (list) => setMemberships(list),
      () => {},
    );
  }, [isSignedIn, currentUid]);

  const selectedPointer = useMemo(
    () => memberships.find((m) => m.chamberId === selectedChamberId) || null,
    [memberships, selectedChamberId],
  );
  const effectiveRole: TutorMemberRole = selectedPointer?.role || myEnrollment?.role || 'STUDENT';
  const isManager = isChamberManagerRole(effectiveRole);

  // Subscribe to selected chamber details & subcollections
  useEffect(() => {
    if (!isSignedIn || !selectedChamberId || !currentUid) {
      setActiveChamber(null);
      setMyEnrollment(null);
      setRoster([]);
      setLessons([]);
      setQuizzes([]);
      setSubmissions([]);
      setSessions([]);
      return;
    }

    const unsubChamber = subscribeChamber(selectedChamberId, setActiveChamber);
    const unsubMine = subscribeMyEnrollment(selectedChamberId, currentUid, setMyEnrollment);
    const unsubLessons = subscribeChamberLessons(selectedChamberId, isManager, setLessons);
    const unsubQuizzes = subscribeChamberQuizzes(selectedChamberId, isManager, setQuizzes);
    const unsubSubs = subscribeQuizSubmissions(selectedChamberId, currentUid, isManager, setSubmissions);
    const unsubSessions = subscribeLiveSessions(selectedChamberId, setSessions);
    const unsubRoster = isManager ? subscribeChamberRoster(selectedChamberId, setRoster) : () => {};

    return () => {
      unsubChamber();
      unsubMine();
      unsubLessons();
      unsubQuizzes();
      unsubSubs();
      unsubSessions();
      unsubRoster();
    };
  }, [isSignedIn, selectedChamberId, currentUid, isManager]);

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

  const activeLiveSession = useMemo(
    () => sessions.find((s) => s.status === 'ACTIVE') || null,
    [sessions],
  );

  const handleCopyInvite = async (code: string) => {
    const url = buildChamberInviteUrl(window.location.origin, code);
    try {
      await navigator.clipboard.writeText(url || code);
      toast(copy.inviteCopied, 'badge');
    } catch {
      toast(code, 'info');
    }
  };

  const handleCopyCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      toast(copy.codeCopied, 'info');
    } catch {
      toast(code, 'info');
    }
  };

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

  const handleStartLive = async (title: string, studentCanWrite: boolean) => {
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
    }).catch(() => {});
    setInLiveSession(ses);
  };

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

  // Live Classroom full focus view
  if (inLiveSession && activeChamber) {
    return (
      <LiveClassroomStage
        chamber={activeChamber}
        session={inLiveSession}
        currentUid={currentUid!}
        displayName={profile.displayName || 'Member'}
        role={effectiveRole}
        isArabic={isArabic}
        lessons={lessons}
        quizzes={quizzes}
        onExit={() => setInLiveSession(null)}
        toast={toast}
      />
    );
  }

  // Inside a Selected Chamber
  if (selectedChamberId && activeChamber) {
    const BackIcon = isArabic ? ArrowRight : ArrowLeft;
    return (
      <div className="stack-md" dir={isArabic ? 'rtl' : 'ltr'} data-testid="tutor-chamber-detail">
        <div className="card stack-sm">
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
                {copy.copyInviteLink}
              </button>
              {activeLiveSession ? (
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => setInLiveSession(activeLiveSession)}
                >
                  <Radio size={15} />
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
            </div>
          </div>

          <div className="stack-xs" style={{ gap: 4 }}>
            <h1 className="display-title" style={{ margin: 0, fontSize: '1.5rem' }} dir="auto">
              {activeChamber.title}
            </h1>
            <span className="xs muted">
              <bdi dir="ltr">{activeChamber.cefrLevel}</bdi> · {copy.langModes[activeChamber.languageMode]} · {copy.membersCount(activeChamber.memberCount)}
              {activeChamber.scheduleNote ? ` · ${activeChamber.scheduleNote}` : ''}
            </span>
            {activeChamber.description ? (
              <p className="small muted" style={{ margin: '4px 0 0' }} dir="auto">{activeChamber.description}</p>
            ) : null}
          </div>

          <div className="row wb-scroll-rail" style={{ gap: 6, overflowX: 'auto', paddingTop: 6 }}>
            {([
              { id: 'OVERVIEW', label: copy.tabs.overview },
              { id: 'LESSONS', label: `${copy.tabs.lessons} (${lessons.length})` },
              { id: 'QUIZZES', label: `${copy.tabs.quizzes} (${quizzes.length})` },
              ...(isManager
                ? [
                    {
                      id: 'ROSTER',
                      label: pendingRosterCount > 0 ? `${copy.tabs.roster} (${pendingRosterCount})` : copy.tabs.roster,
                    },
                    { id: 'PROGRESS', label: copy.tabs.progress },
                  ]
                : []),
              { id: 'HISTORY', label: copy.tabs.history },
            ] as Array<{ id: ChamberTab; label: string }>).map((t) => (
              <button
                key={t.id}
                type="button"
                className={tab === t.id ? 'btn btn-primary' : 'btn btn-outline'}
                style={{ flex: '0 0 auto', minHeight: 38 }}
                onClick={() => setTab(t.id)}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        {tab === 'OVERVIEW' ? (
          <div className="grid-2" style={{ gap: 14 }}>
            <div className="card stack-sm">
              <strong className="small">{isArabic ? 'ملخص القاعة' : 'Chamber Snapshot'}</strong>
              <span className="small muted">
                {lessons.length} {copy.tabs.lessons} · {quizzes.length} {copy.tabs.quizzes} · {sessions.length} {copy.tabs.history}
              </span>
              {activeLiveSession ? (
                <button type="button" className="btn btn-primary" onClick={() => setInLiveSession(activeLiveSession)}>
                  <Radio size={15} />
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
              <div className="row-between" style={{ gap: 8 }}>
                <span className="mono tabular-nums" dir="ltr" style={{ fontSize: '1.3rem', fontWeight: 800, letterSpacing: '0.16em' }}>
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
                  onClick={() => {
                    void leaveChamber(activeChamber.id, currentUid!);
                    setSelectedChamberId(null);
                    toast(isArabic ? 'غادرت القاعة.' : 'Left the chamber.', 'info');
                  }}
                >
                  <LogOut size={14} />
                  <span>{copy.leaveChamber}</span>
                </button>
              ) : null}
            </div>
          </div>
        ) : null}

        {tab === 'LESSONS' ? (
          <ChamberLessonsTab
            chamberId={activeChamber.id}
            currentUid={currentUid!}
            displayName={profile.displayName || 'Learner'}
            isManager={isManager}
            isArabic={isArabic}
            lessons={lessons}
            completedLessonIds={myEnrollment?.completedLessonIds || []}
            toast={toast}
          />
        ) : null}

        {tab === 'QUIZZES' ? (
          <ChamberQuizzesTab
            chamberId={activeChamber.id}
            currentUid={currentUid!}
            displayName={profile.displayName || 'Learner'}
            cefrLevel={activeChamber.cefrLevel}
            isManager={isManager}
            isArabic={isArabic}
            quizzes={quizzes}
            submissions={submissions}
            toast={toast}
          />
        ) : null}

        {tab === 'ROSTER' && isManager ? (
          <ChamberRosterTab
            chamber={activeChamber}
            actorRole={effectiveRole}
            roster={roster}
            isArabic={isArabic}
            toast={toast}
          />
        ) : null}

        {tab === 'PROGRESS' && isManager ? (
          <ChamberProgressTab
            roster={roster}
            lessons={lessons}
            quizzes={quizzes}
            submissions={submissions}
            isArabic={isArabic}
          />
        ) : null}

        {tab === 'HISTORY' ? (
          <ChamberHistoryTab sessions={sessions} isArabic={isArabic} />
        ) : null}

        {startSessionOpen ? (
          <StartSessionModal
            isArabic={isArabic}
            defaultTitle={`${activeChamber.title} — ${isArabic ? 'جلسة مباشرة' : 'Live Session'}`}
            defaultStudentWrite={activeChamber.studentWriteDefault}
            onClose={() => setStartSessionOpen(false)}
            onStart={handleStartLive}
          />
        ) : null}
      </div>
    );
  }

  // Main Tutor Chamber Hub
  return (
    <div className="stack-lg" dir={isArabic ? 'rtl' : 'ltr'} data-testid="tutor-chamber-hub">
      <section className="card stack-md">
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

      {teachingList.length === 0 && enrolledList.length === 0 && pendingList.length === 0 ? (
        <div className="card stack-sm" style={{ textAlign: 'center', padding: 36 }}>
          <Users size={34} style={{ margin: '0 auto', color: 'var(--muted)' }} />
          <strong className="card-title" style={{ margin: 0 }}>{copy.emptyChambersTitle}</strong>
          <p className="small muted" style={{ margin: '0 auto', maxWidth: 440 }}>{copy.emptyChambersDesc}</p>
        </div>
      ) : null}

      {teachingList.length > 0 ? (
        <section className="stack-sm">
          <h2 className="card-title" style={{ margin: 0 }}>{copy.teachingHeading}</h2>
          <div className="grid-2" style={{ gap: 12 }}>
            {teachingList.map((m) => (
              <div key={m.chamberId} className="card stack-sm">
                <div className="stack-xs" style={{ gap: 3 }}>
                  <strong dir="auto">{m.title}</strong>
                  <span className="xs muted">
                    <bdi dir="ltr">{m.cefrLevel}</bdi> · {copy.langModes[m.languageMode]} · <bdi dir="ltr" className="mono">{m.joinCode}</bdi>
                  </span>
                </div>
                <div className="row" style={{ gap: 8 }}>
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
                  <button type="button" className="btn btn-outline" onClick={() => void handleCopyInvite(m.joinCode)}>
                    <Copy size={14} />
                  </button>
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
              <div key={m.chamberId} className="card stack-sm">
                <div className="stack-xs" style={{ gap: 3 }}>
                  <strong dir="auto">{m.title}</strong>
                  <span className="xs muted">
                    {m.tutorName} · <bdi dir="ltr">{m.cefrLevel}</bdi> · {copy.langModes[m.languageMode]}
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
                  onClick={() => {
                    void leaveChamber(m.chamberId, currentUid!);
                    toast(isArabic ? 'تم إلغاء الطلب.' : 'Request cancelled.', 'info');
                  }}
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
    </div>
  );
};
