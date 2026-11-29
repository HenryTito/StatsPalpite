'use strict';

const { Op, UniqueConstraintError } = require('sequelize');

const logger = require('../config/logger');
const {
  DeviceToken,
  FavoriteMatch,
  Match,
  Notification,
  NotificationPreference,
  Team,
  WatchedTeam,
  League,
} = require('../models');
const { getPushProvider } = require('../providers/push');
const AppError = require('../utils/AppError');
const rules = require('./notificationRules');

/* ------------------------------------------------------------------ */
/* Aparelhos (B067)                                                    */
/* ------------------------------------------------------------------ */

/**
 * Registra o token do aparelho. O mesmo token pode trocar de dono: quem sai
 * da conta e outra pessoa entra no mesmo celular — o push passa a ir para a
 * pessoa nova, não para as duas.
 */
async function registerDevice(userId, { token, provider = 'fcm', platform = 'android' }) {
  const [device, created] = await DeviceToken.findOrCreate({
    where: { token },
    defaults: { userId, token, provider, platform, lastSeenAt: new Date() },
  });
  if (!created) {
    await device.update({ userId, provider, platform, lastSeenAt: new Date() });
  }
  return { id: device.id, provider: device.provider, platform: device.platform };
}

async function unregisterDevice(userId, token) {
  const removed = await DeviceToken.destroy({ where: { userId, token } });
  return { removed: removed > 0 };
}

/* ------------------------------------------------------------------ */
/* Preferências e não perturbe (RF20, RF78, RF82)                      */
/* ------------------------------------------------------------------ */

async function loadPreferences(userId) {
  const stored = await NotificationPreference.findByPk(userId);
  return stored ? stored.get({ plain: true }) : {};
}

function present(preferences, now = new Date()) {
  const resolved = rules.resolvePreferences(preferences);
  const active = resolved.dndUntil && new Date(resolved.dndUntil).getTime() > now.getTime();
  return { ...resolved, dndUntil: active ? resolved.dndUntil : null, dndActive: Boolean(active) };
}

async function getPreferences(userId) {
  return present(await loadPreferences(userId));
}

async function upsertPreferences(userId, changes) {
  const current = await NotificationPreference.findByPk(userId);
  if (current) {
    await current.update(changes);
    return current.get({ plain: true });
  }
  const created = await NotificationPreference.create({ userId, types: {}, sounds: {}, ...changes });
  return created.get({ plain: true });
}

/** Só aceita os tipos configuráveis; o resto é ignorado. */
function pickTypes(input = {}) {
  return Object.fromEntries(
    rules.CONFIGURABLE_TYPES.filter((type) => typeof input[type] === 'boolean').map((type) => [
      type,
      input[type],
    ]),
  );
}

async function updatePreferences(userId, { types, sounds } = {}) {
  const current = rules.resolvePreferences(await loadPreferences(userId));
  const next = await upsertPreferences(userId, {
    types: { ...current.types, ...pickTypes(types) },
    sounds: { ...current.sounds, ...pickTypes(sounds) },
  });
  return present(next);
}

async function setDoNotDisturb(userId, duration, now = new Date()) {
  let dndUntil;
  try {
    dndUntil = rules.dndUntilFor(duration, now);
  } catch (error) {
    throw AppError.unprocessable(error.message, { code: 'INVALID_DND_DURATION' });
  }
  return present(await upsertPreferences(userId, { dndUntil }), now);
}

/* ------------------------------------------------------------------ */
/* Entrega (B067)                                                      */
/* ------------------------------------------------------------------ */

/**
 * Entrega um alerta a uma pessoa, uma vez só.
 *
 * A linha entra no banco ANTES do push: se o índice único recusar, o alerta
 * já saiu numa passada anterior e não há envio. O contrário (mandar e depois
 * gravar) poderia notificar duas vezes num motor que rode sobreposto.
 *
 * @returns {Promise<object|null>} a notificação criada, ou null quando o tipo
 *          está desligado ou o alerta já tinha saído.
 */
