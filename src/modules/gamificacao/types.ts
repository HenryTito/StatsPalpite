import type { MatchSummary, PredictionChoice } from '../../core/api/types';

/** Sprint 3 — tipos da gamificação (RF19, RF61, RF79) e da sincronização (RF21, RF73). */

export type AchievementCode =
  | 'first_prediction'
  | 'ten_predictions'
  | 'first_win'
  | 'exact_score'
  | 'streak_3'
  | 'centurion'
  | 'top_3'
  | 'challenger'
  | 'social'
  | 'practice_10';

export type Achievement = {
  code: AchievementCode;
  unlocked: boolean;
  unlockedAt: string | null;
  /** 0 a 1. */
  progress: number;
};

export type AchievementList = {
  achievements: Achievement[];
  unlockedCount: number;
  total: number;
  newlyUnlocked: AchievementCode[];
};

export type DailyChallenge = {
  day: string;
  bonusPoints: number;
  match: MatchSummary;
  open: boolean;
  myPrediction: {
    id: string;
    choice: PredictionChoice;
    stake: number;
    status: 'pending' | 'won' | 'lost' | 'cancelled';
    pointsAwarded: number | null;
  } | null;
  bonusAwarded: number | null;
};

export type PracticeMatch = {
  id: string;
  league: string | null;
  homeTeam: string | null;
  awayTeam: string | null;
  homeCrest: string | null;
  awayCrest: string | null;
  kickoffAt: string;
};

export type PracticeResult = {
  id: string;
  status: 'won' | 'lost';
  exact: boolean;
  pointsAwarded: number;
  stake: number;
  choice: PredictionChoice;
  predictedScore: { home: number; away: number } | null;
  finalScore: { home: number; away: number };
  match: { id: string; homeTeam: string | null; awayTeam: string | null };
};

export type PracticeSummary = {
  total: number;
  wins: number;
  points: number;
  hitRate: number | null;
  stake: number;
  recent: {
    id: string;
    status: 'won' | 'lost';
    pointsAwarded: number;
    choice: PredictionChoice;
    match: {
      id: string | null;
      homeTeam: string | null;
      awayTeam: string | null;
      finalScore: { home: number | null; away: number | null };
    };
    createdAt: string;
  }[];
};

export type RemoteSyncItem = {
  namespace: string;
  key: string;
  value: unknown;
  deleted: boolean;
  updatedAt: string;
  serverUpdatedAt: string;
};

export type SyncResponse = {
  serverTime: string;
  applied: { namespace: string; key: string }[];
  conflicts: RemoteSyncItem[];
  changes: RemoteSyncItem[];
};
