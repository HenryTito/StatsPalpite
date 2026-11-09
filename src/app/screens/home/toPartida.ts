import type { MatchSummary } from '../../../core/api/types';
import { formatCountdown } from '../../../core/i18n/formatCountdown';
import { janelaPalpite } from '../../../modules/palpites/domain/janelaPalpite';
import type { Partida } from '../../../modules/partidas/domain/Partida';

/**
 * Tradutor e formatador de hora, injetados pela tela. Manter a função pura
 * a deixa testável e evita que o adaptador dependa do contexto do React.
 */
export type PartidaFormatters = {
  t: (key: string, options?: Record<string, unknown>) => string;
  formatTime: (value: string | Date) => string;
  /** Usado na data das partidas encerradas; sem ele, cai no padrão pt-BR. */
  formatDate?: (value: string | Date, options?: Intl.DateTimeFormatOptions) => string;
};

/** "20 de set." em pt-BR, "Sep 20" em inglês. */
const DATA_CURTA: Intl.DateTimeFormatOptions = { day: '2-digit', month: 'short' };

function formatDatePtBr(value: string | Date, options?: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat('pt-BR', options).format(
    typeof value === 'string' ? new Date(value) : value,
  );
}

/** Formatação padrão em pt-BR, usada quando a tela não injeta nada. */
const defaultFormatters: PartidaFormatters = {
  t: (key, options) => (key === 'home.startsIn' ? `em ${options?.time}` : key),
  formatTime: (value) =>
    new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit' }).format(
      typeof value === 'string' ? new Date(value) : value,
    ),
  formatDate: formatDatePtBr,
};

/**
 * Adapta a resposta da API para o tipo de domínio que os componentes de tela
 * consomem. É o ponto único onde o formato HTTP vira modelo do app — nenhum
 * componente conhece a forma da resposta.
 */
export function toPartida(
  match: MatchSummary,
  formatters: PartidaFormatters = defaultFormatters,
): Partida {
  const kickoff = new Date(match.kickoffAt);

  return {
    id: match.id,
    liga: match.league?.name ?? '—',
    mandante: match.homeTeam?.name ?? '—',
    visitante: match.awayTeam?.name ?? '—',
    escudoMandante: match.homeTeam?.crestUrl ?? null,
    escudoVisitante: match.awayTeam?.crestUrl ?? null,
    status:
      match.status === 'live' ? 'ao-vivo' : match.status === 'finished' ? 'encerrada' : 'agendada',
    horario: horarioDe(match, kickoff, formatters),
    minuto: match.minute ?? undefined,
    placar:
      match.score.home === null || match.score.away === null
        ? undefined
        : { mandante: match.score.home, visitante: match.score.away },
    probabilidade: { mandante: match.probability.home, visitante: match.probability.away },
    confianca: match.probability.confidence,
    janela: janelaPalpite(match),
  };
}

/**
 * Texto do canto superior direito do card.
 *
 * Partida ao vivo mostra o minuto; a que começa em menos de 24 h mostra a
 * contagem regressiva (RF43); a encerrada, data e hora, porque o filtro de
 * encerradas mistura dias diferentes; as demais, o horário já localizado.
 */
function horarioDe(match: MatchSummary, kickoff: Date, formatters: PartidaFormatters): string {
  if (match.status === 'live') return `${match.minute ?? 0}'`;

  if (match.status === 'finished') {
    const formatDate = formatters.formatDate ?? formatDatePtBr;
    return `${formatDate(kickoff, DATA_CURTA)} · ${formatters.formatTime(kickoff)}`;
  }

  if (match.status === 'scheduled') {
    const countdown = formatCountdown(kickoff);
    if (!countdown.started && countdown.totalSeconds < 86400) {
      return formatters.t('home.startsIn', { time: countdown.label });
    }
    // Mais de um dia à frente (a lista de próximos jogos): só a hora deixaria
    // "20:00" sem dizer de que dia.
    if (!countdown.started) {
      const formatDate = formatters.formatDate ?? formatDatePtBr;
      return `${formatDate(kickoff, DATA_CURTA)} · ${formatters.formatTime(kickoff)}`;
    }
  }

  return formatters.formatTime(kickoff);
}
