import type { QueuedAction } from './domain/queue';
import { getLocalDb } from './localDb';

/** Fila de ações feitas sem conexão (RF52), guardada no SQLite. */

export type StoredAction = QueuedAction & {
  label: string | null;
  createdAt: string;
  status: 'pending' | 'failed';
  lastError: string | null;
};

type Row = {
  id: number;
  type: string;
  payload: string;
  label: string | null;
  created_at: string;
  attempts: number;
  status: 'pending' | 'failed';
  last_error: string | null;
};

const present = (row: Row): StoredAction => ({
  id: row.id,
  type: row.type,
  payload: JSON.parse(row.payload),
  label: row.label,
  createdAt: row.created_at,
  attempts: row.attempts,
  status: row.status,
  lastError: row.last_error,
});

export const actionStore = {
  async enqueue(userId: string, type: string, payload: unknown, label: string): Promise<number> {
    const db = await getLocalDb();
    const result = await db.runAsync(
      `INSERT INTO action_queue (user_id, type, payload, label, created_at)
       VALUES (?, ?, ?, ?, ?)`,
      userId,
      type,
      JSON.stringify(payload),
      label,
      new Date().toISOString(),
    );
    return result.lastInsertRowId;
  },

  async list(userId: string, status?: 'pending' | 'failed'): Promise<StoredAction[]> {
    const db = await getLocalDb();
    const rows = status
      ? await db.getAllAsync<Row>(
          'SELECT * FROM action_queue WHERE user_id = ? AND status = ? ORDER BY id ASC',
          userId,
          status,
        )
      : await db.getAllAsync<Row>(
          'SELECT * FROM action_queue WHERE user_id = ? ORDER BY id ASC',
          userId,
        );
    return rows.map(present);
  },

  async remove(id: number): Promise<void> {
    const db = await getLocalDb();
    await db.runAsync('DELETE FROM action_queue WHERE id = ?', id);
  },

  async markRetry(id: number, error: string): Promise<void> {
    const db = await getLocalDb();
    await db.runAsync(
      'UPDATE action_queue SET attempts = attempts + 1, last_error = ? WHERE id = ?',
      error,
      id,
    );
  },

  async markFailed(id: number, error: string): Promise<void> {
    const db = await getLocalDb();
    await db.runAsync(
      "UPDATE action_queue SET status = 'failed', attempts = attempts + 1, last_error = ? WHERE id = ?",
      error,
      id,
    );
  },

  /** Volta uma ação recusada para a fila, quando o usuário pede para tentar de novo. */
  async requeue(id: number): Promise<void> {
    const db = await getLocalDb();
    await db.runAsync(
      "UPDATE action_queue SET status = 'pending', attempts = 0, last_error = NULL WHERE id = ?",
      id,
    );
  },
};
