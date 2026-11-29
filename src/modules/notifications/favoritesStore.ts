import AsyncStorage from '@react-native-async-storage/async-storage';

import { applyChanges, sortFavorites, type FavoritesCache } from './domain/favoritos';
import type { FavoriteMatch } from '../../core/api/notificationTypes';
import { notificationRepository } from '../../infrastructure/repositories/notificationRepository';

/**
 * Favoritos com sincronização entre aparelhos (RF38).
 *
 * O servidor é a fonte da verdade. Este aparelho guarda uma cópia e a data da
 * última sincronização; a cada abertura pede só o que mudou desde então
 * (`since`), inclusive remoções feitas em outro aparelho, e aplica por cima.
 * Assim um favorito marcado no celular aparece no tablet sem baixar a lista
 * inteira de novo.
 */

type Cache = FavoritesCache;

const key = (userId: string) => `statspalpite:favorites:${userId}`;
const listeners = new Set<() => void>();

let memory: { userId: string; cache: Cache } | null = null;

async function read(userId: string): Promise<Cache> {
  if (memory?.userId === userId) return memory.cache;
  let cache: Cache = { syncedAt: null, items: {} };
  try {
    const raw = await AsyncStorage.getItem(key(userId));
    if (raw) cache = JSON.parse(raw) as Cache;
  } catch {
    // Cópia local corrompida: a próxima sincronização completa refaz.
  }
  memory = { userId, cache };
  return cache;
}

async function write(userId: string, cache: Cache): Promise<void> {
  memory = { userId, cache };
  listeners.forEach((listener) => listener());
  await AsyncStorage.setItem(key(userId), JSON.stringify(cache)).catch(() => undefined);
}

export async function syncFavorites(userId: string): Promise<FavoriteMatch[]> {
  const cache = await read(userId);
  const response = await notificationRepository.favorites(cache.syncedAt ?? undefined);
  // Sem `since`, a resposta é a lista completa: substitui em vez de mesclar.
  const next = applyChanges(cache, response.favorites, response.syncedAt, !cache.syncedAt);
  await write(userId, next);
  return sortFavorites(next);
}

export async function cachedFavorites(userId: string): Promise<FavoriteMatch[]> {
  return sortFavorites(await read(userId));
}

export async function isFavoriteCached(userId: string, matchId: string): Promise<boolean> {
  return Boolean((await read(userId)).items[matchId]);
}

/** Liga ou desliga o favorito: muda na hora aqui e confirma no servidor. */
export async function setFavorite(
  userId: string,
  matchId: string,
  favorite: boolean,
): Promise<void> {
  const cache = await read(userId);
  const items = { ...cache.items };
  const previous = items[matchId];
  if (favorite) {
    items[matchId] = previous ?? {
      matchId,
      removed: false,
      updatedAt: new Date().toISOString(),
      match: null,
    };
  } else {
    delete items[matchId];
  }
  await write(userId, { ...cache, items });

  try {
    if (favorite) await notificationRepository.addFavorite(matchId);
    else await notificationRepository.removeFavorite(matchId);
  } catch (error) {
    // O servidor recusou: desfaz para a tela não mentir.
    const rollback = { ...cache.items };
    if (previous) rollback[matchId] = previous;
    else delete rollback[matchId];
    await write(userId, { ...cache, items: rollback });
    throw error;
  }
}

export function subscribeFavorites(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
