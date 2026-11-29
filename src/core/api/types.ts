/** Contratos de resposta da API, espelhando docs/api.md do backend. */

export type AuthUser = {
  id: string;
  email: string;
  username: string;
  role: 'user' | 'admin';
  points: number;
  locale: string;
  /** Ligas acompanhadas (RF58). Nulo ou ausente: todas. */
  followedLeagueIds?: string[] | null;
};

export type Session = {
  user: AuthUser;
  accessToken: string;
  refreshToken: string;
  refreshTokenExpiresAt: string;
};

export type Probability = {
  home: number;
  draw: number;
  away: number;
  confidence: number;
};

export type TeamRef = {
  id: string;
  name: string;
  shortName: string | null;
  /** Escudo vindo da fonte; o Football-Data serve PNG e às vezes SVG. */
  crestUrl?: string | null;
};

/** RF45: setas das últimas 5 partidas, da mais antiga para a mais recente. */
export type Trend = {
  direction: 'up' | 'down' | 'stable';
  slope: number;
  arrows: ('up' | 'flat' | 'down')[];
};

export type CommunityBreakdown = {
  home: number;
  draw: number;
  away: number;
  total: number;
  percentages?: { home: number; draw: number; away: number };
};

export type MatchSummary = {
  id: string;
  externalId: string;
  league: { id: string; name: string; country: string } | null;
  homeTeam: TeamRef | null;
  awayTeam: TeamRef | null;
  venue: { id: string; name: string; city: string | null } | null;
  kickoffAt: string;
  status: 'scheduled' | 'live' | 'finished' | 'postponed' | 'cancelled';
  minute: number | null;
  score: { home: number | null; away: number | null };
  round: string | null;
  probability: Probability;
  form: { home: string[]; away: string[] };
  /** RF59: forma dos últimos 6 jogos, de 0 a 100. */
  formIndex?: { home: number; away: number };
  trend?: { home: Trend; away: Trend };
  /** RF70: só existe depois do apito final. */
  surprise?: { index: number; label: 'zebra' | 'surpresa' | 'esperado' } | null;
  syncedAt: string | null;
  /** RF68: dados com mais de 48 horas sem sincronizar. */
  stale: boolean;
};

export type MatchStatistics = {
  homePossession: string | null;
  awayPossession: string | null;
  homeShots: string | null;
  awayShots: string | null;
  homeShotsOnTarget: string | null;
  awayShotsOnTarget: string | null;
  homeFouls: string | null;
  awayFouls: string | null;
  homeCorners: string | null;
  awayCorners: string | null;
  homeOffsides: string | null;
  awayOffsides: string | null;
  homePassAccuracy: string | null;
  awayPassAccuracy: string | null;
};

export type Weather = {
  temperatureC: number;
  feelsLikeC: number | null;
  condition: string;
  humidity: number | null;
  windKph: number | null;
  precipitationMm: number | null;
  observedFor: string;
};

export type MatchDetail = MatchSummary & {
  statistics: MatchStatistics | null;
  referee: {
    id: string;
    name: string;
    matchesOfficiated: number;
    averages: {
      fouls: string | null;
      yellowCards: string | null;
      redCards: string | null;
      penalties: string | null;
    };
  } | null;
  injuries: {
    id: string;
    teamId: string;
    player: { id: string; name: string } | null;
    reason: string;
    status: 'out' | 'doubtful' | 'suspended';
    reportedAt: string;
  }[];
  weather: Weather | null;
  /** RF24 */
  community?: CommunityBreakdown | null;
};

export type TeamComparison = {
  homeTeam: TeamRef;
  awayTeam: TeamRef;
  record: { homeWins: number; draws: number; awayWins: number; played: number };
  goals: { for: number; against: number };
  form: {
    home: { results: string[]; score: number };
    away: { results: string[]; score: number };
  };
  probability: Probability;
  history: {
    id: string;
    kickoffAt: string;
    homeTeam: string;
    awayTeam: string;
    score: { home: number | null; away: number | null };
    league: string | null;
  }[];
};

export type SearchResult = {
  type: 'team' | 'player' | 'league' | 'venue';
  id: string;
  name: string;
  score: number;
};

