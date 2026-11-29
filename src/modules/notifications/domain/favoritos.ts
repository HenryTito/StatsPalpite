import type { FavoriteMatch } from '../../../core/api/notificationTypes';

/** Cópia local dos favoritos e a data da última sincronização (RF38). */
export type FavoritesCache = { syncedAt: string | null; items: Record<string, FavoriteMatch> };

/**
 * Aplica as mudanças vindas do servidor na cópia local. Remoção apaga;
 * o resto entra ou substitui. Com `full`, a resposta é a lista completa e
 * substitui a cópia em vez de mesclar.
 */
export function applyChanges(
  cache: FavoritesCache,
  changes: FavoriteMatch[],
  syncedAt: string,
  full = false,
): FavoritesCache {
  const items: Record<string, FavoriteMatch> = full ? {} : { ...cache.items };
  changes.forEach((change) => {
    if (change.removed) delete items[change.matchId];
    else items[change.matchId] = change;
  });
  return { syncedAt, items };
}

/** Lista em ordem de horário da partida; favorito ainda sem dados vai para o fim. */
export function sortFavorites(cache: FavoritesCache): FavoriteMatch[] {
  return Object.values(cache.items).sort((a, b) => {
    const left = a.match?.kickoffAt ?? '9999';
    const right = b.match?.kickoffAt ?? '9999';
    return left.localeCompare(right);
  });
}
