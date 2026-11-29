'use strict';

const crypto = require('crypto');
const { Op, fn, col } = require('sequelize');

const { sequelize, Group, GroupMember, Prediction, User } = require('../models');
const AppError = require('../utils/AppError');

/**
 * Grupos privados (RF23), nível Mínimo: convite por código e ranking isolado,
 * sem rodadas configuráveis.
 *
 * "Ranking isolado" quer dizer que o grupo tem a própria tabela, que começa do
 * zero para cada membro no dia em que ele entrou. Somar a pontuação global
 * deixaria quem chegou depois atrás para sempre por pontos feitos fora do
 * grupo, e o ranking do grupo seria só um recorte do global.
 */

const MAX_MEMBERS = 50;
const MAX_GROUPS_PER_USER = 20;
/** Sem 0/O e 1/I: o código é lido em voz alta e digitado à mão. */
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const CODE_LENGTH = 8;

function generateInviteCode() {
  const bytes = crypto.randomBytes(CODE_LENGTH);
  let code = '';
  for (let i = 0; i < CODE_LENGTH; i += 1) code += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  return code;
}

function normalizeCode(code) {
  return String(code || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
}

async function countMemberships(userId, transaction) {
  return GroupMember.count({ where: { userId }, transaction });
}

/** Cria com um código novo; repete no caso raríssimo de colisão. */
async function insertWithFreshCode(attributes, transaction) {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const inviteCode = generateInviteCode();
    const taken = await Group.count({ where: { inviteCode }, transaction });
    if (!taken) return Group.create({ ...attributes, inviteCode }, { transaction });
  }
  throw new Error('não foi possível gerar um código de convite único');
}

async function membership(groupId, userId, transaction) {
  return GroupMember.findOne({ where: { groupId, userId }, transaction });
}

async function requireMember(groupId, userId) {
  const group = await Group.findByPk(groupId);
  if (!group) throw AppError.notFound('Grupo não encontrado');
  const member = await membership(groupId, userId);
  if (!member) {
    // Mesmo erro de "não existe": não revela a quem está de fora que o grupo existe.
    throw AppError.notFound('Grupo não encontrado');
  }
  return { group, member };
}

function presentGroup(group, { memberCount, role }) {
  return {
    id: group.id,
    name: group.name,
    memberCount,
    role,
    // Só o dono vê o código: é ele quem decide quem entra.
    inviteCode: role === 'owner' ? group.inviteCode : null,
    createdAt: group.createdAt,
  };
}

async function create(userId, { name }) {
  return sequelize.transaction(async (transaction) => {
    if ((await countMemberships(userId, transaction)) >= MAX_GROUPS_PER_USER) {
      throw AppError.unprocessable(`Você pode participar de até ${MAX_GROUPS_PER_USER} grupos`, {
        code: 'GROUP_LIMIT',
      });
    }
    const group = await insertWithFreshCode({ name: name.trim(), ownerId: userId }, transaction);
    await GroupMember.create({ groupId: group.id, userId, role: 'owner' }, { transaction });
    return presentGroup(group, { memberCount: 1, role: 'owner' });
  });
}

async function join(userId, rawCode) {
  const inviteCode = normalizeCode(rawCode);
  return sequelize.transaction(async (transaction) => {
    // Trava o grupo: duas entradas simultâneas não passam do limite de membros.
    const group = await Group.findOne({
      where: { inviteCode },
      lock: transaction.LOCK.UPDATE,
      transaction,
    });
    if (!group) {
      throw AppError.notFound('Código de convite inválido', { code: 'INVALID_INVITE' });
    }
    if (await membership(group.id, userId, transaction)) {
      throw AppError.conflict('Você já está neste grupo', { code: 'ALREADY_MEMBER' });
    }
    const memberCount = await GroupMember.count({ where: { groupId: group.id }, transaction });
    if (memberCount >= MAX_MEMBERS) {
      throw AppError.unprocessable(`O grupo chegou ao limite de ${MAX_MEMBERS} membros`, {
        code: 'GROUP_FULL',
      });
    }
    if ((await countMemberships(userId, transaction)) >= MAX_GROUPS_PER_USER) {
      throw AppError.unprocessable(`Você pode participar de até ${MAX_GROUPS_PER_USER} grupos`, {
        code: 'GROUP_LIMIT',
      });
    }
    await GroupMember.create({ groupId: group.id, userId, role: 'member' }, { transaction });
    return presentGroup(group, { memberCount: memberCount + 1, role: 'member' });
  });
}

