import {
  CefrLevel,
  ChatMessage,
  ActiveRoomBookmark,
  CardMasteryState,
  FlashcardDeck,
  MistakeReviewItem,
  QuizPack,
  RoleplayScenario,
  ScoreRecord,
  SessionRecord,
  Team,
  TeamContribution,
  TeamMember,
  UserProfile,
  WeeklyProgressRecord,
} from '../types';
import { createDefaultProfile } from '../utils/constants';
import { ensureGuestProfileUserId, isGuestActorId } from '../utils/roomAccess';
import {
  THEME_STORAGE_KEY,
  ThemeMode,
  normalizeStoredTheme,
  resolveThemePreference,
} from '../utils/theme';
import { idbStorage } from './idbStorage';

const KEYS = {
  theme: THEME_STORAGE_KEY,
  reduceEffects: 'lingoclub_v1_reduce_effects',
  profile: 'lingoclub_v1_profile',
  sessions: 'lingoclub_v1_sessions',
  weekly: 'lingoclub_v1_weekly',
  cardMastery: 'lingoclub_v1_card_mastery',
  mistakes: 'lingoclub_v1_mistakes',
  activeRoom: 'lingoclub_v1_active_room',
  customDecks: 'lingoclub_v1_custom_decks',
  customQuizzes: 'lingoclub_v1_custom_quizzes',
  customRoleplays: 'lingoclub_v1_custom_roleplays',
  leaderboard: 'lingoclub_v1_leaderboard',
  teams: 'lingoclub_v1_teams',
  teamMessages: 'lingoclub_v1_team_messages',
  teamMembers: 'lingoclub_v1_team_members',
  teamContributions: 'lingoclub_v1_team_contribs',
  activeTeamId: 'lingoclub_v1_active_team',
  recentStickers: 'lingoclub_v1_recent_stickers',
  hiddenClubIds: 'lingoclub_v1_hidden_clubs',
  sessionMode: 'lingoclub_v1_session_mode',
  guestId: 'lingoclub_v1_guest_id',
};

export type PersistedSessionMode = 'CLOUD' | 'OFFLINE';

function createDefaultLocalClubs(): Team[] {
  const now = Date.now();
  return [
    {
      id: 'club_general_lounge',
      visibility: 'CLUB',
      name: 'Club Lounge — All Players',
      cefrLevel: CefrLevel.B1,
      motto: 'Party rooms, word challenges, stickers & hangout chat!',
      accentColor: 'INDIGO',
      leaderUid: 'club_lounge',
      leaderName: 'Club Host',
      channelKind: 'CLUB',
      memberCount: 1,
      createdAtMs: now - 86400000,
    },
    {
      id: 'club_mystery_room',
      visibility: 'CLUB',
      name: 'Mystery & Roblox Lounge',
      cefrLevel: CefrLevel.B1,
      motto: 'Share detective theories, Roblox Obby times & stickers!',
      accentColor: 'MINT',
      leaderUid: 'club_mystery',
      leaderName: 'Mystery Host',
      channelKind: 'CLUB',
      memberCount: 4,
      createdAtMs: now - 43200000,
    },
    {
      id: 'club_arabic_corner',
      visibility: 'CLUB',
      name: 'Arabic Trivia & Facts',
      cefrLevel: CefrLevel.B2,
      motto: 'ألغاز الجرائم والعلوم والتاريخ باللغة العربية',
      accentColor: 'CORAL',
      leaderUid: 'club_arabic',
      leaderName: 'Club Host',
      channelKind: 'CLUB',
      memberCount: 3,
      createdAtMs: now - 21600000,
    },
  ];
}

function safeGet<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function safeSet(key: string, value: unknown): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(key, JSON.stringify(value));
    }
  } catch {
    // Ignore storage quota or private mode issues
  }
  void idbStorage.setState(key, value);
}

export interface HydratedOfflineSnapshot {
  profile: UserProfile | null;
  sessions: SessionRecord[] | null;
  weekly: Record<string, WeeklyProgressRecord> | null;
  cardMastery: Record<string, CardMasteryState> | null;
  mistakes: MistakeReviewItem[] | null;
  customDecks: FlashcardDeck[] | null;
  customQuizzes: QuizPack[] | null;
  customRoleplays: RoleplayScenario[] | null;
  teams: Team[] | null;
  leaderboard: ScoreRecord[] | null;
  teamContributions: TeamContribution[] | null;
  activeTeamId: string | null;
  activeRoom: ActiveRoomBookmark | null;
  recentStickers: string[] | null;
  hiddenClubIds: string[] | null;
  sessionMode: PersistedSessionMode | null;
}

