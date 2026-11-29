'use strict';

const { Op } = require('sequelize');

const { AuditLog, User } = require('../models');

/** Consulta do log de auditoria (RF25) para o painel de administração. */
async function search({ userId, username, action, from, to, limit = 50, offset = 0 } = {}) {
  const where = {};
  if (action) where.action = { [Op.iLike]: `${action}%` };
  if (from || to) {
    where.createdAt = {};
    if (from) where.createdAt[Op.gte] = new Date(from);
    if (to) where.createdAt[Op.lt] = new Date(to);
  }

  let resolvedUserId = userId;
  if (!resolvedUserId && username) {
    const user = await User.findOne({ where: { username }, paranoid: false });
    if (!user) return { total: 0, items: [] };
    resolvedUserId = user.id;
  }
  if (resolvedUserId) where.userId = resolvedUserId;

  const { rows, count } = await AuditLog.findAndCountAll({
    where,
    order: [['createdAt', 'DESC']],
    limit: Math.min(Number(limit) || 50, 200),
    offset: Number(offset) || 0,
  });

  // O log não tem chave estrangeira (pode registrar ação de conta apagada);
  // o nome do usuário é resolvido à parte.
  const ids = [...new Set(rows.map((row) => row.userId).filter(Boolean))];
  const users = ids.length
    ? await User.findAll({ where: { id: ids }, attributes: ['id', 'username'], paranoid: false })
    : [];
  const names = new Map(users.map((user) => [user.id, user.username]));

  return {
    total: count,
    items: rows.map((row) => ({
      id: row.id,
      at: row.createdAt,
      action: row.action,
      resource: row.resource,
      user: row.userId ? { id: row.userId, username: names.get(row.userId) ?? null } : null,
      ipAddress: row.ipAddress,
      metadata: row.metadata,
    })),
  };
}

module.exports = { search };
