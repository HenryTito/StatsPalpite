import AsyncStorage from '@react-native-async-storage/async-storage';
import { Appearance } from 'react-native';

import { applyColorScheme, type ColorScheme } from './colors';

/**
 * Preferência de tema (RF26), guardada no aparelho.
 *
 * "system" segue o aparelho na abertura do app. O padrão é o escuro, que é a
 * identidade do StatsPalpite.
 */
export type ThemePreference = 'dark' | 'light' | 'system';

export const THEME_PREFERENCES: ThemePreference[] = ['dark', 'light', 'system'];

const STORAGE_KEY = 'statspalpite.theme';

export function resolveScheme(
  preference: ThemePreference,
  system: ColorScheme | null | undefined,
): ColorScheme {
  if (preference === 'system') return system === 'light' ? 'light' : 'dark';
  return preference;
}

function isPreference(value: string | null): value is ThemePreference {
  return value !== null && (THEME_PREFERENCES as string[]).includes(value);
}

let current: ThemePreference = 'dark';

/** Lê a preferência e aplica a paleta. Chamado pelo Bootstrap antes das telas. */
export async function loadThemePreference(): Promise<ThemePreference> {
  try {
    const stored = await AsyncStorage.getItem(STORAGE_KEY);
    if (isPreference(stored)) current = stored;
  } catch {
    // Sem armazenamento, fica o padrão: o app abre de qualquer jeito.
  }
  const system = Appearance.getColorScheme();
  applyColorScheme(resolveScheme(current, system === 'light' ? 'light' : 'dark'));
  return current;
}

export function getThemePreference(): ThemePreference {
  return current;
}

/**
 * Salva a escolha. Os estilos já foram criados com a paleta anterior, então
 * quem chama recarrega o app (reloadAppAsync) para aplicar.
 */
export async function saveThemePreference(preference: ThemePreference): Promise<void> {
  current = preference;
  await AsyncStorage.setItem(STORAGE_KEY, preference);
}
