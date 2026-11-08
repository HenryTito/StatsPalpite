import {
  percentuais,
  POLLING_MINIMO_MS,
  proximaConsulta,
  resultadoMandante,
  rotuloMinuto,
} from '../../src/modules/partidas/domain/linhaDoTempo';

describe('rótulo do minuto', () => {
  it('mostra o acréscimo quando há', () => {
    expect(rotuloMinuto(45, 2)).toBe("45+2'");
    expect(rotuloMinuto(12)).toBe("12'");
    expect(rotuloMinuto(90, null)).toBe("90'");
  });
});

describe('polling adaptativo (RF22)', () => {
  it('segue o intervalo sugerido pelo servidor', () => {
    expect(proximaConsulta(30, true)).toBe(30000);
    expect(proximaConsulta(15, true)).toBe(15000);
  });

  it('para quando o servidor manda null ou o app está em segundo plano', () => {
    expect(proximaConsulta(null, true)).toBeNull();
    expect(proximaConsulta(undefined, true)).toBeNull();
    expect(proximaConsulta(30, false)).toBeNull();
  });

  it('nunca consulta mais rápido que o mínimo, nem com valor inválido', () => {
    expect(proximaConsulta(1, true)).toBe(POLLING_MINIMO_MS);
    expect(proximaConsulta(0, true)).toBeNull();
    expect(proximaConsulta(-5, true)).toBeNull();
    expect(proximaConsulta(Number.NaN, true)).toBeNull();
  });
});

describe('resultado pela ótica do mandante', () => {
  it('classifica o placar', () => {
    expect(resultadoMandante(2, 1)).toBe('vitoria');
    expect(resultadoMandante(0, 0)).toBe('empate');
    expect(resultadoMandante(0, 3)).toBe('derrota');
    expect(resultadoMandante(null, 1)).toBe('indefinido');
  });
});

describe('percentuais', () => {
  it('fecham em 100', () => {
    const valores = percentuais([1, 1, 1]);
    expect(valores.reduce((a, b) => a + b, 0)).toBe(100);
    expect(percentuais([2, 1, 1])).toEqual([50, 25, 25]);
  });

  it('sem contagem, tudo zero', () => {
    expect(percentuais([0, 0, 0])).toEqual([0, 0, 0]);
  });
});
