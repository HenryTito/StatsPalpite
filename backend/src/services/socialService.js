'use strict';

const { Op, fn, col, literal } = require('sequelize');

const {
  User,
  Follow,
  Prediction,
  PredictionLike,
  PredictionReaction,
  Match,
} = require('../models');
const AppError = require('../utils/AppError');
const audioService = require('./audioService');
const predictionService = require('./predictionService');
const { publicJustification } = require('./moderationService');

/**
 * Camada social (RF13, RF46, RF65, RF72).
 *
 * O feed é montado por CONSULTA no momento da leitura — "sem fan-out", como
 * diz a planilha. Fan-out na escrita (copiar cada palpite para a caixa de
 * cada seguidor) só compensa com milhões de seguidores; aqui custaria uma
 * tabela a mais e uma escrita por seguidor sem ganho nenhum.
 */

const FEED_LIMIT = 50;

/** Palpite visto por outra pessoa: sem dado da conta, com os contadores. */
function presentPublic(prediction, counters) {
  return {
    ...predictionService.present(prediction),
    // RF85: justificativa oculta pela moderação não sai para outras pessoas.
    justification: publicJustification(prediction),
    moderated: ['hidden', 'removed'].includes(prediction.moderationStatus),
    user: prediction.user ? { id: prediction.user.id, username: prediction.user.username } : null,
    social: counters.get(prediction.id) ?? {
      likes: 0,
      likedByMe: false,
      reactions: {},
      myReactions: [],
    },
  };
}

async function findUser(userId) {
  const user = await User.findByPk(userId, { attributes: ['id', 'username', 'points'] });
  if (!user) throw AppError.notFound('Usuário não encontrado');
  return user;
}

/** RF13: seguir. Idempotente — seguir quem já segue não é erro. */
async function follow(followerId, followeeId) {
  if (followerId === followeeId) {
    throw AppError.unprocessable('Você não pode seguir a si mesmo', { code: 'FOLLOW_SELF' });
  }
  await findUser(followeeId);
  await Follow.findOrCreate({ where: { followerId, followeeId } });
  return { following: true };
}

async function unfollow(followerId, followeeId) {
  await Follow.destroy({ where: { followerId, followeeId } });
  return { following: false };
}

/** Perfil público com os números de seguir. */
async function getProfile(viewerId, userId) {
  const user = await findUser(userId);
  const [followers, following, isFollowing, settled, won] = await Promise.all([
    Follow.count({ where: { followeeId: userId } }),
    Follow.count({ where: { followerId: userId } }),
    viewerId ? Follow.count({ where: { followerId: viewerId, followeeId: userId } }) : 0,
    Prediction.count({ where: { userId, status: { [Op.in]: ['won', 'lost'] } } }),
    Prediction.count({ where: { userId, status: 'won' } }),
  ]);

  return {
    id: user.id,
    username: user.username,
    points: user.points,
    followers,
    following,
    isFollowing: Boolean(isFollowing),
    isMe: viewerId === userId,
    settled,
    hitRate: settled ? Math.round((won / settled) * 1000) / 10 : null,
  };
}

/** Busca de usuários para seguir, por prefixo do nome (sem acento não importa aqui). */
async function searchUsers(viewerId, q) {
  const users = await User.findAll({
    attributes: ['id', 'username', 'points'],
    where: { username: { [Op.iLike]: `${q.replace(/[%_]/g, '')}%` } },
    order: [['points', 'DESC']],
    limit: 20,
  });
  const followed = viewerId
    ? new Set(
        (
          await Follow.findAll({
            attributes: ['followeeId'],
            where: { followerId: viewerId, followeeId: { [Op.in]: users.map((user) => user.id) } },
          })
        ).map((row) => row.followeeId),
      )
    : new Set();

  return users.map((user) => ({
    id: user.id,
    username: user.username,
    points: user.points,
    isFollowing: followed.has(user.id),
    isMe: user.id === viewerId,
  }));
}

async function followingIds(userId) {
  const rows = await Follow.findAll({ attributes: ['followeeId'], where: { followerId: userId } });
  return rows.map((row) => row.followeeId);
}

const PUBLIC_INCLUDES = [
  { model: Match, as: 'match', include: predictionService.MATCH_INCLUDES },
  { model: User, as: 'user', attributes: ['id', 'username'] },
];

