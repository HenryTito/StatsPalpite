import { api } from '../../core/api/client';
import type {
  AdminPage,
  AdminRecord,
  AdminResourceSchema,
  AuditEntry,
  AuthUser,
  FlagReason,
  ModerationItem,
  ResultCorrection,
  ResultCorrectionOutcome,
  ScreenTimeReport,
} from '../../core/api/types';

/** Sprint 3 — painel de administração (Motor 8). Todas exigem papel admin. */
export const adminRepository = {
  resources: () =>
    api.get<{ resources: { name: string; label: string }[] }>('/admin/resources', {
      authenticated: true,
    }),

  schema: (resource: string) =>
    api.get<AdminResourceSchema>(`/admin/resources/${resource}/schema`, { authenticated: true }),

  list: (resource: string, query: { q?: string; page?: number; pageSize?: number } = {}) =>
    api.get<AdminPage>(`/admin/resources/${resource}`, { query, authenticated: true }),

  get: (resource: string, id: string) =>
    api.get<AdminRecord>(`/admin/resources/${resource}/${id}`, { authenticated: true }),

  create: (resource: string, values: Record<string, unknown>) =>
    api.post<AdminRecord>(`/admin/resources/${resource}`, values, { authenticated: true }),

  update: (resource: string, id: string, values: Record<string, unknown>) =>
    api.patch<AdminRecord>(`/admin/resources/${resource}/${id}`, values, { authenticated: true }),

  remove: (resource: string, id: string) =>
    api.delete<{ id: string; deleted: boolean }>(`/admin/resources/${resource}/${id}`, {
      authenticated: true,
    }),

  correctResult: (
    matchId: string,
    body: { homeGoals: number; awayGoals: number; reason: string },
  ) =>
    api.post<ResultCorrectionOutcome>(`/admin/matches/${matchId}/result`, body, {
      authenticated: true,
    }),

  corrections: (matchId: string) =>
    api.get<{ corrections: ResultCorrection[] }>(`/admin/matches/${matchId}/corrections`, {
      authenticated: true,
    }),

  audit: (query: { action?: string; username?: string; limit?: number; offset?: number } = {}) =>
    api.get<{ total: number; items: AuditEntry[] }>('/admin/audit', {
      query,
      authenticated: true,
    }),

  moderationQueue: () =>
    api.get<{ threshold: number; items: ModerationItem[] }>('/admin/moderation', {
      authenticated: true,
    }),

  moderate: (predictionId: string, decision: 'approve' | 'remove') =>
    api.post<{ predictionId: string; moderationStatus: string }>(
      `/admin/moderation/${predictionId}`,
      { decision },
      { authenticated: true },
    ),

  screenTime: (days = 7) =>
    api.get<ScreenTimeReport>('/admin/reports/screen-time', {
      query: { days },
      authenticated: true,
    }),
};

/** Preferências, exportação, sinalização e telemetria (RF58, RF17, RF85, RF64). */
export const personalizationRepository = {
  setFollowedLeagues: (followedLeagueIds: string[] | null) =>
    api.patch<{ user: AuthUser }>(
      '/users/me/preferences',
      { followedLeagueIds },
      { authenticated: true },
    ),

  exportPredictionsCsv: () =>
    api.get<string>('/predictions/me/export.csv', { authenticated: true, responseType: 'text' }),

  flagPrediction: (predictionId: string, reason: FlagReason) =>
    api.post<{ predictionId: string; flags: number; moderationStatus: string }>(
      `/predictions/${predictionId}/flags`,
      { reason },
      { authenticated: true },
    ),

  /** Sem token de propósito: o relatório de tempo por tela é anônimo. */
  sendScreenTime: (body: {
    day: string;
    entries: { screen: string; seconds: number; visits: number }[];
  }) => api.post<{ accepted: number }>('/telemetry/screen-time', body),
};
