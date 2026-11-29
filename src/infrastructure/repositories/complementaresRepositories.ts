import { File, Paths } from 'expo-file-system';

import { ApiError } from '../../core/api/ApiError';
import { api, apiRequest } from '../../core/api/client';
import type {
  GroupDetail,
  GroupSummary,
  LivePickChoice,
  LivePickTally,
  PredictionAudioInfo,
  WeeklyReportPreference,
} from '../../core/api/complementares';
import { apiConfig } from '../../core/api/config';
import { tokenStorage } from '../../core/api/tokenStorage';

/**
 * Repositórios dos itens complementares da Sprint 3: grupos (RF23), áudio
 * (RF50), palpite ao vivo pela rota REST (RF51) e relatório semanal (RF40).
 */

const auth = { authenticated: true } as const;

export const groupRepository = {
  list: () => api.get<{ groups: GroupSummary[] }>('/groups', auth),
  create: (name: string) => api.post<GroupSummary>('/groups', { name }, auth),
  join: (code: string) => api.post<GroupSummary>('/groups/join', { code }, auth),
  detail: (id: string) => api.get<GroupDetail>(`/groups/${id}`, auth),
  leave: (id: string) =>
    api.post<{ left: boolean; deleted: boolean }>(`/groups/${id}/leave`, undefined, auth),
  regenerateCode: (id: string) =>
    api.post<{ inviteCode: string }>(`/groups/${id}/invite-code`, undefined, auth),
};

export const livePickRepository = {
  tally: (matchId: string) => api.get<LivePickTally>(`/matches/${matchId}/live-picks`, auth),
  pick: (matchId: string, pick: LivePickChoice) =>
    api.post<LivePickTally>(`/matches/${matchId}/live-picks`, { pick }, auth),
};

/**
 * Requisição autenticada que não é JSON (upload multipart, download de PDF).
 * Com 401, força a renovação da sessão por uma chamada comum e tenta de novo.
 */
async function withFreshToken<T>(run: (accessToken: string) => Promise<T>): Promise<T> {
  const stored = await tokenStorage.load();
  if (!stored) throw new ApiError('Sessão expirada', 401, 'MISSING_TOKEN');
  try {
    return await run(stored.accessToken);
  } catch (error) {
    if (!(error instanceof ApiError) || !error.isUnauthorized) throw error;
    await apiRequest('/auth/me', auth);
    const renewed = await tokenStorage.load();
    if (!renewed) throw error;
    return run(renewed.accessToken);
  }
}

async function failure(response: Response): Promise<ApiError> {
  try {
    const payload = await response.json();
    return new ApiError(
      payload?.error?.message ?? `Erro ${response.status}`,
      response.status,
      payload?.error?.code ?? null,
      payload?.error?.details ?? null,
    );
  } catch {
    return new ApiError(`Erro ${response.status}`, response.status, null, null);
  }
}

export const audioRepository = {
  /** Endereço absoluto do áudio, para o player. */
  url: (audio: PredictionAudioInfo) => `${apiConfig.baseUrl}${audio.url}`,

  async headers(): Promise<Record<string, string>> {
    const stored = await tokenStorage.load();
    return stored ? { Authorization: `Bearer ${stored.accessToken}` } : {};
  },

  upload: (predictionId: string, fileUri: string, durationMs: number) =>
    withFreshToken(async (accessToken) => {
      const form = new FormData();
      form.append('durationMs', String(Math.round(durationMs)));
      // O fetch do SDK 56 não aceita mais {uri, name, type} no FormData
      // ("Unsupported FormDataPart implementation"): o arquivo precisa ser um
      // Blob, e o File do expo-file-system é um.
      form.append('audio', new File(fileUri), 'palpite.m4a');
      const response = await fetch(`${apiConfig.baseUrl}/predictions/${predictionId}/audio`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${accessToken}` },
        body: form,
      }).catch(() => {
        throw ApiError.offline();
      });
      if (!response.ok) throw await failure(response);
      return (await response.json()) as PredictionAudioInfo;
    }),

  remove: (predictionId: string) =>
    api.delete<{ removed: boolean }>(`/predictions/${predictionId}/audio`, auth),
};

export const reportRepository = {
  preference: () => api.get<WeeklyReportPreference>('/reports/weekly/preference', auth),
  setPreference: (enabled: boolean) =>
    api.put<WeeklyReportPreference>('/reports/weekly/preference', { enabled }, auth),

  /** Baixa a prévia do PDF para o cache e devolve o endereço local. */
  downloadPreview: () =>
    withFreshToken(async (accessToken) => {
      const target = new File(Paths.cache, `relatorio-semanal-${Date.now()}.pdf`);
      try {
        const saved = await File.downloadFileAsync(
          `${apiConfig.baseUrl}/reports/weekly/preview`,
          target,
          { headers: { Authorization: `Bearer ${accessToken}` } },
        );
        return saved.uri;
      } catch {
        throw ApiError.offline();
      }
    }),
};
