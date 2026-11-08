import {
  distribuirEmLinhas,
  escudoDesenhavel,
  iniciais,
  lerFormacao,
  nomeCurto,
  posicionarNoCampo,
  totalDeLinhas,
  vagasDaFormacao,
} from '../../src/modules/partidas/domain/escalacao';

/** Largura útil do campo num aparelho de 360dp, descontado o padding da tela. */
const LARGURA_CAMPO = 320;
const ALTURA_CAMPO = LARGURA_CAMPO / 0.72;
/** Caixa ocupada por um jogador: avatar de 44 + chip + nome. */
const AVATAR = 44;
const ALTURA_JOGADOR = 80;

describe('lerFormacao', () => {
  it('converte as formações comuns', () => {
    expect(lerFormacao('4-3-3')).toEqual([4, 3, 3]);
    expect(lerFormacao('4-2-3-1')).toEqual([4, 2, 3, 1]);
    expect(lerFormacao(' 3 - 5 - 2 ')).toEqual([3, 5, 2]);
  });

  it('usa 4-3-3 quando a formação falta ou não fecha 10 jogadores de linha', () => {
    expect(lerFormacao(null)).toEqual([4, 3, 3]);
    expect(lerFormacao('4-4-3')).toEqual([4, 3, 3]);
    expect(lerFormacao('10')).toEqual([4, 3, 3]);
    expect(lerFormacao('abc')).toEqual([4, 3, 3]);
    expect(lerFormacao('4-0-6')).toEqual([4, 3, 3]);
  });
});

describe('vagasDaFormacao', () => {
  it('tem 11 vagas com goleiro, laterais nas pontas e ataque na última linha', () => {
    const vagas = vagasDaFormacao('4-3-3');
    expect(vagas).toHaveLength(11);
    expect(vagas.map((vaga) => vaga.role)).toEqual([
      'GOL',
      'LAT',
      'ZAG',
      'ZAG',
      'LAT',
      'MEI',
      'MEI',
      'MEI',
      'ATA',
      'ATA',
      'ATA',
    ]);
  });

  it('defesa de três é toda de zagueiros', () => {
    const roles = vagasDaFormacao('3-5-2').map((vaga) => vaga.role);
    expect(roles.slice(1, 4)).toEqual(['ZAG', 'ZAG', 'ZAG']);
    expect(roles.filter((role) => role === 'MEI')).toHaveLength(5);
  });

  it('no 4-2-3-1 só o centroavante é atacante', () => {
    const roles = vagasDaFormacao('4-2-3-1').map((vaga) => vaga.role);
    expect(roles.filter((role) => role === 'ATA')).toHaveLength(1);
    expect(roles.filter((role) => role === 'MEI')).toHaveLength(5);
  });
});

describe('distribuirEmLinhas', () => {
  it('preserva os dados do jogador e descarta quem passa de 11', () => {
    const jogadores = Array.from({ length: 13 }, (_, i) => ({ id: `p${i}` }));
    const escalados = distribuirEmLinhas('4-4-2', jogadores);

    expect(escalados).toHaveLength(11);
    expect(escalados[0]).toMatchObject({ id: 'p0', role: 'GOL', line: 0 });
    expect(escalados[10]).toMatchObject({ id: 'p10', role: 'ATA', line: 3, slot: 1 });
  });

  it('com menos de 11 jogadores, desenha só quem existe', () => {
    expect(distribuirEmLinhas('4-3-3', [{ id: 'a' }, { id: 'b' }])).toHaveLength(2);
  });
});

describe('posicionarNoCampo', () => {
  it('centraliza o goleiro embaixo e põe o ataque no topo', () => {
    const gol = posicionarNoCampo({ line: 0, slot: 0, slotsInLine: 1 }, 4);
    const ataque = posicionarNoCampo({ line: 3, slot: 0, slotsInLine: 1 }, 4);

    expect(gol.x).toBeCloseTo(0.5);
    expect(gol.y).toBeGreaterThan(0.8);
    expect(ataque.y).toBeLessThan(0.2);
  });

  it('recua o centro de uma linha de três, como o arco do Cartola', () => {
    const ponta = posicionarNoCampo({ line: 2, slot: 0, slotsInLine: 3 }, 4);
    const centro = posicionarNoCampo({ line: 2, slot: 1, slotsInLine: 3 }, 4);
    expect(centro.y).toBeGreaterThan(ponta.y);
  });

  it.each(['4-4-2', '4-3-3', '3-5-2', '4-2-3-1', '5-3-2', '4-1-4-1'])(
    'no %s, nenhum jogador sobrepõe outro num campo de 360dp',
    (formacao) => {
      const linhas = totalDeLinhas(formacao);
      const caixas = vagasDaFormacao(formacao).map((vaga) => {
        const ponto = posicionarNoCampo(vaga, linhas);
        const centroX = ponto.x * LARGURA_CAMPO;
        const topo = ponto.y * ALTURA_CAMPO - AVATAR / 2;
        return {
          esquerda: centroX - (ponto.largura * LARGURA_CAMPO) / 2,
          direita: centroX + (ponto.largura * LARGURA_CAMPO) / 2,
          topo,
          base: topo + ALTURA_JOGADOR,
          avatar: ponto.largura * LARGURA_CAMPO,
        };
      });

      caixas.forEach((caixa) => {
        // A coluna comporta o avatar, e a caixa inteira cabe no campo.
        expect(caixa.avatar).toBeGreaterThanOrEqual(AVATAR);
        expect(caixa.topo).toBeGreaterThanOrEqual(0);
        expect(caixa.base).toBeLessThanOrEqual(ALTURA_CAMPO);
      });

      for (let i = 0; i < caixas.length; i += 1) {
        for (let j = i + 1; j < caixas.length; j += 1) {
          const a = caixas[i]!;
          const b = caixas[j]!;
          const cruzaX = a.esquerda < b.direita - 0.5 && b.esquerda < a.direita - 0.5;
          const cruzaY = a.topo < b.base && b.topo < a.base;
          expect(cruzaX && cruzaY).toBe(false);
        }
      }
    },
  );
});

describe('nomes e escudo', () => {
  it('usa o sobrenome, mantendo sufixos como Júnior junto do nome', () => {
    expect(nomeCurto('Raphael Veiga')).toBe('Veiga');
    expect(nomeCurto('Weverton')).toBe('Weverton');
    expect(nomeCurto('Vinícius Júnior')).toBe('Vinícius Júnior');
    expect(nomeCurto('  Gabriel   Barbosa  ')).toBe('Barbosa');
  });

  it('gera iniciais do primeiro e do último nome', () => {
    expect(iniciais('Raphael Veiga')).toBe('RV');
    expect(iniciais('Weverton')).toBe('W');
    expect(iniciais('')).toBe('?');
  });

  it('descarta escudo em SVG, que o Image não desenha', () => {
    expect(escudoDesenhavel('https://crests.football-data.org/1769.png')).toBe(true);
    expect(escudoDesenhavel('https://crests.football-data.org/1769.svg')).toBe(false);
    expect(escudoDesenhavel('https://x.org/a.SVG?v=2')).toBe(false);
    expect(escudoDesenhavel(null)).toBe(false);
  });
});
