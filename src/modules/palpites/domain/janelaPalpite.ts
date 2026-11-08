import type { MatchSummary } from '../../../core/api/types';

/**
 * Se a partida ainda aceita palpite, e por que não, quando não aceita.
 *
 *  - aberta:       agendada (ou adiada) e com início no futuro
 *  - em-andamento: ao vivo, ou com o horário de início já passado
 *  - encerrada:    terminada ou cancelada
 */
export type JanelaPalpite = 'aberta' | 'em-andamento' | 'encerrada';

/**
 * Espelha a regra do backend (predictionService.create). A API continua sendo
 * quem decide; isto existe para a tela avisar antes de o usuário tentar.
 */
export function janelaPalpite(
  match: Pick<MatchSummary, 'status' | 'kickoffAt'>,
  agora: Date = new Date(),
): JanelaPalpite {
  if (match.status === 'finished' || match.status === 'cancelled') return 'encerrada';
  if (match.status === 'live') return 'em-andamento';
  if (new Date(match.kickoffAt) <= agora) return 'em-andamento';
  return 'aberta';
}
