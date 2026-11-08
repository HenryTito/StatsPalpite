/**
 * Regras puras da linha do tempo da partida (RF22, RF44, RF81) e do polling
 * adaptativo da tela ao vivo. Sem React, para serem testadas sozinhas.
 */

/** "45+2'" para acréscimo; "12'" no tempo normal. */
export function rotuloMinuto(minuto: number, acrescimo?: number | null): string {
  return acrescimo ? `${minuto}+${acrescimo}'` : `${minuto}'`;
}

/** Menor intervalo aceito, para um valor estranho do servidor não virar rajada. */
export const POLLING_MINIMO_MS = 5000;

/**
 * Quanto esperar até a próxima consulta, em milissegundos, ou null para parar.
 *
 * Quem decide o ritmo é o servidor (`pollAfterSeconds`), que sabe se o jogo
 * está na reta final ou já acabou. O app só acrescenta duas regras: não
 * consulta em segundo plano, e nunca mais rápido que o mínimo.
 */
export function proximaConsulta(
  pollAfterSeconds: number | null | undefined,
  appAtivo: boolean,
): number | null {
  if (!appAtivo) return null;
  if (pollAfterSeconds === null || pollAfterSeconds === undefined) return null;
  if (!Number.isFinite(pollAfterSeconds) || pollAfterSeconds <= 0) return null;
  return Math.max(POLLING_MINIMO_MS, Math.round(pollAfterSeconds * 1000));
}

export type Resultado = 'vitoria' | 'empate' | 'derrota' | 'indefinido';

/** Resultado pela ótica do mandante; sem placar, indefinido. */
export function resultadoMandante(
  casa: number | null | undefined,
  fora: number | null | undefined,
): Resultado {
  if (casa === null || casa === undefined || fora === null || fora === undefined) {
    return 'indefinido';
  }
  if (casa > fora) return 'vitoria';
  if (casa < fora) return 'derrota';
  return 'empate';
}

/**
 * Percentuais inteiros que fecham em 100, a partir de contagens. A maior
 * sobra de arredondamento recebe o ponto que falta.
 */
export function percentuais(contagens: number[]): number[] {
  const total = contagens.reduce((soma, valor) => soma + valor, 0);
  if (!total) return contagens.map(() => 0);
  const brutos = contagens.map((valor) => (valor / total) * 100);
  const base = brutos.map(Math.floor);
  let falta = 100 - base.reduce((soma, valor) => soma + valor, 0);
  const ordem = brutos
    .map((valor, indice) => ({ indice, resto: valor - Math.floor(valor) }))
    .sort((a, b) => b.resto - a.resto);
  for (const { indice } of ordem) {
    if (falta <= 0) break;
    base[indice] = (base[indice] ?? 0) + 1;
    falta -= 1;
  }
  return base;
}
