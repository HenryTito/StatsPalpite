import { toHex, utf8Encode } from './bytes';
import { sha256 } from './sha256';

/**
 * Regras de sincronização do app (RF21) e de integridade (RF73), puras.
 * Espelham backend/src/services/syncService.js: o checksum precisa dar o
 * mesmo valor dos dois lados, e o teste dos dois usa o mesmo vetor.
 */

export type SyncItem = {
  key: string;
  value: unknown;
  deleted?: boolean;
  /** Quando ESTE aparelho (ou o que enviou) mudou o item, em ISO 8601. */
  updatedAt: string;
};

/** JSON com as chaves em ordem: o mesmo objeto vira sempre o mesmo texto. */
export function canonicalJson(value: unknown): string {
  if (value === null || value === undefined || typeof value !== 'object') {
    return JSON.stringify(value ?? null);
  }
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record)
    .filter((key) => record[key] !== undefined)
    .sort();
  return `{${keys.map((key) => `${JSON.stringify(key)}:${canonicalJson(record[key])}`).join(',')}}`;
}

/** Texto que entra no hash: itens vivos, ordenados pela chave. */
export function checksumInput(items: SyncItem[]): string {
  return items
    .filter((item) => !item.deleted)
    .map((item) => ({
      key: item.key,
      line: `${item.key}|${new Date(item.updatedAt).toISOString()}|${canonicalJson(item.value)}`,
    }))
    .sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0))
    .map((entry) => entry.line)
    .join('\n');
}

export function checksumOf(items: SyncItem[]): string {
  return toHex(sha256(utf8Encode(checksumInput(items))));
}

/**
 * Last-write-wins pelo horário da mudança. Empate fica com quem já está
 * guardado, a mesma regra do servidor, para todos convergirem ao mesmo valor.
 */
export function resolve(
  local: SyncItem | undefined,
  remote: SyncItem,
): 'keep-local' | 'take-remote' {
  if (!local) return 'take-remote';
  return new Date(remote.updatedAt).getTime() > new Date(local.updatedAt).getTime()
    ? 'take-remote'
    : 'keep-local';
}

/** Aplica as mudanças do servidor sobre o estado local e diz o que mudou. */
export function mergeRemote(
  local: SyncItem[],
  remote: SyncItem[],
): { merged: SyncItem[]; changed: SyncItem[] } {
  const byKey = new Map(local.map((item) => [item.key, item]));
  const changed: SyncItem[] = [];
  remote.forEach((item) => {
    if (resolve(byKey.get(item.key), item) === 'take-remote') {
      byKey.set(item.key, item);
      changed.push(item);
    }
  });
  return { merged: [...byKey.values()], changed };
}

/** RF68: dado com mais de 48 h não serve para decidir um palpite. */
export const STALE_AFTER_HOURS = 48;

export function isStale(fetchedAt: string | null, now: Date = new Date()): boolean {
  if (!fetchedAt) return true;
  return now.getTime() - new Date(fetchedAt).getTime() > STALE_AFTER_HOURS * 3600 * 1000;
}

/** Idade em horas inteiras, para "atualizado há N h". */
export function ageInHours(fetchedAt: string, now: Date = new Date()): number {
  return Math.max(0, Math.floor((now.getTime() - new Date(fetchedAt).getTime()) / 3600000));
}