/** RF13: feed com os palpites recentes de quem o usuário segue. */
async function getFeed(userId, { limit = FEED_LIMIT, before = null } = {}) {
  const ids = await followingIds(userId);
  if (!ids.length) return { following: 0, items: [] };

  const where = { userId: { [Op.in]: ids }, status: { [Op.ne]: 'cancelled' } };
  if (before) where.createdAt = { [Op.lt]: before };

  const predictions = await Prediction.findAll({
    where,
    include: PUBLIC_INCLUDES,
    order: [['createdAt', 'DESC']],
    limit: Math.min(Number(limit) || FEED_LIMIT, 100),
  });

  const counters = await predictionService.socialCounters(
    predictions.map((prediction) => prediction.id),
    userId,
  );
  // RF50: quem gravou áudio no palpite aparece com o botão de ouvir.
  const items = await audioService.decorate(predictions.map((p) => presentPublic(p, counters)));
  return { following: ids.length, items };
}

/** RF72: modo espectador — o que cada pessoa seguida palpitou nesta partida. */
async function getFollowingPredictionsForMatch(userId, matchId) {
  const ids = await followingIds(userId);
  if (!ids.length) return { following: 0, items: [] };

  const predictions = await Prediction.findAll({
    where: { matchId, userId: { [Op.in]: ids }, status: { [Op.ne]: 'cancelled' } },
    include: PUBLIC_INCLUDES,
    order: [['createdAt', 'DESC']],
  });
  const counters = await predictionService.socialCounters(
    predictions.map((prediction) => prediction.id),
    userId,
  );
  const items = await audioService.decorate(predictions.map((p) => presentPublic(p, counters)));
  return { following: ids.length, items };
}

async function findVisiblePrediction(predictionId) {
  const prediction = await Prediction.findByPk(predictionId, {
    attributes: ['id', 'userId', 'status'],
  });
  if (!prediction || prediction.status === 'cancelled') {
    throw AppError.notFound('Palpite não encontrado');
  }
  return prediction;
}

/** RF46: curtir. Idempotente; curtir o próprio palpite não conta. */
async function like(userId, predictionId) {
  const prediction = await findVisiblePrediction(predictionId);
  if (prediction.userId === userId) {
    throw AppError.unprocessable('Não dá para curtir o próprio palpite', { code: 'LIKE_SELF' });
  }
  await PredictionLike.findOrCreate({ where: { userId, predictionId } });
  return (await predictionService.socialCounters([predictionId], userId)).get(predictionId);
}

async function unlike(userId, predictionId) {
  await PredictionLike.destroy({ where: { userId, predictionId } });
  return (await predictionService.socialCounters([predictionId], userId)).get(predictionId);
}

/** RF65: alterna uma reação. Mandar o mesmo emoji de novo remove. */
async function toggleReaction(userId, predictionId, emoji) {
  if (!PredictionReaction.REACTIONS.includes(emoji)) {
    throw AppError.unprocessable('Reação não permitida', {
      code: 'REACTION_NOT_ALLOWED',
      details: { allowed: PredictionReaction.REACTIONS },
    });
  }
  await findVisiblePrediction(predictionId);

  const removed = await PredictionReaction.destroy({ where: { userId, predictionId, emoji } });
  if (!removed) await PredictionReaction.create({ userId, predictionId, emoji });

  return (await predictionService.socialCounters([predictionId], userId)).get(predictionId);
}

/**
 * RF46: destaque da rodada — o palpite certeiro mais curtido dos últimos 7
 * dias. Desempate pelos pontos ganhos, depois pelo mais recente.
 */
async function getRoundHighlight(viewerId = null, { days = 7 } = {}) {
  const since = new Date();
  since.setUTCDate(since.getUTCDate() - days);

  const [best] = await Prediction.findAll({
    attributes: {
      include: [[fn('COUNT', col('likes.prediction_id')), 'likeCount']],
    },
    where: { status: 'won', settledAt: { [Op.gte]: since } },
    include: [{ model: PredictionLike, as: 'likes', attributes: [], required: false }],
    group: ['Prediction.id'],
    order: [
      [literal('"likeCount"'), 'DESC'],
      ['pointsAwarded', 'DESC'],
      ['settledAt', 'DESC'],
    ],
    limit: 1,
    subQuery: false,
  });

  if (!best) return { highlight: null };

  const full = await Prediction.findByPk(best.id, { include: PUBLIC_INCLUDES });
  const counters = await predictionService.socialCounters([best.id], viewerId);
  return { highlight: presentPublic(full, counters) };
}

module.exports = {
  follow,
  unfollow,
  getProfile,
  searchUsers,
  getFeed,
  getFollowingPredictionsForMatch,
  like,
  unlike,
  toggleReaction,
  getRoundHighlight,
  REACTIONS: PredictionReaction.REACTIONS,
};