export type GlobalSearchResponse = {
  query: string;
  total: number;
  suggestions: string[];
  results: SearchResult[];
};

export type PlayerResult = {
  id: string;
  name: string;
  position: string | null;
  team: { id: string; name: string; league: string | null } | null;
  statistics: {
    appearances: number;
    goals: number;
    assists: number;
    yellowCards: number;
    redCards: number;
  };
  score: number;
};

export type VenueResult = {
  id: string;
  name: string;
  city: string | null;
  capacity: number | null;
  openedYear: number | null;
  coordinates: { latitude: number; longitude: number } | null;
};

export type RankingEntry = {
  position: number;
  userId: string;
  username: string;
  points: number;
};

export type UserPosition = {
  userId: string;
  username: string;
  position: number;
  points: number;
  pointsToClimb: number;
  leaderPoints: number;
  /** RF80 */
  pointsToLeader?: number;
};

export type RankingHistory = {
  userId: string;
  days: number;
  points: { date: string; position: number; points: number }[];
  change: number;
  best: number | null;
  worst: number | null;
};

export type DailyDigest = {
  date: string;
  totals: { matches: number; live: number; finished: number };
  highlights: (MatchSummary & {
    community: {
      home: number;
      draw: number;
      away: number;
      total: number;
      percentages?: { home: number; draw: number; away: number };
    } | null;
  })[];
  ranking: UserPosition | null;
};

export type RoundBulletin = {
  period: { from: string; to: string };
  totals: { matches: number; predictionsSettled: number };
  results: {
    id: string;
    league: string | null;
    homeTeam: string | null;
    awayTeam: string | null;
    score: { home: number | null; away: number | null };
    kickoffAt: string;
  }[];
  topPredictions: {
    username: string | null;
    match: string | null;
    choice: string;
    stake: number;
    pointsAwarded: number;
  }[];
  biggestMisses: {
    username: string | null;
    match: string | null;
    choice: string;
    stake: number;
    pointsAwarded: number;
  }[];
};

export type PredictionChoice = 'home' | 'draw' | 'away';

export type Prediction = {
  id: string;
  choice: PredictionChoice;
  stake: number;
  predictedScore?: { home: number; away: number } | null;
  hasReplay?: boolean;
  justification: string | null;
  /** RF85: o dono vê se a moderação ocultou o texto. */
  moderationStatus?: ModerationStatus;
  status: 'pending' | 'won' | 'lost' | 'cancelled';
  pointsAwarded: number | null;
  settledAt: string | null;
  createdAt: string;
  match: {
    id: string;
    league: string | null;
    homeTeam: string | null;
    awayTeam: string | null;
    homeCrest?: string | null;
    awayCrest?: string | null;
    kickoffAt: string;
    status: MatchSummary['status'];
    score: { home: number | null; away: number | null };
  } | null;
};

/* ---------- Sprint 2 ---------- */

export type PredictionInput = {
  matchId: string;
  choice: PredictionChoice;
  stake: number;
  predictedScore?: { home: number; away: number };
  justification?: string;
};

/** RF47 */
export type Budget = { limit: number; used: number; remaining: number; resetsAt: string };

export type SocialCounters = {
  likes: number;
  likedByMe: boolean;
  reactions: Record<string, number>;
  myReactions: string[];
};

/** Palpite visto por outra pessoa, no feed (RF13) e no modo espectador (RF72). */
export type PublicPrediction = Prediction & {
  user: { id: string; username: string } | null;
  social: SocialCounters;
  /** RF50 (Sprint 3): áudio de até 30 s gravado por quem palpitou. */
  audio?: import('./complementares').PredictionAudioInfo | null;
  /** RF85: a justificativa foi ocultada pela moderação. */
  moderated?: boolean;
};

export type PredictionReplay = {
  prediction: Prediction;
  username: string | null;
  then: {
    capturedAt: string;
    probability: Probability;
    form: { home: string[]; away: string[] };
    formIndex: { home: number; away: number };
    trend: { home: Trend; away: Trend };
    injuries: { home: number; away: number };
  };
  now: {
    probability: Probability;
    formIndex: { home: number; away: number };
    trend?: { home: Trend; away: Trend };
    injuries?: { home: number; away: number };
    status: MatchSummary['status'];
    score: { home: number | null; away: number | null };
    outcome: PredictionChoice | null;
  };
};

