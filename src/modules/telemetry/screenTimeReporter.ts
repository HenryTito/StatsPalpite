import { AppState } from 'react-native';

import { ScreenTimeAccumulator, activeRouteName } from './screenTime';
import { personalizationRepository } from '../../infrastructure/repositories/adminRepositories';

/**
 * Liga o acumulador de tempo por tela (RF64) à navegação e ao ciclo de vida
 * do app: envia a cada FLUSH_MS e quando o app vai para o fundo.
 */
const FLUSH_MS = 5 * 60 * 1000;

const accumulator = new ScreenTimeAccumulator();
let started = false;
/** Última rota em foco, para retomar a contagem quando o app volta. */
let lastRoute: string | null = null;

async function flush(): Promise<void> {
  const entries = accumulator.drain();
  if (!entries.length) return;
  try {
    await personalizationRepository.sendScreenTime({
      day: new Date().toISOString().slice(0, 10),
      entries: entries.slice(0, 60),
    });
  } catch {
    // Sem rede, guarda para a próxima rodada. É estatística, não dado do usuário.
    accumulator.restore(entries);
  }
}

/** Chamado pelo NavigationContainer a cada mudança de rota. */
export function onNavigationStateChange(state: unknown): void {
  lastRoute = activeRouteName(state);
  accumulator.focus(lastRoute);
}

export function startScreenTimeReporter(): void {
  if (started) return;
  started = true;
  setInterval(() => {
    flush();
  }, FLUSH_MS);
  AppState.addEventListener('change', (status) => {
    if (status === 'active') {
      accumulator.focus(lastRoute);
      return;
    }
    // Em segundo plano o tempo para de contar.
    accumulator.focus(null);
    flush();
  });
}