async function deliver(alert, { preferences, now = new Date() } = {}) {
  const prefs = preferences ?? (await loadPreferences(alert.userId));
  const decision = rules.deliveryDecision(prefs, alert.type, now);
  if (decision === 'skip') return null;

  const tokens =
    decision === 'deliver'
      ? (await DeviceToken.findAll({ where: { userId: alert.userId }, attributes: ['token'] })).map(
          (device) => device.token,
        )
      : [];

  let notification;
  try {
    notification = await Notification.create({
      userId: alert.userId,
      matchId: alert.matchId ?? null,
      type: alert.type,
      title: alert.title.slice(0, 140),
      body: alert.body.slice(0, 500),
      data: alert.data ?? {},
      dedupeKey: alert.dedupeKey,
      delivery: decision === 'suppressed' ? 'suppressed' : tokens.length ? 'sent' : 'no_device',
    });
  } catch (error) {
    if (error instanceof UniqueConstraintError) return null;
    throw error;
  }

  if (decision === 'deliver' && tokens.length) {
    const channelId = rules.channelFor(alert.type, prefs);
    try {
      const result = await getPushProvider().send({
        tokens,
        title: notification.title,
        body: notification.body,
        channelId,
        data: {
          notificationId: notification.id,
          type: alert.type,
          ...(alert.matchId ? { matchId: alert.matchId } : {}),
        },
      });
      if (result.invalidTokens.length) {
        await DeviceToken.destroy({ where: { token: { [Op.in]: result.invalidTokens } } });
      }
      if (result.delivered === 0) await notification.update({ delivery: 'failed' });
    } catch (error) {
      logger.warn('push falhou', { error: error.message, type: alert.type });
      await notification.update({ delivery: 'failed' });
    }
  }

  return notification;
}

/** Botão "enviar notificação de teste" das preferências. */
async function sendTest(userId) {
  const notification = await deliver({
    userId,
    type: 'test',
    dedupeKey: `test:${Date.now()}`,
    title: 'StatsPalpite',
    body: 'Notificações funcionando neste aparelho.',
  });
  return presentNotification(notification);
}

/* ------------------------------------------------------------------ */
/* Caixa de notificações                                               */
/* ------------------------------------------------------------------ */

function presentNotification(notification) {
  if (!notification) return null;
  return {
    id: notification.id,
    type: notification.type,
    title: notification.title,
    body: notification.body,
    matchId: notification.matchId,
    data: notification.data,
    delivery: notification.delivery,
    read: notification.readAt !== null,
    createdAt: notification.createdAt,
  };
}

async function listNotifications(userId, { limit = 30, before = null, unread = false } = {}) {
  const where = { userId };
  if (before) where.createdAt = { [Op.lt]: before };
  if (unread) where.readAt = null;
  const [rows, unreadCount] = await Promise.all([
    Notification.findAll({
      where,
      order: [['createdAt', 'DESC']],
      limit: Math.min(Number(limit) || 30, 100),
    }),
    Notification.count({ where: { userId, readAt: null } }),
  ]);
  return { notifications: rows.map(presentNotification), unreadCount };
}

async function markRead(userId, id) {
  const notification = await Notification.findOne({ where: { id, userId } });
  if (!notification) throw AppError.notFound('Notificação não encontrada');
  if (!notification.readAt) await notification.update({ readAt: new Date() });
  return presentNotification(notification);
}

async function markAllRead(userId) {
  const [updated] = await Notification.update(
    { readAt: new Date() },
    { where: { userId, readAt: null } },
  );
  return { updated };
}

/* ------------------------------------------------------------------ */
/* Favoritos (RF38)                                                    */
/* ------------------------------------------------------------------ */

const MATCH_INCLUDE = [
  { model: Team, as: 'homeTeam', attributes: ['id', 'name', 'shortName', 'logoUrl'] },
  { model: Team, as: 'awayTeam', attributes: ['id', 'name', 'shortName', 'logoUrl'] },
  { model: League, as: 'league', attributes: ['id', 'name'] },
];