export type ConfidenceFactor = {
  key: 'probability' | 'form' | 'headToHead' | 'injuries' | 'weather';
  weight: number;
  value: number;
  contribution: number;
};

export type CostBenefitOption = {
  choice: PredictionChoice;
  probability: number;
  payout: number;
  expectedPoints: number;
  returnPerPoint: number;
  rating: 'favoravel' | 'neutro' | 'desfavoravel';
};

/** RF18, RF28, RF83 */
export type MatchAnalysis = {
  matchId: string;
  probability: Probability;
  confidence: { choice: PredictionChoice; score: number; factors: ConfidenceFactor[] }[];
  simulation: {
    iterations: number;
    expectedGoals: { home: number; away: number };
    outcomes: { home: number; draw: number; away: number };
    averageGoals: number;
    over25: number;
    bothTeamsScore: number;
    topScores: { home: number; away: number; probability: number }[];
  };
  costBenefit: {
    stake: number;
    options: CostBenefitOption[];
    exact: (Omit<CostBenefitOption, 'choice'> & { score: { home: number; away: number } }) | null;
    recommendation: PredictionChoice;
  };
  scoreGrid: { home: number; away: number; probability: number }[];
};

export type MatchEventType =
  | 'goal'
  | 'own_goal'
  | 'penalty_goal'
  | 'missed_penalty'
  | 'yellow_card'
  | 'red_card'
  | 'substitution';

export type MatchEvent = {
  id: string;
  minute: number;
  extraMinute: number | null;
  type: MatchEventType;
  side: 'home' | 'away';
  player: string | null;
  relatedPlayer: string | null;
  score: { home: number; away: number } | null;
};

type SideSummary = {
  goals: {
    minute: number;
    extraMinute: number | null;
    player: string | null;
    type: MatchEventType;
  }[];
  yellowCards: number;
  redCards: number;
  substitutions: number;
};

/** RF22, RF81 */
export type MatchTimeline = {
  matchId: string;
  status: MatchSummary['status'];
  minute: number | null;
  score: { home: number | null; away: number | null };
  events: MatchEvent[];
  summary: {
    home: SideSummary;
    away: SideSummary;
    firstGoal: { side: 'home' | 'away'; minute: number } | null;
    winningGoal: { side: 'home' | 'away'; minute: number; player: string | null } | null;
    complete: boolean;
  };
  /** Quando consultar de novo; null encerra o polling. */
  pollAfterSeconds: number | null;
};

export type LineupRole = 'GOL' | 'ZAG' | 'LAT' | 'MEI' | 'ATA';

export type TeamLineup = {
  teamId: string;
  name: string;
  shortName: string | null;
  crestUrl: string | null;
  coach: { name: string } | null;
  formation: string;
  source: 'probable' | 'confirmed';
  incomplete: boolean;
  squadSize: number;
  players: { id: string; name: string; role: LineupRole; position: string | null }[];
  unavailable: { id: string; name: string }[];
};

export type MatchLineups = { matchId: string; home: TeamLineup; away: TeamLineup };

/** RF60 */
export type GoalIntervals = {
  teamId: string;
  matches: number;
  matchesWithEvents: number;
  intervals: { interval: string; scored: number; conceded: number }[];
};

/** RF12 */
export type Performance = {
  days: number;
  series: { date: string; settled: number; won: number; points: number; hitRate: number | null }[];
  totals: { settled: number; won: number; points: number; hitRate: number | null };
};

type AccuracyRow = {
  key: string;
  label: string;
  settled: number;
  won: number;
  points: number;
  hitRate: number | null;
};

/** RF39 */
export type Accuracy = {
  overall: { settled: number; won: number; exact: number; points: number; hitRate: number | null };
  byLeague: AccuracyRow[];
  byChoice: AccuracyRow[];
};

type ForecastRow = {
  key: string;
  label: string;
  settled: number;
  hitRate: number | null;
  expectedHitRate: number;
  returnPerPoint: number | null;
};

/** RF74 */
export type SegmentForecast = {
  overall: ForecastRow;
  league: ForecastRow[];
  choice: ForecastRow[];
  stakeBand: ForecastRow[];
  strongest: (ForecastRow & { segment: string }) | null;
  weakest: (ForecastRow & { segment: string }) | null;
};

