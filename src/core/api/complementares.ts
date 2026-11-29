import type { MatchTimeline } from './types';

/**
 * Tipos dos itens complementares da Sprint 3: grupos (RF23), áudio (RF50),
 * canal ao vivo (RF51) e relatório semanal (RF40).
 */

export type GroupRole = 'owner' | 'member';

export type GroupSummary = {
  id: string;
  name: string;
  memberCount: number;
  role: GroupRole;
  /** Só o dono recebe o código. */
  inviteCode: string | null;
  createdAt: string;
};

export type GroupRankingEntry = {
  position: number;
  user: { id: string; username: string };
  role: GroupRole;
  joinedAt: string;
  points: number;
  settled: number;
  hits: number;
};

export type GroupDetail = GroupSummary & { ranking: GroupRankingEntry[] };

export type PredictionAudioInfo = {
  durationMs: number;
  mimeType: string;
  sizeBytes: number;
  /** Caminho relativo à base da API. */
  url: string;
  createdAt: string;
};

export type LivePickChoice = 'home' | 'away' | 'none';

export type LivePickTally = {
  matchId: string;
  total: number;
  counts: Record<LivePickChoice, number>;
  percentages: Record<LivePickChoice, number>;
  myPick?: LivePickChoice | null;
};

/** Mensagens que o servidor manda pelo canal ao vivo. */
export type LiveServerMessage =
  | { type: 'welcome'; userId: string; pollSeconds: number }
  | { type: 'snapshot'; matchId: string; timeline: MatchTimeline; picks: LivePickTally }
  | {
      type: 'match';
      matchId: string;
      status: MatchTimeline['status'];
      minute: number | null;
      score: MatchTimeline['score'];
      summary: MatchTimeline['summary'];
    }
  | { type: 'events'; matchId: string; events: MatchTimeline['events'] }
  | { type: 'picks'; matchId: string; picks: LivePickTally }
  | { type: 'error'; code: string; message: string }
  | { type: 'pong'; at: string };

export type WeeklyReportPreference = {
  enabled: boolean;
  lastSentAt: string | null;
  delivery: 'smtp' | 'outbox';
};
