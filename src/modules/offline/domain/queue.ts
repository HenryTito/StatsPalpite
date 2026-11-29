/**
 * Fila de ações feitas offline (RF52), em lógica pura: quem guarda os itens é
 * o SQLite, quem envia é o repositório. Aqui fica a decisão do que fazer com
 * cada resultado, que é a parte que precisa de teste.
 */

export type QueuedAction = {
  id: number;
  type: string;
  payload: unknown;
  attempts: number;
};

export type FailureKind = 'retry' | 'drop';

/**
 * Sem rede ou erro do servidor (5xx, 429): tenta de novo depois.
 * Recusa da regra de negócio (4xx): não adianta reenviar o mesmo pedido;
 * sai da fila e fica registrado para o usuário ver o motivo.
 */
export function classifyFailure(status: number | null | undefined): FailureKind {
  if (!status) return 'retry';
  if (status === 401 || status === 408 || status === 429 || status >= 500) return 'retry';
  return 'drop';
}

/** Depois de tantas tentativas sem resposta, para de insistir sozinho. */
export const MAX_ATTEMPTS = 8;

export type Outcome =
  | { id: number; result: 'sent' }
  | { id: number; result: 'dropped'; error: string }
  | { id: number; result: 'retry'; error: string };

/**
 * Envia em ordem de chegada. Uma falha de rede interrompe o lote: se a
 * conexão caiu de novo, as próximas falhariam igual e só gastariam tentativas.
 */
export async function processQueue(
  actions: QueuedAction[],
  send: (action: QueuedAction) => Promise<void>,
): Promise<Outcome[]> {
  const outcomes: Outcome[] = [];
  for (const action of actions) {
    try {
      await send(action);
      outcomes.push({ id: action.id, result: 'sent' });
    } catch (caught) {
      const error = caught as { status?: number; message?: string };
      const message = error?.message ?? 'erro';
      const kind = classifyFailure(error?.status);
      if (kind === 'drop' || action.attempts + 1 >= MAX_ATTEMPTS) {
        outcomes.push({ id: action.id, result: 'dropped', error: message });
        continue;
      }
      outcomes.push({ id: action.id, result: 'retry', error: message });
      if (!error?.status) break;
    }
  }
  return outcomes;
}
