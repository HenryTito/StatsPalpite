import { api } from '../../core/api/client';
import type { PredictionChoice } from '../../core/api/types';
import type {
  AchievementList,
  DailyChallenge,
  PracticeMatch,
  PracticeResult,
  PracticeSummary,
  SyncResponse,
} from '../../modules/gamificacao/types';

/** Sprint 3 — gamificação: conquistas (RF19), desafio diário (RF61) e prática (RF79). */
export const gamificationRepository = {
  achievements: () => api.get<AchievementList>('/achievements/me', { authenticated: true }),

  todayChallenge: () =>
    api.get<{ challenge: DailyChallenge | null }>('/challenges/today', { authenticated: true }),

  practiceMatches: (limit = 10) =>
    api.get<{ matches: PracticeMatch[] }>('/practice/matches', {
      authenticated: true,
      query: { limit },
    }),

  practice: (input: {
    matchId: string;
    choice: PredictionChoice;
    predictedScore?: { home: number; away: number } | null;
  }) => api.post<PracticeResult>('/practice/predictions', input, { authenticated: true }),

  practiceSummary: () => api.get<PracticeSummary>('/practice/me', { authenticated: true }),
};

/** Sprint 3 — sincronização (RF21) e integridade (RF73). */
export const syncRepository = {
  sync: (body: {
    since: string | null;
    items: {
      namespace: string;
      key: string;
      value?: unknown;
      deleted?: boolean;
      updatedAt: string;
    }[];
  }) => api.post<SyncResponse>('/sync', body, { authenticated: true }),

  checksum: (namespace: string) =>
    api.get<{ namespace: string; checksum: string; count: number }>('/sync/checksum', {
      authenticated: true,
      query: { namespace },
    }),
};
