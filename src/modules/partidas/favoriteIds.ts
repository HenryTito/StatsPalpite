import AsyncStorage from '@react-native-async-storage/async-storage';

/**
 * Ponto de integração do filtro "Só favoritas" (RF16) com as partidas
 * favoritas (RF38, Sprint 3 — notificações). Enquanto a sincronização das
 * favoritas não existir, lê a lista local guardada nesta chave; quem
 * implementar o RF38 só precisa trocar o corpo desta função.
 */
export const FAVORITES_STORAGE_KEY = 'statspalpite.favoriteMatches';

export async function loadFavoriteMatchIds(): Promise<string[]> {
  try {
    const raw = await AsyncStorage.getItem(FAVORITES_STORAGE_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}