export const offlineStore = {
  async hydrateFromIndexedDb(): Promise<HydratedOfflineSnapshot> {
    await idbStorage.init();
    const all = await idbStorage.getAllStates();
    const syncKeyToLocal = (key: string) => {
      if (key in all && all[key] !== undefined) {
        try {
          if (typeof localStorage !== 'undefined' && !localStorage.getItem(key)) {
            localStorage.setItem(key, JSON.stringify(all[key]));
          }
        } catch {
          // Ignore localStorage quota failures; IndexedDB remains authoritative
        }
      }
    };

    Object.values(KEYS).forEach(syncKeyToLocal);

    return {
      profile: (all[KEYS.profile] as UserProfile | undefined) ?? null,
      sessions: Array.isArray(all[KEYS.sessions]) ? (all[KEYS.sessions] as SessionRecord[]) : null,
      weekly:
        all[KEYS.weekly] && typeof all[KEYS.weekly] === 'object'
          ? (all[KEYS.weekly] as Record<string, WeeklyProgressRecord>)
          : null,
      cardMastery:
        all[KEYS.cardMastery] && typeof all[KEYS.cardMastery] === 'object'
          ? (all[KEYS.cardMastery] as Record<string, CardMasteryState>)
          : null,
      mistakes: Array.isArray(all[KEYS.mistakes]) ? (all[KEYS.mistakes] as MistakeReviewItem[]) : null,
      customDecks: Array.isArray(all[KEYS.customDecks])
        ? (all[KEYS.customDecks] as FlashcardDeck[])
        : null,
      customQuizzes: Array.isArray(all[KEYS.customQuizzes])
        ? (all[KEYS.customQuizzes] as QuizPack[])
        : null,
      customRoleplays: Array.isArray(all[KEYS.customRoleplays])
        ? (all[KEYS.customRoleplays] as RoleplayScenario[])
        : null,
      teams: Array.isArray(all[KEYS.teams]) ? (all[KEYS.teams] as Team[]) : null,
      leaderboard: Array.isArray(all[KEYS.leaderboard])
        ? (all[KEYS.leaderboard] as ScoreRecord[])
        : null,
      teamContributions: Array.isArray(all[KEYS.teamContributions])
        ? (all[KEYS.teamContributions] as TeamContribution[])
        : null,
      activeTeamId: typeof all[KEYS.activeTeamId] === 'string' ? (all[KEYS.activeTeamId] as string) : null,
      activeRoom: (all[KEYS.activeRoom] as ActiveRoomBookmark | null | undefined) ?? null,
      recentStickers: Array.isArray(all[KEYS.recentStickers])
        ? (all[KEYS.recentStickers] as string[])
        : null,
      hiddenClubIds: Array.isArray(all[KEYS.hiddenClubIds])
        ? (all[KEYS.hiddenClubIds] as string[])
        : null,
      sessionMode:
        all[KEYS.sessionMode] === 'CLOUD' || all[KEYS.sessionMode] === 'OFFLINE'
          ? (all[KEYS.sessionMode] as PersistedSessionMode)
          : null,
    };
  },

  mirrorCloudSnapshot(snapshot: Partial<{
    profile: UserProfile;
    sessions: SessionRecord[];
    weekly: Record<string, WeeklyProgressRecord>;
    cardMastery: Record<string, CardMasteryState>;
    customDecks: FlashcardDeck[];
    customQuizzes: QuizPack[];
    customRoleplays: RoleplayScenario[];
    teams: Team[];
    leaderboard: ScoreRecord[];
    teamContributions: TeamContribution[];
  }>): void {
    if (snapshot.profile) safeSet(KEYS.profile, snapshot.profile);
    if (snapshot.sessions) safeSet(KEYS.sessions, snapshot.sessions.slice(0, 60));
    if (snapshot.weekly) safeSet(KEYS.weekly, snapshot.weekly);
    if (snapshot.cardMastery) safeSet(KEYS.cardMastery, snapshot.cardMastery);
    if (snapshot.customDecks) safeSet(KEYS.customDecks, snapshot.customDecks.slice(0, 50));
    if (snapshot.customQuizzes) safeSet(KEYS.customQuizzes, snapshot.customQuizzes.slice(0, 50));
    if (snapshot.customRoleplays) safeSet(KEYS.customRoleplays, snapshot.customRoleplays.slice(0, 40));
    if (snapshot.teams) safeSet(KEYS.teams, snapshot.teams);
    if (snapshot.leaderboard) safeSet(KEYS.leaderboard, snapshot.leaderboard.slice(0, 60));
    if (snapshot.teamContributions) safeSet(KEYS.teamContributions, snapshot.teamContributions.slice(0, 120));
  },

  getStoredTheme(): ThemeMode | null {
    try {
      return normalizeStoredTheme(localStorage.getItem(KEYS.theme));
    } catch {
      return null;
    }
  },

  getTheme(): ThemeMode {
    const stored = this.getStoredTheme();
    const prefersDark =
      typeof window !== 'undefined' &&
      Boolean(window.matchMedia?.('(prefers-color-scheme: dark)').matches);
    return resolveThemePreference(stored, prefersDark);
  },

  setTheme(theme: ThemeMode): void {
    try {
      localStorage.setItem(KEYS.theme, theme === 'dark' ? 'dark' : 'light');
    } catch {
      // Ignore storage errors
    }
  },

  getReduceEffects(): boolean {
    try {
      return localStorage.getItem(KEYS.reduceEffects) === '1';
    } catch {
      return false;
    }
  },

  setReduceEffects(enabled: boolean): void {
    try {
      localStorage.setItem(KEYS.reduceEffects, enabled ? '1' : '0');
    } catch {
      // Ignore storage errors
    }
  },

  getOrCreateGuestId(): string {
    const savedId = safeGet<string | null>(KEYS.guestId, null);
    if (isGuestActorId(savedId)) {
      return savedId!;
    }
    const created = ensureGuestProfileUserId(savedId);
    safeSet(KEYS.guestId, created);
    return created;
  },

  getProfile(fallbackName = 'Offline Explorer'): UserProfile {
    const guestId = this.getOrCreateGuestId();
    const saved = safeGet<Partial<UserProfile> | null>(KEYS.profile, null);
    if (!saved) {
      const created = createDefaultProfile({ userId: guestId, displayName: fallbackName });
      safeSet(KEYS.profile, created);
      return created;
    }
    const resolvedUserId =
      saved.userId && saved.userId !== 'offline_explorer' ? saved.userId : guestId;
    return {
      ...createDefaultProfile({ userId: guestId, displayName: fallbackName }),
      ...saved,
      userId: resolvedUserId,
      earnedBadges: Array.isArray(saved.earnedBadges) ? saved.earnedBadges : [],
      pinnedEvidenceIds: Array.isArray(saved.pinnedEvidenceIds) ? saved.pinnedEvidenceIds : [],
      completedAudiobookChapters: Array.isArray(saved.completedAudiobookChapters)
        ? saved.completedAudiobookChapters
        : [],
    };
  },

  saveProfile(profile: UserProfile): UserProfile {
    safeSet(KEYS.profile, profile);
    return profile;
  },

  getSessions(): SessionRecord[] {
    return safeGet<SessionRecord[]>(KEYS.sessions, []);
  },

  saveSession(session: SessionRecord): SessionRecord[] {
    const next = [session, ...this.getSessions()].slice(0, 60);
    safeSet(KEYS.sessions, next);
    return next;
  },

  getAllWeeklyProgress(): Record<string, WeeklyProgressRecord> {
    return safeGet<Record<string, WeeklyProgressRecord>>(KEYS.weekly, {});
  },

  getWeeklyProgress(weekNumber: number): WeeklyProgressRecord {
    const all = this.getAllWeeklyProgress();
    const key = String(weekNumber);
    return (
      all[key] || {
        weekNumber,
        masteredWordIds: [],
        completedSessions: [],
        gamesPlayed: 0,
      }
    );
  },

  saveWeeklyProgress(weekNumber: number, progress: WeeklyProgressRecord): WeeklyProgressRecord {
    const all = this.getAllWeeklyProgress();
    all[String(weekNumber)] = {
      weekNumber,
      masteredWordIds: Array.isArray(progress.masteredWordIds) ? progress.masteredWordIds : [],
      completedSessions: Array.isArray(progress.completedSessions) ? progress.completedSessions : [],
      gamesPlayed: Number(progress.gamesPlayed || 0),
    };
    safeSet(KEYS.weekly, all);
    return all[String(weekNumber)];
  },

  getCustomDecks(): FlashcardDeck[] {
    return safeGet<FlashcardDeck[]>(KEYS.customDecks, []);
  },

  saveCustomDeck(deck: FlashcardDeck): FlashcardDeck[] {
    const current = this.getCustomDecks().filter((d) => d.id !== deck.id);
    const next = [deck, ...current].slice(0, 50);
    safeSet(KEYS.customDecks, next);
    return next;
  },

  deleteCustomDeck(deckId: string): FlashcardDeck[] {
    const next = this.getCustomDecks().filter((d) => d.id !== deckId);
    safeSet(KEYS.customDecks, next);
    return next;
  },

  getCustomQuizzes(): QuizPack[] {
    return safeGet<QuizPack[]>(KEYS.customQuizzes, []);
  },

  saveCustomQuiz(quiz: QuizPack): QuizPack[] {
    const current = this.getCustomQuizzes().filter((q) => q.id !== quiz.id);
    const next = [quiz, ...current].slice(0, 50);
    safeSet(KEYS.customQuizzes, next);
    return next;
  },

  deleteCustomQuiz(quizId: string): QuizPack[] {
    const next = this.getCustomQuizzes().filter((q) => q.id !== quizId);
    safeSet(KEYS.customQuizzes, next);
    return next;
  },

  getCustomRoleplays(): RoleplayScenario[] {
    return safeGet<RoleplayScenario[]>(KEYS.customRoleplays, []);
  },

  saveCustomRoleplay(rp: RoleplayScenario): RoleplayScenario[] {
    const current = this.getCustomRoleplays().filter((r) => r.id !== rp.id);
    const next = [rp, ...current].slice(0, 40);
    safeSet(KEYS.customRoleplays, next);
    return next;
  },

  deleteCustomRoleplay(roleplayId: string): RoleplayScenario[] {
    const next = this.getCustomRoleplays().filter((r) => r.id !== roleplayId);
    safeSet(KEYS.customRoleplays, next);
    return next;
  },

  getLocalLeaderboard(): ScoreRecord[] {
    return safeGet<ScoreRecord[]>(KEYS.leaderboard, []);
  },

  addLocalLeaderboardScore(entry: ScoreRecord): ScoreRecord[] {
    const next = [entry, ...this.getLocalLeaderboard()]
      .sort((a, b) => (b.score || 0) - (a.score || 0))
      .slice(0, 60);
    safeSet(KEYS.leaderboard, next);
    return next;
  },

  getLocalTeams(): Team[] {
    const existing = safeGet<Team[] | null>(KEYS.teams, null);
    if (Array.isArray(existing)) {
      let migrated = false;
      const cleaned = existing.map((t) => {
        if (t.id === 'teacher_hub_club' || t.channelKind === 'TEACHER_HUB') {
          migrated = true;
          return {
            ...t,
            id: 'club_general_lounge',
            name: 'Club Lounge — All Players',
            motto: 'Party rooms, word challenges, stickers & hangout chat!',
            leaderUid: 'club_lounge',
            leaderName: 'Club Host',
            channelKind: 'CLUB',
          };
        }
        if (t.name.includes('Squad')) {
          migrated = true;
          return { ...t, name: t.name.replace('Squad', 'Lounge'), channelKind: 'CLUB' };
        }
        return t;
      });
      if (migrated) safeSet(KEYS.teams, cleaned);
      return cleaned;
    }
    const defaults = createDefaultLocalClubs();
    safeSet(KEYS.teams, defaults);
    return defaults;
  },

  saveLocalTeams(teams: Team[]): Team[] {
    safeSet(KEYS.teams, teams);
    return teams;
  },

  addLocalTeam(team: Team): Team[] {
    const current = this.getLocalTeams().filter((t) => t.id !== team.id);
    const next = [team, ...current];
    safeSet(KEYS.teams, next);
    return next;
  },

  removeLocalTeam(teamId: string): Team[] {
    const next = this.getLocalTeams().filter((t) => t.id !== teamId);
    safeSet(KEYS.teams, next);
    const allMsgs = safeGet<Record<string, ChatMessage[]>>(KEYS.teamMessages, {});
    if (teamId in allMsgs) {
      delete allMsgs[teamId];
      safeSet(KEYS.teamMessages, allMsgs);
    }
    return next;
  },

  restoreDefaultTeams(): Team[] {
    const current = this.getLocalTeams();
    const defaults = createDefaultLocalClubs();
    const merged = [...current];
    for (const def of defaults) {
      if (!merged.some((t) => t.id === def.id)) {
        merged.push(def);
      }
    }
    safeSet(KEYS.teams, merged);
    safeSet(KEYS.hiddenClubIds, []);
    return merged;
  },

  getHiddenClubIds(): string[] {
    return safeGet<string[]>(KEYS.hiddenClubIds, []);
  },

  hideClubId(clubId: string): string[] {
    const current = this.getHiddenClubIds();
    const next = current.includes(clubId) ? current : [...current, clubId];
    safeSet(KEYS.hiddenClubIds, next);
    return next;
  },

  clearHiddenClubIds(): string[] {
    safeSet(KEYS.hiddenClubIds, []);
    return [];
  },

  getLocalMessages(teamId: string): ChatMessage[] {
    const all = safeGet<Record<string, ChatMessage[]>>(KEYS.teamMessages, {});
    return all[teamId] || [];
  },

  addLocalMessage(teamId: string, message: ChatMessage): ChatMessage[] {
    const all = safeGet<Record<string, ChatMessage[]>>(KEYS.teamMessages, {});
    const list = all[teamId] || [];
    if (!list.some((m) => m.id === message.id)) {
      all[teamId] = [...list, message].slice(-120);
      safeSet(KEYS.teamMessages, all);
    }
    return all[teamId];
  },

  toggleLocalMessagePin(teamId: string, messageId: string, pinned: boolean): ChatMessage[] {
    const all = safeGet<Record<string, ChatMessage[]>>(KEYS.teamMessages, {});
    const updated = (all[teamId] || [])
      .map((m) => (m.id === messageId ? { ...m, pinned } : m))
      .sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)) || (a.createdAtMs || 0) - (b.createdAtMs || 0));
    all[teamId] = updated;
    safeSet(KEYS.teamMessages, all);
    return updated;
  },

  deleteLocalMessage(teamId: string, messageId: string): ChatMessage[] {
    const all = safeGet<Record<string, ChatMessage[]>>(KEYS.teamMessages, {});
    const updated = (all[teamId] || []).filter((m) => m.id !== messageId);
    all[teamId] = updated;
    safeSet(KEYS.teamMessages, all);
    return updated;
  },

  getActiveTeamId(): string {
    const saved = safeGet<string>(KEYS.activeTeamId, 'club_general_lounge');
    return saved === 'teacher_hub_club' ? 'club_general_lounge' : saved;
  },

  setActiveTeamId(teamId: string): void {
    safeSet(KEYS.activeTeamId, teamId);
  },

  getTeamContributions(): TeamContribution[] {
    return safeGet<TeamContribution[]>(KEYS.teamContributions, []);
  },

  addTeamContribution(entry: TeamContribution): TeamContribution[] {
    const list = this.getTeamContributions();
    const next = [entry, ...list].slice(0, 120);
    safeSet(KEYS.teamContributions, next);
    return next;
  },

  getTeamMembers(teamId: string): TeamMember[] {
    const all = safeGet<Record<string, TeamMember[]> | null>(KEYS.teamMembers, null);
    if (!all) {
      const now = Date.now();
      const seeded: Record<string, TeamMember[]> = {
        team_falcon: [
          { id: 'mem_falcon_1', teamId: 'team_falcon', displayName: 'Falcon Lead', avatarColor: 'MINT', role: 'CAPTAIN', addedByUid: 'seed', createdAtMs: now - 400000 },
          { id: 'mem_falcon_2', teamId: 'team_falcon', displayName: 'Lina', avatarColor: 'INDIGO', role: 'PLAYER', addedByUid: 'seed', createdAtMs: now - 300000 },
          { id: 'mem_falcon_3', teamId: 'team_falcon', displayName: 'Zaid', avatarColor: 'AMBER', role: 'PLAYER', addedByUid: 'seed', createdAtMs: now - 200000 },
        ],
        team_aurora: [
          { id: 'mem_aurora_1', teamId: 'team_aurora', displayName: 'Aurora Lead', avatarColor: 'CORAL', role: 'CAPTAIN', addedByUid: 'seed', createdAtMs: now - 400000 },
          { id: 'mem_aurora_2', teamId: 'team_aurora', displayName: 'Nadia', avatarColor: 'PURPLE', role: 'PLAYER', addedByUid: 'seed', createdAtMs: now - 250000 },
        ],
      };
      safeSet(KEYS.teamMembers, seeded);
      return seeded[teamId] || [];
    }
    return all[teamId] || [];
  },

  getAllLocalTeamMembers(): Record<string, TeamMember[]> {
    this.getTeamMembers('team_falcon');
    return safeGet<Record<string, TeamMember[]>>(KEYS.teamMembers, {});
  },

  addTeamMember(teamId: string, member: TeamMember): TeamMember[] {
    const all = this.getAllLocalTeamMembers();
    const current = all[teamId] || [];
    const next = [...current.filter((m) => m.id !== member.id), member].slice(0, 40);
    all[teamId] = next;
    safeSet(KEYS.teamMembers, all);
    return next;
  },

  removeTeamMember(teamId: string, memberId: string): TeamMember[] {
    const all = this.getAllLocalTeamMembers();
    const current = all[teamId] || [];
    const next = current.filter((m) => m.id !== memberId);
    all[teamId] = next;
    safeSet(KEYS.teamMembers, all);
    return next;
  },

  getRecentStickers(): string[] {
    return safeGet<string[]>(KEYS.recentStickers, []);
  },

  pushRecentSticker(stickerId: string): string[] {
    const prev = this.getRecentStickers().filter((id) => id !== stickerId);
    const next = [stickerId, ...prev].slice(0, 12);
    safeSet(KEYS.recentStickers, next);
    return next;
  },

  getCardMasteryMap(): Record<string, CardMasteryState> {
    return safeGet<Record<string, CardMasteryState>>(KEYS.cardMastery, {});
  },

  saveCardMasteryState(state: CardMasteryState): Record<string, CardMasteryState> {
    const all = this.getCardMasteryMap();
    all[state.cardKey] = state;
    safeSet(KEYS.cardMastery, all);
    return all;
  },

  getMistakes(): MistakeReviewItem[] {
    return safeGet<MistakeReviewItem[]>(KEYS.mistakes, []);
  },

  addMistake(item: MistakeReviewItem): MistakeReviewItem[] {
    const cleanPrompt = String(item.prompt || '').trim();
    if (!cleanPrompt) return this.getMistakes();
    const existing = this.getMistakes().filter(
      (m) => m.id !== item.id && m.prompt.toLowerCase() !== cleanPrompt.toLowerCase()
    );
    const next = [item, ...existing].slice(0, 40);
    safeSet(KEYS.mistakes, next);
    return next;
  },

  removeMistake(id: string): MistakeReviewItem[] {
    const next = this.getMistakes().filter((m) => m.id !== id);
    safeSet(KEYS.mistakes, next);
    return next;
  },

  clearMistakes(): MistakeReviewItem[] {
    safeSet(KEYS.mistakes, []);
    return [];
  },

  getActiveRoomBookmark(): ActiveRoomBookmark | null {
    const bm = safeGet<ActiveRoomBookmark | null>(KEYS.activeRoom, null);
    if (!bm) return null;
    if (Date.now() - Number(bm.updatedAtMs || 0) > 6 * 3600 * 1000) {
      safeSet(KEYS.activeRoom, null);
      return null;
    }
    return bm;
  },

  saveActiveRoomBookmark(bookmark: ActiveRoomBookmark | null): void {
    safeSet(KEYS.activeRoom, bookmark);
  },

  getSessionMode(): PersistedSessionMode | null {
    const raw = safeGet<string | null>(KEYS.sessionMode, null);
    if (raw === 'CLOUD' || raw === 'OFFLINE') return raw;
    return null;
  },

  setSessionMode(mode: PersistedSessionMode | null): void {
    if (!mode) {
      try {
        if (typeof localStorage !== 'undefined') {
          localStorage.removeItem(KEYS.sessionMode);
        }
      } catch {
        // Ignore storage errors
      }
      void idbStorage.setState(KEYS.sessionMode, null);
      return;
    }
    safeSet(KEYS.sessionMode, mode);
  },
};
