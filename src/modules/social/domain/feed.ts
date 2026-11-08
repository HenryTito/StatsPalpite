import type { SocialCounters } from '../../../core/api/types';

/** Reações aceitas pelo backend (RF65), na ordem em que a tela mostra. */
export const REACOES = ['🔥', '👏', '😂', '😮', '😢'] as const;
export type Reacao = (typeof REACOES)[number];

/**
 * Curtida otimista (RF46): a tela muda na hora e a resposta da API, quando
 * chega, substitui o palpite. Se a chamada falhar, aplicar de novo desfaz.
 */
export function alternarCurtida(contadores: SocialCounters): SocialCounters {
  const curtido = !contadores.likedByMe;
  return {
    ...contadores,
    likedByMe: curtido,
    likes: Math.max(0, contadores.likes + (curtido ? 1 : -1)),
  };
}

/** Reação otimista (RF65): o mesmo emoji de novo desfaz, como no backend. */
export function alternarReacao(contadores: SocialCounters, emoji: string): SocialCounters {
  const jaReagiu = contadores.myReactions.includes(emoji);
  const atual = contadores.reactions[emoji] ?? 0;
  const reactions = { ...contadores.reactions };
  const proximo = atual + (jaReagiu ? -1 : 1);
  if (proximo > 0) reactions[emoji] = proximo;
  else delete reactions[emoji];

  return {
    ...contadores,
    reactions,
    myReactions: jaReagiu
      ? contadores.myReactions.filter((item) => item !== emoji)
      : [...contadores.myReactions, emoji],
  };
}

/**
 * Junta uma página nova do feed à lista atual, sem repetir palpite e do
 * mais recente para o mais antigo. Repetição acontece quando alguém palpita
 * entre o pull-to-refresh e o "carregar mais".
 */
export function juntarFeed<T extends { id: string; createdAt: string }>(
  atuais: readonly T[],
  novos: readonly T[],
): T[] {
  const porId = new Map<string, T>();
  [...atuais, ...novos].forEach((item) => porId.set(item.id, item));
  return [...porId.values()].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
  );
}

/** Troca um item da lista pelo id, sem mexer nos outros. */
export function substituir<T extends { id: string }>(lista: readonly T[], item: T): T[] {
  return lista.map((atual) => (atual.id === item.id ? item : atual));
}
