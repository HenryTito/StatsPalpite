import { cachedFavorites, syncFavorites } from '../notifications/favoritesStore';

/**
 * Ids das partidas favoritas para o filtro "Só favoritas" (RF16).
 *
 * Usa as favoritas sincronizadas com o servidor (RF38): pede o que mudou desde
 * a última vez e, sem rede, fica com a cópia deste aparelho.
 */
export async function loadFavoriteMatchIds(userId: string | undefined): Promise<string[]> {
  if (!userId) return [];
  try {
    return (await syncFavorites(userId)).map((favorite) => favorite.matchId);
  } catch {
    return (await cachedFavorites(userId)).map((favorite) => favorite.matchId);
  }
}
