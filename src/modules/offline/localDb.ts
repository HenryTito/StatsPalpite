import * as SQLite from 'expo-sqlite';

/**
 * Banco local do aparelho (RF05), em SQLite.
 *
 * Guarda o histórico de partidas consultadas (com o detalhe completo, para
 * abrir sem rede), a fila de ações feitas offline (RF52) e pares
 * chave-valor de controle (última sincronização, último backup). Tudo é
 * separado por usuário: duas contas no mesmo aparelho não se misturam.
 */

const SCHEMA = `
  PRAGMA journal_mode = WAL;
  CREATE TABLE IF NOT EXISTS viewed_matches (
    user_id TEXT NOT NULL,
    match_id TEXT NOT NULL,
    title TEXT NOT NULL,
    league TEXT,
    kickoff_at TEXT,
    payload TEXT,
    fetched_at TEXT,
    updated_at TEXT NOT NULL,
    deleted INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (user_id, match_id)
  );
  CREATE INDEX IF NOT EXISTS viewed_matches_recent ON viewed_matches (user_id, updated_at);
  CREATE TABLE IF NOT EXISTS action_queue (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id TEXT NOT NULL,
    type TEXT NOT NULL,
    payload TEXT NOT NULL,
    label TEXT,
    created_at TEXT NOT NULL,
    attempts INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'pending',
    last_error TEXT
  );
  CREATE TABLE IF NOT EXISTS kv (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );
`;

let dbPromise: Promise<SQLite.SQLiteDatabase> | null = null;

export function getLocalDb(): Promise<SQLite.SQLiteDatabase> {
  if (!dbPromise) {
    dbPromise = SQLite.openDatabaseAsync('statspalpite.db').then(async (db) => {
      await db.execAsync(SCHEMA);
      return db;
    });
    // Uma falha na abertura não pode deixar a promessa quebrada em cache.
    dbPromise.catch(() => {
      dbPromise = null;
    });
  }
  return dbPromise;
}

export const kv = {
  async get(key: string): Promise<string | null> {
    const db = await getLocalDb();
    const row = await db.getFirstAsync<{ value: string }>(
      'SELECT value FROM kv WHERE key = ?',
      key,
    );
    return row?.value ?? null;
  },
  async set(key: string, value: string): Promise<void> {
    const db = await getLocalDb();
    await db.runAsync(
      'INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
      key,
      value,
    );
  },
  async remove(key: string): Promise<void> {
    const db = await getLocalDb();
    await db.runAsync('DELETE FROM kv WHERE key = ?', key);
  },
};