/** RF66 */
export type CommunityStats = {
  users: number;
  activeUsers: number;
  predictions: number;
  settled: number;
  hitRate: number | null;
  exactScores: number;
  pointsAwarded: number;
  averageStake: number | null;
  choices: { choice: PredictionChoice; share: number | null; hitRate: number | null }[];
  topLeagues: { id: string; name: string; predictions: number; hitRate: number | null }[];
};

/** RF63 */
export type LeagueComparison = {
  leagues: {
    id: string;
    name: string;
    country: string;
    matches: number;
    metrics: {
      goalsPerMatch: number | null;
      homeWinRate: number | null;
      drawRate: number | null;
      awayWinRate: number | null;
      over25Rate: number | null;
      bothScoreRate: number | null;
      cleanSheetRate: number | null;
    };
  }[];
};

/** RF84 */
export type RankingChange = {
  id: string;
  at: string;
  previousPosition: number;
  newPosition: number;
  delta: number;
  pointsBefore: number;
  pointsAfter: number;
  match: { id: string; label: string } | null;
};

export type UserProfile = {
  id: string;
  username: string;
  points: number;
  followers: number;
  following: number;
  isFollowing: boolean;
  isMe: boolean;
  settled: number;
  hitRate: number | null;
};

export type UserSearchResult = {
  id: string;
  username: string;
  points: number;
  isFollowing: boolean;
  isMe: boolean;
};

/** RF42 */
export type TipOfTheDay = {
  tip: {
    match: {
      id: string;
      league: string | null;
      homeTeam: string | null;
      awayTeam: string | null;
      homeCrest: string | null;
      awayCrest: string | null;
      kickoffAt: string;
    };
    choice: PredictionChoice;
    confidence: number;
    probabilities: { home: number; draw: number; away: number };
    candidates: number;
  } | null;
  model: {
    kind: string;
    trainedOn: number;
    trainingError: number | null;
    trainedAt: string;
    limitations: string;
  };
};

/* ---------- Sprint 3 — admin/personalização ---------- */

export type ModerationStatus = 'visible' | 'hidden' | 'approved' | 'removed';
export type FlagReason = 'spam' | 'offensive' | 'other';

/** Campo de um recurso administrável, descrito pelo backend a partir do model (B087). */
export type AdminField = {
  name: string;
  type:
    'string' | 'text' | 'integer' | 'decimal' | 'boolean' | 'date' | 'datetime' | 'uuid' | 'enum';
  required: boolean;
  nullable: boolean;
  maxLength?: number;
  values?: string[];
  min?: number;
  max?: number;
  /** Recurso referenciado por um campo uuid (ex.: leagueId → leagues). */
  reference?: string;
};

export type AdminResourceSchema = { label: string; fields: AdminField[]; searchable: boolean };

export type AdminRecord = Record<string, unknown> & { id: string; _title: string };

export type AdminPage = { total: number; page: number; pageSize: number; items: AdminRecord[] };

export type ResultCorrectionOutcome = {
  changed: boolean;
  matchId: string;
  score: { home: number; away: number };
  rescored: number;
  newlySettled: number;
  pointsMoved: number;
  correctionId: string | null;
};

export type ResultCorrection = {
  id: string;
  at: string;
  admin: string | null;
  previous: { home: number | null; away: number | null; status: string };
  score: { home: number; away: number };
  reason: string;
  predictionsRescored: number;
};

export type AuditEntry = {
  id: string;
  at: string;
  action: string;
  resource: string | null;
  user: { id: string; username: string | null } | null;
  ipAddress: string | null;
  metadata: Record<string, unknown> | null;
};

export type ModerationItem = {
  predictionId: string;
  author: string | null;
  match: string | null;
  justification: string | null;
  moderationStatus: ModerationStatus;
  flags: number;
  reasons: Record<FlagReason, number>;
};

export type ScreenTimeReport = {
  from: string;
  to: string;
  totalSeconds: number;
  screens: {
    screen: string;
    seconds: number;
    visits: number;
    averageSeconds: number;
    share: number;
  }[];
};
