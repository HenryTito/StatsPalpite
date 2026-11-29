import {
  countActive,
  EMPTY_FILTER,
  persistable,
  restore,
  toMatchQuery,
} from '../../src/modules/partidas/domain/filtroPartidas';

describe('filtro avançado de partidas (RF16)', () => {
  it('sem critério nenhum, a consulta é vazia (hoje, como antes)', () => {
    expect(toMatchQuery(EMPTY_FILTER)).toEqual({});
    expect(countActive(EMPTY_FILTER)).toBe(0);
  });

  it('dia único vence o intervalo; listas vão separadas por vírgula', () => {
    const filtro = {
      ...EMPTY_FILTER,
      date: '2026-12-01',
      from: '2026-11-01',
      to: '2026-11-30',
      statuses: ['scheduled' as const, 'live' as const],
      order: 'kickoff_desc' as const,
    };
    expect(toMatchQuery(filtro)).toEqual({
      date: '2026-12-01',
      statuses: 'scheduled,live',
      order: 'kickoff_desc',
    });
    expect(toMatchQuery({ ...filtro, date: null })).toMatchObject({
      from: '2026-11-01',
      to: '2026-11-30',
    });
  });

  it('ligas acompanhadas (RF58) valem só sem liga escolhida no filtro', () => {
    expect(toMatchQuery(EMPTY_FILTER, { followedLeagueIds: ['a', 'b'] })).toEqual({
      leagueIds: 'a,b',
    });
    expect(
      toMatchQuery({ ...EMPTY_FILTER, leagueId: 'c' }, { followedLeagueIds: ['a', 'b'] }),
    ).toEqual({ leagueId: 'c' });
  });

  it('só favoritas sem nenhuma favorita não consulta a API', () => {
    const filtro = { ...EMPTY_FILTER, onlyFavorites: true };
    expect(toMatchQuery(filtro, { favoriteIds: [] })).toBeNull();
    expect(toMatchQuery(filtro, { favoriteIds: ['x', 'y'] })).toEqual({ ids: 'x,y' });
    expect(countActive(filtro)).toBe(1);
  });

  it('persiste sem as datas e restaura o formato antigo da Sprint 1', () => {
    const salvo = persistable({ ...EMPTY_FILTER, date: '2026-12-01', leagueId: 'l' });
    expect(salvo).not.toHaveProperty('date');
    expect(restore(salvo).leagueId).toBe('l');
    expect(restore({ status: 'live' }).statuses).toEqual(['live']);
    expect(restore({ statuses: ['live', 'bagunça'] }).statuses).toEqual(['live']);
    expect(restore('lixo')).toEqual(EMPTY_FILTER);
  });
});
