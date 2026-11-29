import { api } from '../../core/api/client';
import { tokenStorage } from '../../core/api/tokenStorage';
import type {
  Accuracy,
  Budget,
  CommunityStats,
  GoalIntervals,
  LeagueComparison,
  MatchAnalysis,
  MatchLineups,
  MatchTimeline,
  Performance,
  PredictionInput,
  PredictionReplay,
  PublicPrediction,
  RankingChange,
  SegmentForecast,
  SocialCounters,
  TipOfTheDay,
  UserProfile,
  UserSearchResult,
  DailyDigest,
  GlobalSearchResponse,
  MatchDetail,
  MatchSummary,
  Prediction,
  PlayerResult,
  RankingEntry,
  RankingHistory,
  RoundBulletin,
  Session,
  TeamComparison,
  UserPosition,
  VenueResult,
} from '../../core/api/types';

/**
 * Implementacao dos repositorios contra a API. As telas dependem destes
 * objetos, nunca do cliente HTTP diretamente.
 */

export const authRepository = {
  async register(input: {
    email: string;
    username: string;
    password: string;
    passwordConfirmation: string;
    birthDate: string;
  }): Promise<Session> {
    const session = await api.post<Session>('/auth/register', input);
    await tokenStorage.save(session);
    return session;
  },

  async login(input: { email: string; password: string }): Promise<Session> {
    const session = await api.post<Session>('/auth/login', input);
    await tokenStorage.save(session);
    return session;
  },

  async logout(): Promise<void> {
    const stored = await tokenStorage.load();
    if (stored) {
      await api.post('/auth/logout', { refreshToken: stored.refreshToken }).catch(() => undefined);
    }
    await tokenStorage.clear();
  },

  me: () => api.get<{ user: Session['user'] }>('/auth/me', { authenticated: true }),

  checkUsername: (username: string) =>
    api.get<{ available: boolean; reason?: string }>('/auth/username-available', {
      query: { username },
    }),

  forgotPassword: (email: string) =>
    api.post<{ message: string; token?: string }>('/auth/forgot-password', { email }),

  resetPassword: (input: { token: string; password: string; passwordConfirmation: string }) =>
    api.post<{ message: string }>('/auth/reset-password', input),
};

export const matchRepository = {
  list: (
    query: {
      date?: string;
      leagueId?: string;
      teamId?: string;
      status?: string;
      limit?: number;
      /* RF16, filtro avançado (Sprint 3). Listas vão separadas por vírgula. */
      from?: string;
      to?: string;
      statuses?: string;
      leagueIds?: string;
      ids?: string;
      order?: 'kickoff_asc' | 'kickoff_desc';
    } = {},
  ) =>
    api.get<{ total: number; date: string | null; matches: MatchSummary[] }>('/matches', {
      // O "hoje" do servidor passa a ser o dia do aparelho, não o dia UTC.
      query: { ...query, tzOffset: new Date().getTimezoneOffset() },
    }),

  detail: (id: string) => api.get<MatchDetail>(`/matches/${id}`),

  compare: (homeTeamId: string, awayTeamId: string) =>
    api.get<TeamComparison>('/compare', { query: { homeTeamId, awayTeamId } }),

  venues: () => api.get<{ venues: VenueResult[] }>('/venues'),

  /** RF18, RF28, RF83 */
  analysis: (id: string, stake?: number) =>
    api.get<MatchAnalysis>(`/matches/${id}/analysis`, { query: { stake } }),

  /** RF22, RF81 */
  timeline: (id: string) => api.get<MatchTimeline>(`/matches/${id}/timeline`),

  lineups: (id: string, formation?: string) =>
    api.get<MatchLineups>(`/matches/${id}/lineups`, { query: { formation } }),

  /** RF60 */
  goalIntervals: (id: string) =>
    api.get<{ matchId: string; home: GoalIntervals; away: GoalIntervals }>(
      `/matches/${id}/goal-intervals`,
    ),

  /** RF72 */
  followingPredictions: (id: string) =>
    api.get<{ following: number; items: PublicPrediction[] }>(
      `/matches/${id}/following-predictions`,
      { authenticated: true },
    ),

  leagues: () =>
    api.get<{ leagues: { id: string; name: string; country: string; season: number }[] }>(
      '/leagues',
    ),
};