async function listMine(userId) {
  const memberships = await GroupMember.findAll({
    where: { userId },
    include: [{ model: Group, as: 'group' }],
    order: [['createdAt', 'ASC']],
  });
  const ids = memberships.map((m) => m.groupId);
  const counts = ids.length
    ? await GroupMember.findAll({
        attributes: ['groupId', [fn('COUNT', col('id')), 'total']],
        where: { groupId: { [Op.in]: ids } },
        group: ['groupId'],
        raw: true,
      })
    : [];
  const countOf = new Map(counts.map((row) => [row.groupId, Number(row.total)]));
  return memberships.map((m) =>
    presentGroup(m.group, { memberCount: countOf.get(m.groupId) ?? 1, role: m.role }),
  );
}

/**
 * Ranking do grupo: para cada membro, só os palpites apurados depois que ele
 * entrou. Desempate: mais acertos, depois quem entrou primeiro.
 */
async function ranking(groupId) {
  const members = await GroupMember.findAll({
    where: { groupId },
    include: [{ model: User, as: 'user', attributes: ['id', 'username'] }],
  });
  if (!members.length) return [];

  const joinedAt = new Map(members.map((m) => [m.userId, m.createdAt]));
  const rows = await Prediction.findAll({
    attributes: ['userId', 'status', 'pointsAwarded', 'settledAt'],
    where: {
      userId: { [Op.in]: [...joinedAt.keys()] },
      status: { [Op.in]: ['won', 'lost'] },
    },
    raw: true,
  });

  const tally = new Map(members.map((m) => [m.userId, { points: 0, settled: 0, hits: 0 }]));
  for (const row of rows) {
    if (!row.settledAt || row.settledAt < joinedAt.get(row.userId)) continue;
    const entry = tally.get(row.userId);
    entry.settled += 1;
    entry.points += row.pointsAwarded ?? 0;
    if (row.status === 'won') entry.hits += 1;
  }

  return members
    .map((m) => ({
      user: { id: m.user.id, username: m.user.username },
      role: m.role,
      joinedAt: m.createdAt,
      ...tally.get(m.userId),
    }))
    .sort(
      (a, b) =>
        b.points - a.points || b.hits - a.hits || new Date(a.joinedAt) - new Date(b.joinedAt),
    )
    .map((entry, index) => ({ position: index + 1, ...entry }));
}

async function getGroup(userId, groupId) {
  const { group, member } = await requireMember(groupId, userId);
  const table = await ranking(groupId);
  return {
    ...presentGroup(group, { memberCount: table.length, role: member.role }),
    ranking: table,
  };
}

async function leave(userId, groupId) {
  return sequelize.transaction(async (transaction) => {
    const group = await Group.findByPk(groupId, { lock: transaction.LOCK.UPDATE, transaction });
    const member = group && (await membership(groupId, userId, transaction));
    if (!member) throw AppError.notFound('Grupo não encontrado');

    await member.destroy({ transaction });
    if (member.role !== 'owner') return { left: true, deleted: false };

    // O dono saiu: o membro mais antigo herda o grupo; sem ninguém, o grupo acaba.
    const heir = await GroupMember.findOne({
      where: { groupId },
      order: [['createdAt', 'ASC']],
      transaction,
    });
    if (!heir) {
      await group.destroy({ transaction });
      return { left: true, deleted: true };
    }
    await heir.update({ role: 'owner' }, { transaction });
    await group.update({ ownerId: heir.userId }, { transaction });
    return { left: true, deleted: false, newOwnerId: heir.userId };
  });
}

async function requireOwner(groupId, userId) {
  const { group, member } = await requireMember(groupId, userId);
  if (member.role !== 'owner') {
    throw AppError.forbidden('Só o dono do grupo pode fazer isso', { code: 'NOT_GROUP_OWNER' });
  }
  return group;
}

/** O dono troca o código: o antigo deixa de valer (convite vazado). */
async function regenerateCode(userId, groupId) {
  const group = await requireOwner(groupId, userId);
  return sequelize.transaction(async (transaction) => {
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const inviteCode = generateInviteCode();
      if (!(await Group.count({ where: { inviteCode }, transaction }))) {
        await group.update({ inviteCode }, { transaction });
        return { inviteCode };
      }
    }
    throw new Error('não foi possível gerar um código de convite único');
  });
}

async function removeMember(userId, groupId, memberUserId) {
  await requireOwner(groupId, userId);
  if (memberUserId === userId) {
    throw AppError.unprocessable('Para sair do grupo, use "sair"', { code: 'REMOVE_SELF' });
  }
  const removed = await GroupMember.destroy({ where: { groupId, userId: memberUserId } });
  if (!removed) throw AppError.notFound('Membro não encontrado');
  return { removed: true };
}

module.exports = {
  MAX_MEMBERS,
  MAX_GROUPS_PER_USER,
  CODE_ALPHABET,
  generateInviteCode,
  normalizeCode,
  create,
  join,
  listMine,
  getGroup,
  ranking,
  leave,
  regenerateCode,
  removeMember,
};
