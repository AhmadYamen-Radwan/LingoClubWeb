import React, { Suspense, lazy, useEffect } from 'react';
import { AppProvider, useApp } from './context/AppContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AppShell } from './components/AppShell';
import { AuthView } from './views/AuthView';

const HomeView = lazy(() => import('./views/HomeView').then((m) => ({ default: m.HomeView })));
const QuizArenaView = lazy(() => import('./views/QuizArenaView').then((m) => ({ default: m.QuizArenaView })));
const ArcadeView = lazy(() => import('./views/ArcadeView').then((m) => ({ default: m.ArcadeView })));
const LeaderboardView = lazy(() => import('./views/LeaderboardView').then((m) => ({ default: m.LeaderboardView })));
const CurriculumView = lazy(() => import('./views/CurriculumView').then((m) => ({ default: m.CurriculumView })));
const AudiobooksView = lazy(() => import('./views/AudiobooksView').then((m) => ({ default: m.AudiobooksView })));
const TeamChatView = lazy(() => import('./views/TeamChatView').then((m) => ({ default: m.TeamChatView })));
const ProfileView = lazy(() => import('./views/ProfileView').then((m) => ({ default: m.ProfileView })));
const PuzzlesView = lazy(() => import('./views/PuzzlesView').then((m) => ({ default: m.PuzzlesView })));
const CardsView = lazy(() => import('./views/CardsView').then((m) => ({ default: m.CardsView })));
const GuessingView = lazy(() => import('./views/GuessingView').then((m) => ({ default: m.GuessingView })));
const RoleplayView = lazy(() => import('./views/RoleplayView').then((m) => ({ default: m.RoleplayView })));
const SpeakingView = lazy(() => import('./views/SpeakingView').then((m) => ({ default: m.SpeakingView })));
const DictionaryView = lazy(() => import('./views/DictionaryView').then((m) => ({ default: m.DictionaryView })));
const OwnerVisitorsView = lazy(() => import('./views/OwnerVisitorsView').then((m) => ({ default: m.OwnerVisitorsView })));

const RouteLoadingFallback: React.FC = () => (
  <div className="card stack-sm" role="status" aria-live="polite" style={{ marginTop: 12 }}>
    <div className="row" style={{ gap: 10 }}>
      <span className="xs muted" style={{ fontWeight: 700 }}>
        Loading studio module…
      </span>
    </div>
  </div>
);

const ActiveRouteView: React.FC = () => {
  const { route, autostart, navigate } = useApp();

  useEffect(() => {
    if (autostart && route === 'auth') {
      navigate('home');
    }
  }, [autostart, navigate, route]);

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
      case 'leaderboard':
        return <LeaderboardView />;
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
        <AppShell>
          <ActiveRouteView />
        </AppShell>
      </AppProvider>
    </ErrorBoundary>
  );
};

export default App;
