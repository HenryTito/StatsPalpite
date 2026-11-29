import type { FavoriteMatch } from '../../src/core/api/notificationTypes';
import { ALERT_CHANNELS } from '../../src/modules/notifications/channels';
import { applyChanges, sortFavorites } from '../../src/modules/notifications/domain/favoritos';

const favorito = (matchId: string, kickoffAt: string | null, removed = false): FavoriteMatch => ({
  matchId,
  removed,
  updatedAt: '2026-12-01T10:00:00Z',
  match: kickoffAt
    ? {
        id: matchId,
        kickoffAt,
        status: 'scheduled',
        score: { home: null, away: null },
        league: null,
        homeTeam: 'A',
        awayTeam: 'B',
        homeCrest: null,
        awayCrest: null,
      }
    : null,
});

describe('sincronização de favoritos entre aparelhos (RF38)', () => {
  it('aplica o que mudou: adiciona, atualiza e remove', () => {
    const local = {
      syncedAt: '2026-12-01T09:00:00Z',
      items: { a: favorito('a', '2026-12-02T20:00:00Z'), b: favorito('b', '2026-12-03T20:00:00Z') },
    };
    const next = applyChanges(
      local,
      [favorito('a', null, true), favorito('c', '2026-12-01T20:00:00Z')],
      '2026-12-01T10:00:00Z',
    );
    expect(Object.keys(next.items).sort()).toEqual(['b', 'c']);
    expect(next.syncedAt).toBe('2026-12-01T10:00:00Z');
  });

  it('a primeira sincronização substitui a cópia local inteira', () => {
    const local = { syncedAt: null, items: { velho: favorito('velho', '2026-12-02T20:00:00Z') } };
    const next = applyChanges(local, [favorito('novo', '2026-12-02T20:00:00Z')], 'x', true);
    expect(Object.keys(next.items)).toEqual(['novo']);
  });

  it('ordena pelo horário e deixa sem dados no fim', () => {
    const lista = sortFavorites({
      syncedAt: null,
      items: {
        x: favorito('x', null),
        late: favorito('late', '2026-12-05T20:00:00Z'),
        early: favorito('early', '2026-12-01T20:00:00Z'),
      },
    });
    expect(lista.map((item) => item.matchId)).toEqual(['early', 'late', 'x']);
  });
});

describe('canais de som por tipo (RF78)', () => {
  it('tem os canais que o backend usa, com sons diferentes', () => {
    const ids = ALERT_CHANNELS.map((channel) => channel.id);
    // Os mesmos de backend/src/services/notificationRules.js (CHANNELS + silencioso).
    expect(ids.sort()).toEqual(['alerta', 'apito', 'gol', 'lembrete', 'silencioso']);
    const sounds = ALERT_CHANNELS.map((channel) => channel.sound).filter(Boolean);
    expect(new Set(sounds).size).toBe(sounds.length);
  });

  it('o canal silencioso não toca nem vibra', () => {
    const silencioso = ALERT_CHANNELS.find((channel) => channel.id === 'silencioso');
    expect(silencioso).toMatchObject({ sound: null, vibrationPattern: null });
  });
});
