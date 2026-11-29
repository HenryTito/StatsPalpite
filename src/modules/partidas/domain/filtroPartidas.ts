/**
 * Filtro avançado da lista de partidas (RF16), sem React: a tradução do
 * filtro para a consulta da API fica aqui para ser testada.
 */
export type MatchStatusFilter = 'scheduled' | 'live' | 'finished' | 'postponed' | 'cancelled';
export type MatchOrder = 'kickoff_asc' | 'kickoff_desc';

export type MatchFilter = {
  /** Dia único, AAAA-MM-DD. Vazio, com nenhum outro critério, é hoje. */
  date: string | null;
  /** Intervalo de dias, inclusivo. Ignorado quando há `date`. */
  from: string | null;
  to: string | null;
  leagueId: string | null;
  leagueName: string | null;
  teamId: string | null;
  teamName: string | null;
  statuses: MatchStatusFilter[];
  onlyFavorites: boolean;
  order: MatchOrder;
};

export const EMPTY_FILTER: MatchFilter = {
  date: null,
  from: null,
  to: null,
  leagueId: null,
  leagueName: null,
  teamId: null,
  teamName: null,
  statuses: [],
  onlyFavorites: false,
  order: 'kickoff_asc',
};

/** Quantos critérios estão ativos, para o indicador no botão de filtros. */
export function countActive(filter: MatchFilter): number {
  return [
    filter.date,
    filter.from || filter.to,
    filter.leagueId,
    filter.teamId,
    filter.statuses.length > 0,
    filter.onlyFavorites,
    filter.order !== 'kickoff_asc',
  ].filter(Boolean).length;
}

export type MatchQuery = {
  date?: string;
  from?: string;
  to?: string;
  leagueId?: string;
  leagueIds?: string;
  teamId?: string;
  statuses?: string;
  ids?: string;
  order?: MatchOrder;
};

/**
 * Monta a consulta. Devolve `null` quando o resultado é sabidamente vazio
 * (só favoritas, sem nenhuma favorita), para a tela nem chamar a API.
 *
 * As ligas acompanhadas (RF58) valem quando o usuário não escolheu uma liga
 * no filtro: escolher uma liga é mais específico que a preferência geral.
 */
export function toMatchQuery(
  filter: MatchFilter,
  context: { followedLeagueIds?: string[] | null; favoriteIds?: string[] } = {},
): MatchQuery | null {
  const query: MatchQuery = {};

  if (filter.date) query.date = filter.date;
  else {
    if (filter.from) query.from = filter.from;
    if (filter.to) query.to = filter.to;
  }

  if (filter.leagueId) query.leagueId = filter.leagueId;
  else if (context.followedLeagueIds?.length) query.leagueIds = context.followedLeagueIds.join(',');

  if (filter.teamId) query.teamId = filter.teamId;
  if (filter.statuses.length) query.statuses = filter.statuses.join(',');

  if (filter.onlyFavorites) {
    const ids = context.favoriteIds ?? [];
    if (!ids.length) return null;
    query.ids = ids.slice(0, 100).join(',');
  }

  if (filter.order !== 'kickoff_asc') query.order = filter.order;
  return query;
}

/** Parte do filtro que sobrevive a fechar o app. Datas não: ficariam velhas. */
export function persistable(filter: MatchFilter): Partial<MatchFilter> {
  const { date: _date, from: _from, to: _to, ...rest } = filter;
  return rest;
}

/** Reconstrói um filtro salvo, tolerando versões antigas ou dados corrompidos. */
export function restore(saved: unknown): MatchFilter {
  if (!saved || typeof saved !== 'object') return EMPTY_FILTER;
  const value = saved as Partial<MatchFilter> & { status?: MatchStatusFilter | null };
  const validStatuses: MatchStatusFilter[] = [
    'scheduled',
    'live',
    'finished',
    'postponed',
    'cancelled',
  ];
  const statuses = Array.isArray(value.statuses)
    ? value.statuses.filter((item): item is MatchStatusFilter => validStatuses.includes(item))
    : // Formato da Sprint 1: uma situação só.
      value.status && validStatuses.includes(value.status)
      ? [value.status]
      : [];
  return {
    ...EMPTY_FILTER,
    leagueId: typeof value.leagueId === 'string' ? value.leagueId : null,
    leagueName: typeof value.leagueName === 'string' ? value.leagueName : null,
    teamId: typeof value.teamId === 'string' ? value.teamId : null,
    teamName: typeof value.teamName === 'string' ? value.teamName : null,
    statuses,
    onlyFavorites: value.onlyFavorites === true,
    order: value.order === 'kickoff_desc' ? 'kickoff_desc' : 'kickoff_asc',
  };
}
