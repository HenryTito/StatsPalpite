/**
 * Escalação de uma partida: quem joga em qual faixa do campo, e onde cada um
 * é desenhado. Sem React Native — a tela só converte as frações em pontos.
 *
 * Convenções:
 *  - linha 0 é o goleiro; as linhas sobem em direção ao ataque.
 *  - x e y são frações de 0 a 1 do campo, com y = 0 no topo (ataque) e
 *    y = 1 no fundo (gol próprio), como o campo aparece na tela.
 */

/** Rótulo de posição exibido no chip, no vocabulário do Cartola. */
export type PosicaoEscalacao = 'GOL' | 'ZAG' | 'LAT' | 'MEI' | 'ATA';

/** Lugar de um jogador na formação. */
export type VagaNaFormacao = {
  role: PosicaoEscalacao;
  /** 0 = goleiro; cresce em direção ao ataque. */
  line: number;
  /** Índice da esquerda para a direita dentro da linha. */
  slot: number;
  slotsInLine: number;
};

/** Formação usada quando a informada falta ou é inválida. */
export const FORMACAO_PADRAO = [4, 3, 3] as const;

/** Jogadores de linha numa formação (fora o goleiro). */
const JOGADORES_DE_LINHA = 10;

/**
 * Converte "4-3-3" ou "4-2-3-1" em [4, 3, 3] / [4, 2, 3, 1].
 *
 * Uma formação que não some 10 jogadores de linha, ou que tenha linha vazia
 * ou com mais de 6, não descreve um time de futebol — devolve a padrão em vez
 * de desenhar um campo impossível.
 */
export function lerFormacao(formacao?: string | null): number[] {
  if (!formacao) return [...FORMACAO_PADRAO];

  const linhas = formacao
    .trim()
    .split(/\s*[-–]\s*/)
    .map((parte) => Number(parte));

  const valida =
    linhas.length >= 2 &&
    linhas.length <= 5 &&
    linhas.every((n) => Number.isInteger(n) && n >= 1 && n <= 6) &&
    linhas.reduce((soma, n) => soma + n, 0) === JOGADORES_DE_LINHA;

  return valida ? linhas : [...FORMACAO_PADRAO];
}

/**
 * Posição de cada vaga de uma linha de jogadores de linha.
 *
 * Defesa com 4 ou 5: as pontas são laterais (ou alas) e o miolo, zagueiros.
 * Defesa com 3 ou menos: todos zagueiros. A última linha é o ataque; o que
 * fica entre defesa e ataque é meio-campo.
 */
function posicaoNaLinha(
  indiceLinha: number,
  totalLinhas: number,
  slot: number,
  tamanho: number,
): PosicaoEscalacao {
  if (indiceLinha === 0) {
    const ponta = slot === 0 || slot === tamanho - 1;
    return tamanho >= 4 && ponta ? 'LAT' : 'ZAG';
  }
  if (indiceLinha === totalLinhas - 1) return 'ATA';
  return 'MEI';
}

/** Vagas de uma formação, do goleiro ao ataque, na ordem de leitura. */
export function vagasDaFormacao(formacao?: string | null): VagaNaFormacao[] {
  const linhas = lerFormacao(formacao);
  const vagas: VagaNaFormacao[] = [{ role: 'GOL', line: 0, slot: 0, slotsInLine: 1 }];

  linhas.forEach((tamanho, indice) => {
    for (let slot = 0; slot < tamanho; slot += 1) {
      vagas.push({
        role: posicaoNaLinha(indice, linhas.length, slot, tamanho),
        line: indice + 1,
        slot,
        slotsInLine: tamanho,
      });
    }
  });

  return vagas;
}

/**
 * Distribui uma lista ordenada de jogadores nas vagas da formação.
 *
 * A ordem esperada é a de leitura: goleiro, defesa da esquerda para a direita,
 * meio, ataque. Jogadores além das 11 vagas ficam de fora (são reservas); se
 * faltar jogador, as vagas restantes simplesmente não aparecem.
 */
export function distribuirEmLinhas<T>(
  formacao: string | null | undefined,
  jogadores: readonly T[],
): (T & VagaNaFormacao)[] {
  const vagas = vagasDaFormacao(formacao);
  return jogadores.slice(0, vagas.length).map((jogador, indice) => ({
    ...jogador,
    ...(vagas[indice] as VagaNaFormacao),
  }));
}

