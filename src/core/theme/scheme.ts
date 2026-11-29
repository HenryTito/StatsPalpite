import type { ColorScheme } from './colors';

/** Preferência de tema (RF26). "system" segue o aparelho na abertura do app. */
export type ThemePreference = 'dark' | 'light' | 'system';

export const THEME_PREFERENCES: ThemePreference[] = ['dark', 'light', 'system'];

/** Esquema efetivo. Sem informação do aparelho, fica o escuro (a identidade). */
export function resolveScheme(
  preference: ThemePreference,
  system: ColorScheme | null | undefined,
): ColorScheme {
  if (preference === 'system') return system === 'light' ? 'light' : 'dark';
  return preference;
}
