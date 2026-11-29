'use strict';

const crypto = require('crypto');
const { Op } = require('sequelize');

const AppError = require('../utils/AppError');
const { SyncItem } = require('../models');

/**
 * Sincronização entre o banco local do app e o servidor (RF21), com
 * verificação de integridade (RF73).
 *
 * RESOLUÇÃO DE CONFLITO: last-write-wins pelo horário em que o DISPOSITIVO
 * fez a mudança (`updatedAt` do item), não pelo horário em que ela chegou.
 * Um celular que ficou offline e volta com uma mudança antiga não apaga a
 * mudança mais nova que outro aparelho já enviou.
 *
 *   - item novo no servidor            → aceito
 *   - updatedAt do cliente MAIOR       → aceito (o cliente venceu)
 *   - updatedAt IGUAL ou MENOR         → recusado; o servidor devolve a versão dele
 *
 * O empate fica com o servidor para o resultado ser o mesmo em todos os
 * aparelhos. Um relógio adiantado não pode vencer para sempre: horário
 * do cliente mais de 5 minutos no futuro é trazido para o horário do servidor.
 * Exclusão é um item com `deleted: true` (tombstone), para que ela também
 * se propague e não seja "ressuscitada" por um aparelho desatualizado.
 */

const NAMESPACE_PATTERN = /^[a-z][a-z_]{1,39}$/;
const MAX_ITEMS = 200;
const MAX_VALUE_BYTES = 16 * 1024;
const MAX_CLOCK_SKEW_MS = 5 * 60 * 1000;

/** JSON com chaves ordenadas: o mesmo objeto gera o mesmo texto no app e aqui. */
function canonicalJson(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value ?? null);
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  const keys = Object.keys(value)
    .filter((key) => value[key] !== undefined)
    .sort();
  return `{${keys.map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`).join(',')}}`;
}

/**
 * Checksum de um namespace (RF73): SHA-256 sobre os itens vivos ordenados
 * pela chave, cada um como "chave|updatedAt|valor canônico". O app calcula o
 * mesmo texto; se os dois não batem, ele força uma sincronização completa.
 */
function checksumOf(items) {
  const lines = items
    .filter((item) => !item.deleted)
    .map((item) => ({
      key: item.key,
      line: `${item.key}|${new Date(item.updatedAt).toISOString()}|${canonicalJson(item.value)}`,
    }))
    .sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0))
    .map((entry) => entry.line);
  return crypto.createHash('sha256').update(lines.join('\n'), 'utf8').digest('hex');
}

/** Decide um conflito. Pura: o coração do RF21, testado sem banco. */
function resolve(existing, incoming) {
  if (!existing) return 'accept';
  return new Date(incoming.updatedAt).getTime() > new Date(existing.updatedAt).getTime()
    ? 'accept'
    : 'reject';
}

function clampClock(updatedAt, now) {
  const time = new Date(updatedAt).getTime();
  if (Number.isNaN(time)) {
    throw AppError.unprocessable('Horário do item inválido', { code: 'SYNC_INVALID_TIMESTAMP' });
  }
  return new Date(Math.min(time, now.getTime() + MAX_CLOCK_SKEW_MS));
}

const present = (record) => ({
  namespace: record.namespace,
  key: record.itemKey,
  value: record.deleted ? null : record.value,
  deleted: record.deleted,
  updatedAt: record.clientUpdatedAt.toISOString(),
  serverUpdatedAt: record.serverUpdatedAt.toISOString(),
});

function assertItems(items) {
  if (items.length > MAX_ITEMS) {
    throw AppError.unprocessable(`Envie no máximo ${MAX_ITEMS} itens por vez`, {
      code: 'SYNC_TOO_MANY_ITEMS',
    });
  }
  items.forEach((item) => {
    if (!NAMESPACE_PATTERN.test(item.namespace)) {
      throw AppError.unprocessable('Namespace inválido', { code: 'SYNC_INVALID_NAMESPACE' });
    }
    if (Buffer.byteLength(canonicalJson(item.value ?? null), 'utf8') > MAX_VALUE_BYTES) {
      throw AppError.unprocessable('Item grande demais para sincronizar', {
        code: 'SYNC_ITEM_TOO_LARGE',
      });
    }
  });
}

/**
 * Recebe as mudanças do aparelho e devolve o que mudou no servidor desde a
 * última sincronização dele.
 *
 * @param {{userId: string, since?: string|null, items?: object[], now?: Date}} input
 */
async function sync({ userId, since = null, items = [], now = new Date() }) {
  assertItems(items);

  const applied = [];
  const conflicts = [];
  for (const item of items) {
    const updatedAt = clampClock(item.updatedAt, now);
    const existing = await SyncItem.findOne({
      where: { userId, namespace: item.namespace, itemKey: item.key },
    });
    const decision = resolve(
      existing && { updatedAt: existing.clientUpdatedAt },
      { updatedAt },
    );

    if (decision === 'reject') {
      conflicts.push(present(existing));
      continue;
    }

    const payload = {
      value: item.deleted ? null : (item.value ?? null),
      deleted: Boolean(item.deleted),
      clientUpdatedAt: updatedAt,
      serverUpdatedAt: now,
    };
    if (existing) {
      await existing.update(payload);
    } else {
      await SyncItem.create({ userId, namespace: item.namespace, itemKey: item.key, ...payload });
    }
    applied.push({ namespace: item.namespace, key: item.key });
  }

  const where = { userId };
  if (since) where.serverUpdatedAt = { [Op.gt]: new Date(since) };
  const changes = await SyncItem.findAll({ where, order: [['serverUpdatedAt', 'ASC']] });

  return {
    serverTime: now.toISOString(),
    applied,
    conflicts,
    changes: changes.map(present),
  };
}

/** Checksum do namespace no servidor (RF73). */
async function checksum({ userId, namespace }) {
  if (!NAMESPACE_PATTERN.test(namespace)) {
    throw AppError.unprocessable('Namespace inválido', { code: 'SYNC_INVALID_NAMESPACE' });
  }
  const records = await SyncItem.findAll({ where: { userId, namespace } });
  const items = records.map((record) => ({
    key: record.itemKey,
    value: record.value,
    deleted: record.deleted,
    updatedAt: record.clientUpdatedAt,
  }));
  return {
    namespace,
    checksum: checksumOf(items),
    count: items.filter((item) => !item.deleted).length,
  };
}

module.exports = { sync, checksum, checksumOf, canonicalJson, resolve, MAX_ITEMS };
