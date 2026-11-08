import type { PredictionChoice } from '../../../core/api/types';

/**
 * Regras do palpite que a tela aplica antes de enviar. Espelham o backend
 * (predictionService e o CHECK predictions_score_matches_choice); a API
 * continua sendo quem decide.
 */

/** Faixa da aposta (RF08). */
export const MIN_APOSTA = 1;
export const MAX_APOSTA = 10;

/** Multiplicadores do RF09: o placar exato paga 5x, sem somar com os 2x. */
export const MULTIPLICADOR_VENCEDOR = 2;
export const MULTIPLICADOR_PLACAR = 5;

/** Teto de partidas num palpite múltiplo (RF35). */
export const MAX_PARTIDAS_MULTIPLO = 10;

/** Maior placar que o seletor oferece. */
export const MAX_GOLS = 20;

export type Placar = { home: number; away: number };

/** Resultado que um placar representa. */
export function resultadoDoPlacar({ home, away }: Placar): PredictionChoice {
  if (home > away) return 'home';
  if (home < away) return 'away';
  return 'draw';
}

/** O placar concorda com o vencedor escolhido? */
export function placarCoerente(escolha: PredictionChoice, placar: Placar): boolean {
  return resultadoDoPlacar(placar) === escolha;
}

const limitar = (gols: number) => Math.max(0, Math.min(MAX_GOLS, Math.round(gols)));

/**
 * Ajusta um placar para concordar com a escolha, mexendo o mínimo possível.
 *
 * Trocar o vencedor depois de digitar o placar não deve apagar o placar nem
 * deixar um par incoerente que a API recusaria: o lado que precisa vencer
 * ganha um gol a mais que o outro; no empate, os dois ficam no maior valor.
 */
export function ajustarPlacar(escolha: PredictionChoice, placar: Placar): Placar {
  const home = limitar(placar.home);
  const away = limitar(placar.away);
  if (placarCoerente(escolha, { home, away })) return { home, away };

  if (escolha === 'draw') {
    const gols = Math.max(home, away);
    return { home: gols, away: gols };
  }
  if (escolha === 'home') {
    return away >= MAX_GOLS ? { home: MAX_GOLS, away: MAX_GOLS - 1 } : { home: away + 1, away };
  }
  return home >= MAX_GOLS ? { home: MAX_GOLS - 1, away: MAX_GOLS } : { home, away: home + 1 };
}

/** Pontos que o palpite paga se acertar (RF09). */
export function retornoPotencial(aposta: number, comPlacar: boolean): number {
  return aposta * (comPlacar ? MULTIPLICADOR_PLACAR : MULTIPLICADOR_VENCEDOR);
}

export type Orcamento = { limit: number; used: number; remaining: number };

/**
 * Situação do orçamento diário (RF47) para uma aposta que o usuário está
 * montando. `excedente` é quanto passa do teto; zero quando cabe.
 */
export function avaliarOrcamento(orcamento: Orcamento, aposta: number) {
  const excedente = Math.max(0, aposta - orcamento.remaining);
  return {
    cabe: excedente === 0,
    excedente,
    restanteDepois: Math.max(0, orcamento.remaining - aposta),
    /** Fração já usada, de 0 a 1, para a barra. */
    usado: orcamento.limit > 0 ? Math.min(1, orcamento.used / orcamento.limit) : 1,
    /** Fração que esta aposta ocuparia, de 0 a 1. */
    reservado:
      orcamento.limit > 0
        ? Math.min(1 - Math.min(1, orcamento.used / orcamento.limit), aposta / orcamento.limit)
        : 0,
  };
}

/** Soma das apostas de um palpite múltiplo. */
export function totalDoLote(itens: { stake: number }[]): number {
  return itens.reduce((soma, item) => soma + item.stake, 0);
}
