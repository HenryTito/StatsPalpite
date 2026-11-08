import type { RankingEntry } from '../../../core/api/types';

/**
 * Junta uma página do ranking à lista já carregada (RF10).
 *
 * A posição muda entre uma página e outra quando há apuração no meio; o
 * mesmo usuário pode então chegar duas vezes. Fica a versão mais nova, e a
 * lista segue ordenada pela posição.
 */
export function juntarPaginas(
  atuais: readonly RankingEntry[],
  novas: readonly RankingEntry[],
): RankingEntry[] {
  const porUsuario = new Map<string, RankingEntry>();
  [...atuais, ...novas].forEach((entrada) => porUsuario.set(entrada.userId, entrada));
  return [...porUsuario.values()].sort((a, b) => a.position - b.position);
}

/** Se ainda há página para buscar. */
export function temMais(carregados: number, total: number): boolean {
  return carregados < total;
}

export type Variacao = { direcao: 'subiu' | 'caiu' | 'manteve'; rotulo: string };

/**
 * Variação de posição (RF84). `delta` positivo é subir: o backend já devolve
 * posição anterior menos a nova.
 */
export function formatarVariacao(delta: number): Variacao {
  if (delta > 0) return { direcao: 'subiu', rotulo: `+${delta}` };
  if (delta < 0) return { direcao: 'caiu', rotulo: `${delta}` };
  return { direcao: 'manteve', rotulo: '0' };
}
