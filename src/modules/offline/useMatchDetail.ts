import { useRef } from 'react';

import { getCachedMatch, rememberMatch } from './matchCache';
import { ApiError } from '../../core/api/ApiError';
import type { MatchDetail } from '../../core/api/types';
import { useAsync } from '../../core/hooks/useAsync';
import { matchRepository } from '../../infrastructure/repositories/apiRepositories';
import { useSession } from '../auth/SessionContext';

export type MatchDetailState = ReturnType<typeof useAsync<MatchDetail>> & {
  /** Preenchido quando a tela mostra a cópia local (RF05), com a data dela. */
  cachedAt: string | null;
};

/**
 * Detalhe da partida com o banco local por trás (RF05, RF52).
 *
 * Com rede: busca na API e guarda a cópia no SQLite. Sem rede: devolve a
 * cópia guardada e diz de quando ela é, para a tela avisar (RF68). Só a
 * falha de rede cai no cache; um 404 continua sendo erro.
 */
export function useMatchDetail(matchId: string): MatchDetailState {
  const { user } = useSession();
  const userId = user?.id ?? null;
  const cachedAt = useRef<string | null>(null);

  const state = useAsync<MatchDetail>(async () => {
    if (!matchId) throw new ApiError('Partida não informada', 400, 'MISSING_MATCH_ID');
    try {
      const detail = await matchRepository.detail(matchId);
      cachedAt.current = null;
      if (userId) rememberMatch(userId, detail).catch(() => undefined);
      return detail;
    } catch (caught) {
      const offline = caught instanceof ApiError && caught.isNetworkError;
      if (!offline || !userId) throw caught;
      const cached = await getCachedMatch(userId, matchId).catch(() => null);
      if (!cached) throw caught;
      cachedAt.current = cached.fetchedAt;
      return cached.detail;
    }
  }, [matchId, userId]);

  return { ...state, cachedAt: cachedAt.current };
}