function presentFavorite(favorite) {
  const match = favorite.match;
  return {
    matchId: favorite.matchId,
    removed: favorite.removedAt !== null,
    updatedAt: favorite.updatedAt,
    match: match
      ? {
          id: match.id,
          kickoffAt: match.kickoffAt,
          status: match.status,
          score: { home: match.homeGoals, away: match.awayGoals },
          league: match.league?.name ?? null,
          homeTeam: match.homeTeam?.name ?? null,
          awayTeam: match.awayTeam?.name ?? null,
          homeCrest: match.homeTeam?.logoUrl ?? null,
          awayCrest: match.awayTeam?.logoUrl ?? null,
        }
      : null,
  };
}

/**
 * Lista os favoritos. Com `since`, devolve o que mudou desde então,
 * incluindo os removidos: é assim que o segundo aparelho sincroniza sem
 * baixar tudo de novo. A resposta traz `syncedAt` para a próxima chamada.
 */
async function listFavorites(userId, { since = null } = {}) {
  const syncedAt = new Date();
  const where = { userId };
  if (since) where.updatedAt = { [Op.gt]: since };
  else where.removedAt = null;
  const rows = await FavoriteMatch.findAll({
    where,
    include: [{ model: Match, as: 'match', include: MATCH_INCLUDE }],
    order: [[{ model: Match, as: 'match' }, 'kickoffAt', 'ASC']],
  });
  return { favorites: rows.map(presentFavorite), syncedAt };
}

async function addFavorite(userId, matchId) {
  const match = await Match.findByPk(matchId, { attributes: ['id'] });
  if (!match) throw AppError.notFound('Partida não encontrada');
  const [favorite, created] = await FavoriteMatch.findOrCreate({
    where: { userId, matchId },
    defaults: { userId, matchId },
  });
  if (!created && favorite.removedAt) {
    // `changed` força o updated_at a andar mesmo que nada mais mude.
    favorite.removedAt = null;
    favorite.changed('updatedAt', true);
    await favorite.save();
  }
  return { matchId, favorite: true, updatedAt: favorite.updatedAt };
}

async function removeFavorite(userId, matchId) {
  const favorite = await FavoriteMatch.findOne({ where: { userId, matchId } });
  if (favorite && !favorite.removedAt) await favorite.update({ removedAt: new Date() });
  return { matchId, favorite: false, updatedAt: favorite?.updatedAt ?? new Date() };
}

async function isFavorite(userId, matchId) {
  const count = await FavoriteMatch.count({ where: { userId, matchId, removedAt: null } });
  return count > 0;
}

/* ------------------------------------------------------------------ */
/* Times observados (RF69)                                             */
/* ------------------------------------------------------------------ */

async function listWatchedTeams(userId) {
  const rows = await WatchedTeam.findAll({
    where: { userId },
    include: [{ model: Team, as: 'team', attributes: ['id', 'name', 'shortName', 'logoUrl'] }],
    order: [[{ model: Team, as: 'team' }, 'name', 'ASC']],
  });
  return {
    teams: rows
      .filter((row) => row.team)
      .map((row) => ({
        id: row.team.id,
        name: row.team.name,
        shortName: row.team.shortName,
        crestUrl: row.team.logoUrl ?? null,
      })),
  };
}

async function watchTeam(userId, teamId) {
  const team = await Team.findByPk(teamId, { attributes: ['id'] });
  if (!team) throw AppError.notFound('Time não encontrado');
  await WatchedTeam.findOrCreate({ where: { userId, teamId }, defaults: { userId, teamId } });
  return { teamId, watching: true };
}

async function unwatchTeam(userId, teamId) {
  await WatchedTeam.destroy({ where: { userId, teamId } });
  return { teamId, watching: false };
}

module.exports = {
  registerDevice,
  unregisterDevice,
  getPreferences,
  updatePreferences,
  setDoNotDisturb,
  loadPreferences,
  deliver,
  sendTest,
  listNotifications,
  markRead,
  markAllRead,
  listFavorites,
  addFavorite,
  removeFavorite,
  isFavorite,
  listWatchedTeams,
  watchTeam,
  unwatchTeam,
};
