import type { LiveServerMessage } from '../../src/core/api/complementares';
import type { MatchTimeline } from '../../src/core/api/types';
import { aplicarMensagem, urlDoCanal, type EstadoAoVivo } from '../../src/modules/aovivo/canal';
import { codigoValido, formatarCodigo, normalizarCodigo } from '../../src/modules/grupos/codigo';

const MATCH = '11111111-1111-1111-1111-111111111111';

function timeline(parcial: Partial<MatchTimeline> = {}): MatchTimeline {
  return {
    matchId: MATCH,
    status: 'live',
    minute: 10,
    score: { home: 0, away: 0 },
    events: [],
    summary: {
      home: { goals: [], yellowCards: 0, redCards: 0, substitutions: 0 },
      away: { goals: [], yellowCards: 0, redCards: 0, substitutions: 0 },
      firstGoal: null,
      winningGoal: null,
      complete: false,
    } as unknown as MatchTimeline['summary'],
    pollAfterSeconds: 30,
    ...parcial,
  };
}

const vazio: EstadoAoVivo = { timeline: null, picks: null };
const tally = (myPick?: 'home' | 'away' | 'none' | null) => ({
  matchId: MATCH,
  total: 2,
  counts: { home: 1, away: 1, none: 0 },
  percentages: { home: 50, away: 50, none: 0 },
  ...(myPick !== undefined ? { myPick } : {}),
});

describe('canal ao vivo (RF51)', () => {
  it('troca http por ws e aponta para /live', () => {
    expect(urlDoCanal('http://10.0.2.2:3333/api/v1')).toBe('ws://10.0.2.2:3333/api/v1/live');
    expect(urlDoCanal('https://api.exemplo.com/api/v1/')).toBe('wss://api.exemplo.com/api/v1/live');
  });

  it('snapshot define o estado; placar novo atualiza sem perder os lances', () => {
    const inicial = aplicarMensagem(
      vazio,
      { type: 'snapshot', matchId: MATCH, timeline: timeline(), picks: tally(null) },
      MATCH,
    );
    expect(inicial.timeline?.minute).toBe(10);

    const gol = aplicarMensagem(
      inicial,
      {
        type: 'match',
        matchId: MATCH,
        status: 'live',
        minute: 33,
        score: { home: 1, away: 0 },
        summary: inicial.timeline!.summary,
      },
      MATCH,
    );
    expect(gol.timeline).toMatchObject({ minute: 33, score: { home: 1, away: 0 } });
  });

  it('lances novos entram uma vez só, mesmo repetidos', () => {
    const evento = {
      id: 'e1',
      minute: 33,
      extraMinute: null,
      type: 'goal',
      side: 'home',
      player: 'Fulano',
      relatedPlayer: null,
      score: { home: 1, away: 0 },
    } as unknown as MatchTimeline['events'][number];
    const base: EstadoAoVivo = { timeline: timeline(), picks: null };
    const mensagem: LiveServerMessage = { type: 'events', matchId: MATCH, events: [evento] };
    const uma = aplicarMensagem(base, mensagem, MATCH);
    const duas = aplicarMensagem(uma, mensagem, MATCH);
    expect(duas.timeline?.events).toHaveLength(1);
  });

  it('ignora mensagem de outra partida', () => {
    const base: EstadoAoVivo = { timeline: timeline(), picks: null };
    const outra = aplicarMensagem(
      base,
      { type: 'picks', matchId: 'outra', picks: tally('home') },
      MATCH,
    );
    expect(outra).toBe(base);
  });

  it('contagem vinda de outra pessoa mantém a minha escolha', () => {
    const minha = aplicarMensagem(
      vazio,
      { type: 'picks', matchId: MATCH, picks: tally('away') },
      MATCH,
    );
    const deOutro = aplicarMensagem(
      minha,
      { type: 'picks', matchId: MATCH, picks: tally() },
      MATCH,
    );
    expect(deOutro.picks?.myPick).toBe('away');
  });
});

describe('código de convite (RF23)', () => {
  it('normaliza minúsculas, espaços e hífen', () => {
    expect(normalizarCodigo(' abcd-2345 ')).toBe('ABCD2345');
  });

  it('formata em dois blocos de quatro', () => {
    expect(formatarCodigo('abcd2345')).toBe('ABCD-2345');
  });

  it('recusa caracteres ambíguos e tamanho errado', () => {
    expect(codigoValido('ABCD2345')).toBe(true);
    expect(codigoValido('ABCD0O1I')).toBe(false);
    expect(codigoValido('ABC')).toBe(false);
  });
});
