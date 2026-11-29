import type { LivePickTally, LiveServerMessage } from '../../core/api/complementares';
import type { MatchTimeline } from '../../core/api/types';

/**
 * Regras puras do canal ao vivo (RF51), separadas do WebSocket para serem
 * testadas sem rede.
 */

/** http://host:3333/api/v1 → ws://host:3333/api/v1/live */
export function urlDoCanal(baseUrl: string): string {
  return `${baseUrl.replace(/^http/, 'ws').replace(/\/$/, '')}/live`;
}

export type EstadoAoVivo = {
  timeline: MatchTimeline | null;
  picks: LivePickTally | null;
};

/**
 * Aplica uma mensagem do servidor ao estado da tela. Mensagens de outra
 * partida são ignoradas: o canal é um só para todas.
 */
export function aplicarMensagem(
  estado: EstadoAoVivo,
  mensagem: LiveServerMessage,
  matchId: string,
): EstadoAoVivo {
  if (!('matchId' in mensagem) || mensagem.matchId !== matchId) return estado;

  switch (mensagem.type) {
    case 'snapshot':
      return { timeline: mensagem.timeline, picks: mensagem.picks };
    case 'match':
      if (!estado.timeline) return estado;
      return {
        ...estado,
        timeline: {
          ...estado.timeline,
          status: mensagem.status,
          minute: mensagem.minute,
          score: mensagem.score,
          summary: mensagem.summary,
        },
      };
    case 'events': {
      if (!estado.timeline) return estado;
      const conhecidos = new Set(estado.timeline.events.map((evento) => evento.id));
      const novos = mensagem.events.filter((evento) => !conhecidos.has(evento.id));
      if (!novos.length) return estado;
      return {
        ...estado,
        timeline: { ...estado.timeline, events: [...estado.timeline.events, ...novos] },
      };
    }
    case 'picks': {
      // A contagem que vem para os outros não traz a escolha de cada um:
      // guarda a minha escolha anterior quando ela não vier.
      const myPick =
        mensagem.picks.myPick !== undefined
          ? mensagem.picks.myPick
          : (estado.picks?.myPick ?? null);
      return { ...estado, picks: { ...mensagem.picks, myPick } };
    }
    default:
      return estado;
  }
}
