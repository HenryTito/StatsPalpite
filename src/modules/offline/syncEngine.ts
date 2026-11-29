import { checksumOf, mergeRemote, type SyncItem } from './domain/sync';
import { kv } from './localDb';
import { applyViewedItems, VIEWED_NAMESPACE, viewedSyncItems } from './matchCache';
import { syncRepository } from '../../infrastructure/repositories/sprint3Repositories';

/**
 * Sincronização do histórico de partidas entre aparelhos (RF21).
 *
 * Normal: envia o que mudou aqui desde o último envio e recebe o que mudou
 * no servidor desde a última resposta. Conflitos se resolvem por timestamp
 * dos dois lados, com a mesma regra (domain/sync.ts e syncService.js).
 *
 * Forçada (RF73): envia tudo e aceita a versão do servidor para toda chave
 * que ele conhece. É o caminho de reparo quando o checksum não bate.
 */

const serverTimeKey = (userId: string) => `sync:${userId}:${VIEWED_NAMESPACE}:serverTime`;
const pushedAtKey = (userId: string) => `sync:${userId}:${VIEWED_NAMESPACE}:pushedAt`;
export const lastSyncKey = (userId: string) => `sync:${userId}:lastSyncAt`;

const toLocal = (item: { key: string; value: unknown; deleted: boolean; updatedAt: string }) => ({
  key: item.key,
  value: item.value,
  deleted: item.deleted,
  updatedAt: item.updatedAt,
});

export async function syncViewed(
  userId: string,
  { force = false }: { force?: boolean } = {},
): Promise<{ sent: number; received: number }> {
  const since = force ? null : await kv.get(serverTimeKey(userId));
  const pushedAt = force ? null : await kv.get(pushedAtKey(userId));
  const local = await viewedSyncItems(userId);
  const toSend = pushedAt ? local.filter((item) => item.updatedAt > pushedAt) : local;
  const startedAt = new Date().toISOString();

  const response = await syncRepository.sync({
    since,
    items: toSend.map((item) => ({
      namespace: VIEWED_NAMESPACE,
      key: item.key,
      value: item.deleted ? undefined : item.value,
      deleted: item.deleted,
      updatedAt: item.updatedAt,
    })),
  });

  const remote: SyncItem[] = [...response.conflicts, ...response.changes]
    .filter((item) => item.namespace === VIEWED_NAMESPACE)
    .map(toLocal);

  // Forçada: o servidor é a referência. Normal: vence o mais recente.
  const toApply = force ? remote : mergeRemote(local, remote).changed;
  await applyViewedItems(userId, toApply);

  await kv.set(serverTimeKey(userId), response.serverTime);
  await kv.set(pushedAtKey(userId), startedAt);
  await kv.set(lastSyncKey(userId), new Date().toISOString());
  return { sent: toSend.length, received: toApply.length };
}

export type IntegrityReport = {
  ok: boolean;
  repaired: boolean;
  local: string;
  server: string;
  count: number;
};

/**
 * RF73: compara o checksum local com o do servidor. Se divergir, força a
 * sincronização e confere de novo; `repaired` diz se o reparo resolveu.
 */
export async function verifyIntegrity(userId: string): Promise<IntegrityReport> {
  const check = async () => {
    const [items, server] = await Promise.all([
      viewedSyncItems(userId),
      syncRepository.checksum(VIEWED_NAMESPACE),
    ]);
    return { local: checksumOf(items), server: server.checksum, count: server.count };
  };

  const first = await check();
  if (first.local === first.server) return { ok: true, repaired: false, ...first };

  await syncViewed(userId, { force: true });
  const second = await check();
  return {
    ok: second.local === second.server,
    repaired: second.local === second.server,
    ...second,
  };
}