/** Margens do campo, em fração, onde nenhum jogador é centralizado. */
const MARGEM_X = 0.04;
/** Altura do centro do avatar do ataque e do goleiro. */
const Y_ATAQUE = 0.1;
const Y_GOLEIRO = 0.86;
/** Quanto o centro de uma linha recua, desenhando o arco do Cartola. */
const ARCO = 0.03;
/**
 * Com cinco faixas (4-2-3-1, 4-1-4-1) o espaço entre linhas mal comporta
 * avatar, chip e nome; o arco ali empurraria um jogador sobre o de baixo.
 */
const MAX_LINHAS_COM_ARCO = 4;

export type PontoNoCampo = {
  x: number;
  y: number;
  /** Largura da coluna do jogador, para limitar o nome sem invadir o vizinho. */
  largura: number;
};

/**
 * Onde desenhar uma vaga, em frações do campo.
 *
 * As linhas ficam igualmente espaçadas entre o goleiro e o ataque. Dentro da
 * linha, cada jogador ocupa uma coluna de mesma largura; quem está no meio de
 * uma linha com 3 ou mais recua um pouco, como no campo do Cartola, quando há
 * espaço para isso.
 */
export function posicionarNoCampo(
  vaga: Pick<VagaNaFormacao, 'line' | 'slot' | 'slotsInLine'>,
  totalLinhas: number,
): PontoNoCampo {
  const largura = (1 - 2 * MARGEM_X) / vaga.slotsInLine;
  const x = MARGEM_X + largura * (vaga.slot + 0.5);

  if (vaga.line === 0 || totalLinhas <= 1) {
    return { x, y: Y_GOLEIRO, largura };
  }

  const linhasDeJogo = totalLinhas - 1;
  const passo = (Y_GOLEIRO - Y_ATAQUE) / linhasDeJogo;
  const base = Y_GOLEIRO - passo * vaga.line;

  // Centralidade de 0 (ponta) a 1 (centro exato) dentro da linha.
  const meio = (vaga.slotsInLine - 1) / 2;
  const centralidade = meio > 0 ? 1 - Math.abs(vaga.slot - meio) / meio : 0;
  const comArco = vaga.slotsInLine >= 3 && totalLinhas <= MAX_LINHAS_COM_ARCO;
  const recuo = comArco ? ARCO * centralidade : 0;

  return { x, y: base + recuo, largura };
}

/** Total de linhas desenhadas, contando o goleiro. */
export function totalDeLinhas(formacao?: string | null): number {
  return lerFormacao(formacao).length + 1;
}

/** Sufixos que não identificam ninguém sozinhos. */
const SUFIXOS = new Set(['jr', 'jr.', 'junior', 'júnior', 'filho', 'neto', 'sobrinho']);

/** Nome curto para caber sob o avatar: o sobrenome, como na camisa. */
export function nomeCurto(nome: string): string {
  const partes = nome.trim().split(/\s+/).filter(Boolean);
  if (partes.length <= 1) return partes[0] ?? '';

  const ultimo = partes[partes.length - 1] as string;
  if (SUFIXOS.has(ultimo.toLowerCase())) {
    return `${partes[partes.length - 2]} ${ultimo}`;
  }
  return ultimo;
}

/** Iniciais para o avatar sem foto: primeira letra do primeiro e do último nome. */
export function iniciais(nome: string): string {
  const partes = nome.trim().split(/\s+/).filter(Boolean);
  if (partes.length === 0) return '?';
  const primeira = partes[0]?.[0] ?? '';
  const ultima = partes.length > 1 ? (partes[partes.length - 1]?.[0] ?? '') : '';
  return `${primeira}${ultima}`.toUpperCase();
}

/**
 * O componente Image do React Native não desenha SVG. Escudo em SVG some em
 * vez de aparecer como um quadrado quebrado.
 */
export function escudoDesenhavel(url?: string | null): url is string {
  if (!url) return false;
  const caminho = url.split(/[?#]/)[0] ?? '';
  return !caminho.toLowerCase().endsWith('.svg');
}
