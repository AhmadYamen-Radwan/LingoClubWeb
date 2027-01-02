import React, { Suspense, lazy, useEffect } from 'react';
import { AppProvider, useApp } from './context/AppContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AppShell } from './components/AppShell';
import { StartupSplash } from './components/StartupSplash';
import { AuthView } from './views/AuthView';
import { canAccessDocs } from './utils/accountRole';

const loadHomeView = () => import('./views/HomeView');
const loadQuizArenaView = () => import('./views/QuizArenaView');
const loadArcadeView = () => import('./views/ArcadeView');
const loadCurriculumView = () => import('./views/CurriculumView');
const loadSpeakingView = () => import('./views/SpeakingView');

const HomeView = lazy(() => loadHomeView().then((m) => ({ default: m.HomeView })));
const QuizArenaView = lazy(() => loadQuizArenaView().then((m) => ({ default: m.QuizArenaView })));
const ArcadeView = lazy(() => loadArcadeView().then((m) => ({ default: m.ArcadeView })));
const CurriculumView = lazy(() => loadCurriculumView().then((m) => ({ default: m.CurriculumView })));
const AudiobooksView = lazy(() => import('./views/AudiobooksView').then((m) => ({ default: m.AudiobooksView })));
const TeamChatView = lazy(() => import('./views/TeamChatView').then((m) => ({ default: m.TeamChatView })));
const ProfileView = lazy(() => import('./views/ProfileView').then((m) => ({ default: m.ProfileView })));
const PuzzlesView = lazy(() => import('./views/PuzzlesView').then((m) => ({ default: m.PuzzlesView })));
const CardsView = lazy(() => import('./views/CardsView').then((m) => ({ default: m.CardsView })));
const GuessingView = lazy(() => import('./views/GuessingView').then((m) => ({ default: m.GuessingView })));
const RoleplayView = lazy(() => import('./views/RoleplayView').then((m) => ({ default: m.RoleplayView })));
const SpeakingView = lazy(() => loadSpeakingView().then((m) => ({ default: m.SpeakingView })));
const DictionaryView = lazy(() => import('./views/DictionaryView').then((m) => ({ default: m.DictionaryView })));
const TutorChamberView = lazy(() => import('./views/TutorChamberView').then((m) => ({ default: m.TutorChamberView })));
const DocsView = lazy(() => import('./views/DocsView').then((m) => ({ default: m.DocsView })));
const OwnerVisitorsView = lazy(() => import('./views/OwnerVisitorsView').then((m) => ({ default: m.OwnerVisitorsView })));

const RouteLoadingFallback: React.FC = () => (
  <div className="route-skeleton stack-md" role="status" aria-live="polite" aria-label="Loading view">
    <div className="route-skeleton-hero shimmer-surface" />
    <div className="route-skeleton-grid">
      <div className="route-skeleton-card shimmer-surface" />
      <div className="route-skeleton-card shimmer-surface" />
    </div>
    <div className="route-skeleton-bar shimmer-surface" />
  </div>
);

const ActiveRouteView: React.FC = () => {
  const { route, autostart, navigate, accountRole, roleReady, authReady, isOfflineMode, user, isArabic } = useApp();

  useEffect(() => {
    if (autostart && route === 'auth') {
      navigate('home');
    }
  }, [autostart, navigate, route]);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  }, [route]);

  // Preload core tabs during browser idle time for instant view switching (respecting Data Saver / slow links)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const nav = navigator as Navigator & {
      connection?: { saveData?: boolean; effectiveType?: string };
      deviceMemory?: number;
    };
    const conn = nav.connection;
    if (conn?.saveData || conn?.effectiveType === '2g' || conn?.effectiveType === 'slow-2g') {
      return;
    }
    const isConstrained =
      conn?.effectiveType === '3g' ||
      (typeof nav.deviceMemory === 'number' && nav.deviceMemory <= 2);
    const prefetchCore = () => {
      void loadHomeView();
      if (isConstrained) return;
      void loadCurriculumView();
      if (window.innerWidth >= 768) {
        void loadSpeakingView();
        void loadQuizArenaView();
        void loadArcadeView();
      }
    };
    const w = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (typeof w.requestIdleCallback === 'function') {
      const id = w.requestIdleCallback(prefetchCore, { timeout: 2400 });
      return () => w.cancelIdleCallback?.(id);
    }
    const timer = window.setTimeout(prefetchCore, 1500);
    return () => window.clearTimeout(timer);
  }, []);

  const renderRoute = () => {
    switch (route) {
      case 'auth':
        return <AuthView />;
      case 'home':
        return <HomeView />;
      case 'quiz':
        return <QuizArenaView />;
      case 'arcade':
        return <ArcadeView />;
      case 'curriculum':
        return <CurriculumView />;
      case 'audiobooks':
        return <AudiobooksView />;
      case 'chat':
        return <TeamChatView />;
      case 'profile':
        return <ProfileView />;
      case 'puzzles':
        return <PuzzlesView />;
      case 'cards':
        return <CardsView />;
      case 'guessing':
        return <GuessingView />;
      case 'roleplay':
        return <RoleplayView />;
      case 'speaking':
        return <SpeakingView />;
      case 'dictionary':
        return <DictionaryView />;
      case 'tutor':
        return <TutorChamberView />;
      case 'docs': {
        const isSignedIn = !isOfflineMode && Boolean(user);
        if (!authReady || (isSignedIn && !roleReady)) {
          return <RouteLoadingFallback />;
        }
        if (!canAccessDocs(accountRole, isSignedIn)) {
          return (
            <div
              className="card stack-md"
              dir={isArabic ? 'rtl' : 'ltr'}
              data-testid="docs-tutor-only-guard"
              style={{ maxWidth: 520, margin: '32px auto', textAlign: 'center', padding: 28 }}
            >
              <div style={{ fontSize: '2rem', lineHeight: 1 }} aria-hidden="true">🔒</div>
              <h1 className="card-title" style={{ margin: 0 }}>
                {isArabic ? 'التوثيق مخصص للمعلمين فقط' : 'Docs Are for Tutors Only'}
              </h1>
              <p className="small muted" style={{ margin: 0, lineHeight: 1.6 }}>
                {isArabic
                  ? 'هذه الصفحة تحتوي على أدلة إعداد القاعات وملفات .lingoclub.json لحسابات المعلمين فقط.'
                  : 'This documentation hub covers classroom setup and .lingoclub.json authoring for Tutor accounts only.'}
              </p>
              <div className="row" style={{ justifyContent: 'center', gap: 8, flexWrap: 'wrap' }}>
                <button type="button" className="btn btn-primary" onClick={() => navigate('home')}>
                  {isArabic ? 'العودة للرئيسية' : 'Back to Home'}
                </button>
              </div>
            </div>
          );
        }
        return <DocsView />;
      }
      case 'owner_visits':
        return <OwnerVisitorsView />;
      default:
        return <HomeView />;
    }
  };

  return <Suspense fallback={<RouteLoadingFallback />}>{renderRoute()}</Suspense>;
};

export const App: React.FC = () => {
  return (
    <ErrorBoundary>
      <AppProvider>
        <StartupSplash />
        <AppShell>
          <ActiveRouteView />
        </AppShell>
      </AppProvider>
    </ErrorBoundary>
  );
};

export default App;