export const predictionRepository = {
  create: (input: PredictionInput) =>
    api.post<Prediction>('/predictions', input, { authenticated: true }),

  /** RF35: até 10 partidas, tudo ou nada. */
  createBatch: (items: PredictionInput[]) =>
    api.post<{ total: number; predictions: Prediction[] }>(
      '/predictions/batch',
      { items },
      { authenticated: true },
    ),

  mine: (status?: 'pending' | 'settled') =>
    api.get<{ total: number; predictions: Prediction[] }>('/predictions/me', {
      query: { status },
      authenticated: true,
    }),

  cancel: (id: string) =>
    api.post<Prediction>(`/predictions/${id}/cancel`, undefined, { authenticated: true }),

  /** RF47 */
  budget: () => api.get<Budget>('/predictions/budget', { authenticated: true }),

  /** RF55 */
  replay: (id: string) =>
    api.get<PredictionReplay>(`/predictions/${id}/replay`, { authenticated: true }),

  /** RF46 */
  highlight: () =>
    api.get<{ highlight: PublicPrediction | null }>('/predictions/highlight', {
      authenticated: true,
    }),

  like: (id: string) =>
    api.post<SocialCounters>(`/predictions/${id}/like`, undefined, { authenticated: true }),

  unlike: (id: string) =>
    api.delete<SocialCounters>(`/predictions/${id}/like`, { authenticated: true }),

  /** RF65: mandar o mesmo emoji de novo desfaz. */
  react: (id: string, emoji: string) =>
    api.post<SocialCounters>(`/predictions/${id}/reactions`, { emoji }, { authenticated: true }),
};

/** RF13 */
export const socialRepository = {
  feed: (before?: string) =>
    api.get<{ following: number; items: PublicPrediction[] }>('/feed', {
      query: { before },
      authenticated: true,
    }),

  search: (q: string) =>
    api.get<{ users: UserSearchResult[] }>('/users/search', { query: { q }, authenticated: true }),

  profile: (id: string) => api.get<UserProfile>(`/users/${id}`, { authenticated: true }),

  follow: (id: string) =>
    api.post<{ following: boolean }>(`/users/${id}/follow`, undefined, { authenticated: true }),

  unfollow: (id: string) =>
    api.delete<{ following: boolean }>(`/users/${id}/follow`, { authenticated: true }),
};

/** RF12, RF39, RF42, RF63, RF66, RF74 */
export const statsRepository = {
  performance: (days = 7) =>
    api.get<Performance>('/stats/me/performance', { query: { days }, authenticated: true }),

  accuracy: () => api.get<Accuracy>('/stats/me/accuracy', { authenticated: true }),

  forecast: () => api.get<SegmentForecast>('/stats/me/forecast', { authenticated: true }),

  community: () => api.get<CommunityStats>('/stats/community'),

  compareLeagues: (a: string, b: string) =>
    api.get<LeagueComparison>('/stats/leagues/compare', { query: { a, b } }),

  tip: () => api.get<TipOfTheDay>('/tips/today'),
};

export const searchRepository = {
  global: (q: string, types?: string) =>
    api.get<GlobalSearchResponse>('/search', { query: { q, types } }),

  players: (q: string) =>
    api.get<{ query: string; total: number; results: PlayerResult[] }>('/search/players', {
      query: { q },
    }),
};

export const rankingRepository = {
  list: (query: { limit?: number; offset?: number } = {}) =>
    api.get<{ total: number; entries: RankingEntry[] }>('/ranking', { query }),

  myPosition: () => api.get<UserPosition>('/ranking/me', { authenticated: true }),

  myHistory: (days = 30) =>
    api.get<RankingHistory>('/ranking/me/history', { query: { days }, authenticated: true }),

  /** RF84 */
  myChanges: () =>
    api.get<{ changes: RankingChange[] }>('/ranking/me/changes', { authenticated: true }),
};

export const digestRepository = {
  daily: (date?: string) =>
    api.get<DailyDigest>('/digest/daily', {
      query: { date, tzOffset: new Date().getTimezoneOffset() },
      authenticated: true,
    }),

  previousRound: (days = 7) =>
    api.get<RoundBulletin>('/digest/previous-round', { query: { days } }),
};
