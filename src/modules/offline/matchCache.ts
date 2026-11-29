import type { SyncItem } from './domain/sync';
import { getLocalDb } from './localDb';
import type { MatchDetail } from '../../core/api/types';

/** Namespace do histórico de partidas na sincronização (RF21). */
export const VIEWED_NAMESPACE = 'viewed_matches';
const HISTORY_LIMIT = 100;

type Row = {
  match_id: string;
  title: string;
  league: string | null;
  kickoff_at: string | null;
  payload: string | null;
  fetched_at: string | null;
  updated_at: string;
  deleted: number;
};

export type ViewedMatch = {
  matchId: string;
  title: string;
  league: string | null;
  kickoffAt: string | null;
  /** Quando o detalhe guardado foi buscado; null se veio de outro aparelho sem detalhe. */
  fetchedAt: string | null;
  hasDetail: boolean;
  viewedAt: string;
};

const titleOf = (detail: MatchDetail) =>
  `${detail.homeTeam?.name ?? '—'} x ${detail.awayTeam?.name ?? '—'}`;

const present = (row: Row): ViewedMatch => ({
  matchId: row.match_id,
  title: row.title,
  league: row.league,
  kickoffAt: row.kickoff_at,
  fetchedAt: row.fetched_at,
  hasDetail: row.payload !== null,
  viewedAt: row.updated_at,
});

/** RF05: guarda a partida aberta, com o detalhe completo para abrir offline. */
export async function rememberMatch(userId: string, detail: MatchDetail): Promise<void> {
  const db = await getLocalDb();
  const now = new Date().toISOString();
  await db.runAsync(
    `INSERT INTO viewed_matches
       (user_id, match_id, title, league, kickoff_at, payload, fetched_at, updated_at, deleted)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0)
     ON CONFLICT(user_id, match_id) DO UPDATE SET
       title = excluded.title, league = excluded.league, kickoff_at = excluded.kickoff_at,
       payload = excluded.payload, fetched_at = excluded.fetched_at,
       updated_at = excluded.updated_at, deleted = 0`,
    userId,
    detail.id,
    titleOf(detail),
    detail.league?.name ?? null,
    detail.kickoffAt,
    JSON.stringify(detail),
    now,
    now,
  );
  // O histórico não cresce para sempre: mantém as mais recentes.
  await db.runAsync(
    `DELETE FROM viewed_matches WHERE user_id = ? AND match_id NOT IN (
       SELECT match_id FROM viewed_matches WHERE user_id = ? ORDER BY updated_at DESC LIMIT ?
     )`,
    userId,
    userId,
    HISTORY_LIMIT,
  );
}

export async function getCachedMatch(
  userId: string,
  matchId: string,
): Promise<{ detail: MatchDetail; fetchedAt: string } | null> {
  const db = await getLocalDb();
  const row = await db.getFirstAsync<Row>(
    'SELECT * FROM viewed_matches WHERE user_id = ? AND match_id = ? AND deleted = 0',
    userId,
    matchId,
  );
  if (!row?.payload || !row.fetched_at) return null;
  return { detail: JSON.parse(row.payload) as MatchDetail, fetchedAt: row.fetched_at };
}

export async function listViewed(userId: string, limit = 30): Promise<ViewedMatch[]> {
  const db = await getLocalDb();
  const rows = await db.getAllAsync<Row>(
    `SELECT * FROM viewed_matches WHERE user_id = ? AND deleted = 0
     ORDER BY updated_at DESC LIMIT ?`,
    userId,
    limit,
  );
  return rows.map(present);
}

/** Tira do histórico. Vira tombstone para a exclusão chegar aos outros aparelhos. */
export async function forgetMatch(userId: string, matchId: string): Promise<void> {
  const db = await getLocalDb();
  await db.runAsync(
    `UPDATE viewed_matches SET deleted = 1, payload = NULL, updated_at = ?
     WHERE user_id = ? AND match_id = ?`,
    new Date().toISOString(),
    userId,
    matchId,
  );
}

/** Itens do histórico no formato da sincronização (sem o detalhe, que é grande). */
export async function viewedSyncItems(userId: string): Promise<SyncItem[]> {
  const db = await getLocalDb();
  const rows = await db.getAllAsync<Row>('SELECT * FROM viewed_matches WHERE user_id = ?', userId);
  return rows.map((row) => ({
    key: row.match_id,
    value: row.deleted ? null : { title: row.title, league: row.league, kickoffAt: row.kickoff_at },
    deleted: row.deleted === 1,
    updatedAt: row.updated_at,
  }));
}

/** Grava itens vindos do servidor, preservando o detalhe que já estava aqui. */
export async function applyViewedItems(userId: string, items: SyncItem[]): Promise<void> {
  const db = await getLocalDb();
  for (const item of items) {
    if (item.deleted) {
      await db.runAsync(
        `INSERT INTO viewed_matches (user_id, match_id, title, updated_at, deleted)
         VALUES (?, ?, '', ?, 1)
         ON CONFLICT(user_id, match_id) DO UPDATE SET
           deleted = 1, payload = NULL, updated_at = excluded.updated_at`,
        userId,
        item.key,
        item.updatedAt,
      );
      continue;
    }
    const value = (item.value ?? {}) as { title?: string; league?: string; kickoffAt?: string };
    await db.runAsync(
      `INSERT INTO viewed_matches (user_id, match_id, title, league, kickoff_at, updated_at, deleted)
       VALUES (?, ?, ?, ?, ?, ?, 0)
       ON CONFLICT(user_id, match_id) DO UPDATE SET
         title = excluded.title, league = excluded.league, kickoff_at = excluded.kickoff_at,
         updated_at = excluded.updated_at, deleted = 0`,
      userId,
      item.key,
      value.title ?? '—',
      value.league ?? null,
      value.kickoffAt ?? null,
      item.updatedAt,
    );
  }
}

/** Linhas cruas para o backup (RF67), com o detalhe. */
export async function exportViewed(userId: string): Promise<Row[]> {
  const db = await getLocalDb();
  return db.getAllAsync<Row>('SELECT * FROM viewed_matches WHERE user_id = ?', userId);
}

export async function importViewed(userId: string, rows: Row[]): Promise<number> {
  const db = await getLocalDb();
  let restored = 0;
  for (const row of rows) {
    // Restaurar não passa por cima de algo mais novo que já está aqui.
    const result = await db.runAsync(
      `INSERT INTO viewed_matches
         (user_id, match_id, title, league, kickoff_at, payload, fetched_at, updated_at, deleted)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(user_id, match_id) DO UPDATE SET
         title = excluded.title, league = excluded.league, kickoff_at = excluded.kickoff_at,
         payload = excluded.payload, fetched_at = excluded.fetched_at,
         updated_at = excluded.updated_at, deleted = excluded.deleted
       WHERE excluded.updated_at > viewed_matches.updated_at`,
      userId,
      row.match_id,
      row.title,
      row.league,
      row.kickoff_at,
      row.payload,
      row.fetched_at,
      row.updated_at,
      row.deleted,
    );
    restored += result.changes;
  }
  return restored;
}

export type ViewedRow = Row;
