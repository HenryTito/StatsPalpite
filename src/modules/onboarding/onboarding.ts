import AsyncStorage from '@react-native-async-storage/async-storage';

/**
 * Tutorial da primeira execução (RF33). A marca fica no aparelho: quem
 * reinstala o app vê o tutorial de novo, o que é o comportamento esperado.
 */
const STORAGE_KEY = 'statspalpite.onboardingDone';

export async function hasSeenOnboarding(): Promise<boolean> {
  try {
    return (await AsyncStorage.getItem(STORAGE_KEY)) === '1';
  } catch {
    // Sem armazenamento, não insistimos: mostrar o tutorial em toda abertura
    // seria pior do que não mostrar.
    return true;
  }
}

export async function markOnboardingSeen(): Promise<void> {
  await AsyncStorage.setItem(STORAGE_KEY, '1').catch(() => undefined);
}

export async function resetOnboarding(): Promise<void> {
  await AsyncStorage.removeItem(STORAGE_KEY).catch(() => undefined);
}
