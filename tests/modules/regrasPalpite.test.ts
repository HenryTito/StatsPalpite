import {
  ajustarPlacar,
  avaliarOrcamento,
  MAX_GOLS,
  placarCoerente,
  resultadoDoPlacar,
  retornoPotencial,
  totalDoLote,
} from '../../src/modules/palpites/domain/regrasPalpite';

describe('placar palpitado (RF08, RF09)', () => {
  it('lê o resultado do placar', () => {
    expect(resultadoDoPlacar({ home: 2, away: 1 })).toBe('home');
    expect(resultadoDoPlacar({ home: 0, away: 3 })).toBe('away');
    expect(resultadoDoPlacar({ home: 1, away: 1 })).toBe('draw');
  });

  it('confere a coerência com o vencedor, como o CHECK do banco', () => {
    expect(placarCoerente('home', { home: 2, away: 0 })).toBe(true);
    expect(placarCoerente('home', { home: 0, away: 2 })).toBe(false);
    expect(placarCoerente('draw', { home: 0, away: 0 })).toBe(true);
  });

  it('ajusta mexendo o mínimo quando o vencedor muda', () => {
    expect(ajustarPlacar('home', { home: 1, away: 1 })).toEqual({ home: 2, away: 1 });
    expect(ajustarPlacar('away', { home: 2, away: 0 })).toEqual({ home: 2, away: 3 });
    expect(ajustarPlacar('draw', { home: 3, away: 1 })).toEqual({ home: 3, away: 3 });
  });

  it('não mexe no placar que já é coerente', () => {
    expect(ajustarPlacar('away', { home: 0, away: 2 })).toEqual({ home: 0, away: 2 });
  });

  it('respeita o teto de gols e nunca fica negativo', () => {
    expect(ajustarPlacar('home', { home: 0, away: MAX_GOLS })).toEqual({
      home: MAX_GOLS,
      away: MAX_GOLS - 1,
    });
    expect(ajustarPlacar('draw', { home: -2, away: 0 })).toEqual({ home: 0, away: 0 });
  });

  it('paga 5x com placar e 2x sem', () => {
    expect(retornoPotencial(4, true)).toBe(20);
    expect(retornoPotencial(4, false)).toBe(8);
  });
});

describe('orçamento diário (RF47)', () => {
  const orcamento = { limit: 30, used: 24, remaining: 6 };

  it('aceita a aposta que cabe no restante', () => {
    expect(avaliarOrcamento(orcamento, 6)).toMatchObject({
      cabe: true,
      excedente: 0,
      restanteDepois: 0,
    });
  });

  it('aponta quanto passa do teto', () => {
    expect(avaliarOrcamento(orcamento, 9)).toMatchObject({ cabe: false, excedente: 3 });
  });

  it('as frações da barra nunca passam de 100%', () => {
    const { usado, reservado } = avaliarOrcamento(orcamento, 10);
    expect(usado).toBeCloseTo(0.8);
    expect(usado + reservado).toBeLessThanOrEqual(1);
  });

  it('soma as apostas do palpite múltiplo (RF35)', () => {
    expect(totalDoLote([{ stake: 3 }, { stake: 10 }, { stake: 1 }])).toBe(14);
    expect(totalDoLote([])).toBe(0);
  });
});
