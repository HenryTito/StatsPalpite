import type { MatchEvent, MatchEventType } from '../../../core/api/types';
import type { IconName, TimelineItem, TimelineTone } from '../../../core/ui';
import { rotuloMinuto } from '../../../modules/partidas/domain/linhaDoTempo';

/** Ícone e tom de cada tipo de lance. */
export const APARENCIA_EVENTO: Record<
  MatchEventType,
  { icon: IconName; tone: TimelineTone; filled?: boolean }
> = {
  goal: { icon: 'ball', tone: 'ok' },
  own_goal: { icon: 'ball', tone: 'danger' },
  penalty_goal: { icon: 'target', tone: 'ok' },
  missed_penalty: { icon: 'target', tone: 'neutral' },
  yellow_card: { icon: 'card', tone: 'warn', filled: true },
  red_card: { icon: 'card', tone: 'danger', filled: true },
  substitution: { icon: 'substitution', tone: 'neutral' },
};

/** Converte os lances da API em itens da linha do tempo, mandante à esquerda. */
export function eventosParaTimeline(
  eventos: MatchEvent[],
  t: (key: string, options?: Record<string, unknown>) => string,
): TimelineItem[] {
  return eventos.map((evento) => {
    const aparencia = APARENCIA_EVENTO[evento.type];
    const tipo = t(`timeline.events.${evento.type}`);
    let subtitle: string | null = null;
    if (evento.relatedPlayer) {
      subtitle =
        evento.type === 'substitution'
          ? t('timeline.substitutionOut', { name: evento.relatedPlayer })
          : t('timeline.assist', { name: evento.relatedPlayer });
    }
    return {
      id: evento.id,
      time: rotuloMinuto(evento.minute, evento.extraMinute),
      icon: aparencia.icon,
      iconFilled: aparencia.filled,
      tone: aparencia.tone,
      title: evento.player ? `${tipo} · ${evento.player}` : tipo,
      subtitle,
      side: evento.side === 'home' ? 'left' : 'right',
      badge: evento.score ? `${evento.score.home} x ${evento.score.away}` : null,
    };
  });
}
