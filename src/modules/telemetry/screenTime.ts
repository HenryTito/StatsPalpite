/**
 * Relatório anônimo de tempo por tela (RF64).
 *
 * O acumulador soma, em memória, quanto tempo cada rota ficou em foco e
 * quantas vezes foi aberta. Só os agregados saem do aparelho, sem token e
 * sem identificador; o servidor guarda por dia e tela. Sem React aqui, para
 * a regra ser testada com um relógio falso.
 */
export type ScreenTimeEntry = { screen: string; seconds: number; visits: number };

/** Abaixo disso é troca de tela de passagem, não leitura. */
const MIN_SECONDS = 1;
/** Uma tela parada mais que isso é aparelho esquecido aberto, não uso. */
const MAX_SECONDS_PER_VISIT = 30 * 60;

export class ScreenTimeAccumulator {
  private current: { screen: string; since: number } | null = null;
  private totals = new Map<string, { seconds: number; visits: number }>();

  constructor(private readonly now: () => number = () => Date.now()) {}

  /** Uma nova rota entrou em foco (ou null quando o app foi para o fundo). */
  focus(screen: string | null): void {
    this.closeCurrent();
    if (screen) this.current = { screen, since: this.now() };
  }

  private closeCurrent(): void {
    if (!this.current) return;
    const elapsed = Math.round((this.now() - this.current.since) / 1000);
    const seconds = Math.min(elapsed, MAX_SECONDS_PER_VISIT);
    if (seconds >= MIN_SECONDS) {
      const total = this.totals.get(this.current.screen) ?? { seconds: 0, visits: 0 };
      total.seconds += seconds;
      total.visits += 1;
      this.totals.set(this.current.screen, total);
    }
    this.current = null;
  }

  /**
   * Entrega o que foi acumulado e zera. A tela em foco é fechada e reaberta
   * no mesmo instante, para o tempo dela não se perder nem contar duas vezes.
   */
  drain(): ScreenTimeEntry[] {
    const open = this.current?.screen ?? null;
    this.closeCurrent();
    const entries = [...this.totals.entries()].map(([screen, total]) => ({ screen, ...total }));
    this.totals.clear();
    if (open) this.current = { screen: open, since: this.now() };
    return entries;
  }

  /** Devolve entradas que não puderam ser enviadas, para a próxima tentativa. */
  restore(entries: ScreenTimeEntry[]): void {
    for (const entry of entries) {
      const total = this.totals.get(entry.screen) ?? { seconds: 0, visits: 0 };
      total.seconds += entry.seconds;
      total.visits += entry.visits;
      this.totals.set(entry.screen, total);
    }
  }
}

/** Nome da rota mais interna em foco, num estado do React Navigation. */
export function activeRouteName(state: unknown): string | null {
  let node = state as { index?: number; routes?: { name: string; state?: unknown }[] } | undefined;
  let name: string | null = null;
  while (node?.routes?.length) {
    const route = node.routes[node.index ?? node.routes.length - 1];
    if (!route) break;
    name = route.name;
    node = route.state as typeof node;
  }
  return name;
}
