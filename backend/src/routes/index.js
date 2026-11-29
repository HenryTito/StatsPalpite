'use strict';

const { Router } = require('express');

const authController = require('../controllers/authController');
const digestController = require('../controllers/digestController');
const matchController = require('../controllers/matchController');
const predictionController = require('../controllers/predictionController');
const rankingController = require('../controllers/rankingController');
const searchController = require('../controllers/searchController');
const socialController = require('../controllers/socialController');
const statsController = require('../controllers/statsController');
const systemController = require('../controllers/systemController');
const { authenticate, optionalAuthenticate, requireRole } = require('../middlewares/authenticate');
const { audit } = require('../middlewares/auditLog');
const { createAuthLimiter } = require('../middlewares/rateLimiters');
const { validate } = require('../middlewares/validate');
const { cacheResponse } = require('../middlewares/responseCache');
// Sprint 3 — admin/personalização
const adminRoutes = require('./admin');
const personalizationRoutes = require('./personalization');

const router = Router();

// Sprint 3 — notificações, favoritos e times observados (Motor 6)
router.use(require('./notifications'));

// Limite estreito nas rotas de credencial; desligado em teste.
const authLimiter = createAuthLimiter();

// Saúde e operação
router.get('/health', systemController.health);

// Sprint 3 — admin/personalização. Antes das rotas com :id, para que
// /predictions/me/export.csv não caia num parâmetro.
router.use(personalizationRoutes);
router.use(adminRoutes);

// Autenticação — RF01, RF02, RF31, RF34, RF76
router.post(
  '/auth/register',
  authLimiter,
  validate({ body: authController.schemas.register }),
  audit('auth.register'),
  authController.register,
);
router.post(
  '/auth/login',
  authLimiter,
  validate({ body: authController.schemas.login }),
  audit('auth.login'),
  authController.login,
);
router.post(
  '/auth/refresh',
  validate({ body: authController.schemas.refresh }),
  authController.refresh,
);
router.post(
  '/auth/logout',
  validate({ body: authController.schemas.refresh }),
  audit('auth.logout'),
  authController.logout,
);
router.post(
  '/auth/forgot-password',
  authLimiter,
  validate({ body: authController.schemas.forgotPassword }),
  audit('auth.forgot_password'),
  authController.forgotPassword,
);
router.post(
  '/auth/reset-password',
  authLimiter,
  validate({ body: authController.schemas.resetPassword }),
  audit('auth.reset_password'),
  authController.resetPassword,
);
router.get(
  '/auth/username-available',
  validate({ query: authController.schemas.usernameQuery }),
  authController.checkUsername,
);
router.get('/auth/me', authenticate, authController.me);

// Partidas — RF03, RF04, RF06, RF16, RF48
router.get(
  '/matches',
  validate({ query: matchController.schemas.list }),
  cacheResponse({ ttlSeconds: 30, prefix: 'matches' }),
  matchController.list,
);
router.get(
  '/matches/:id',
  validate({ params: matchController.schemas.detail }),
  audit('match.view_statistics', (req) => `match:${req.params.id}`),
  matchController.detail,
);
const matchById = validate({ params: matchController.schemas.detail });
router.get(
  '/matches/:id/analysis',
  matchById,
  validate({ query: matchController.schemas.analysis }),
  matchController.analysis,
);
router.get('/matches/:id/timeline', matchById, matchController.timeline);
router.get(
  '/matches/:id/lineups',
  matchById,
  validate({ query: matchController.schemas.lineups }),
  matchController.lineups,
);
router.get('/matches/:id/goal-intervals', matchById, matchController.goalIntervals);
router.get(
  '/matches/:id/following-predictions',
  authenticate,
  matchById,
  matchController.followingPredictions,
);
router.get(
  '/compare',
  validate({ query: matchController.schemas.compare }),
  matchController.compare,
);

// Busca — RF27, RF56, RF49
router.get(
  '/search',
  validate({ query: searchController.schemas.global }),
  searchController.global,
);
router.get(
  '/search/players',
  validate({ query: searchController.schemas.players }),
  searchController.players,
);
router.get('/venues', searchController.venues);
router.get('/leagues', searchController.leagues);

// Palpites — RF08, RF09, RF11, RF30, RF35, RF41, RF47, RF55
const predictionById = validate({ params: predictionController.schemas.byId });
router.post(
  '/predictions',
  authenticate,
  validate({ body: predictionController.schemas.create }),
  audit('prediction.create'),
  predictionController.create,
);
router.post(
  '/predictions/batch',
  authenticate,
  validate({ body: predictionController.schemas.batch }),
  audit('prediction.create_batch'),
  predictionController.createBatch,
);
router.get(
  '/predictions/me',
  authenticate,
  validate({ query: predictionController.schemas.list }),
  predictionController.list,
);
router.get('/predictions/budget', authenticate, predictionController.budget);
router.get('/predictions/highlight', optionalAuthenticate, predictionController.highlight);
router.post(
  '/predictions/:id/cancel',
  authenticate,
  predictionById,
  audit('prediction.cancel'),
  predictionController.cancel,
);
router.get('/predictions/:id/replay', authenticate, predictionById, predictionController.replay);

// Social — RF13, RF46, RF65, RF72
// RF25: curtidas, reações e deixar de seguir também entram na auditoria.
router.post(
  '/predictions/:id/like',
  authenticate,
  predictionById,
  audit('social.like', (req) => `prediction:${req.params.id}`),
  predictionController.like,
);
router.delete(
  '/predictions/:id/like',
  authenticate,
  predictionById,
  audit('social.unlike', (req) => `prediction:${req.params.id}`),
  predictionController.unlike,
);
router.post(
  '/predictions/:id/reactions',
  authenticate,
  predictionById,
  validate({ body: predictionController.schemas.reaction }),
  audit('social.react', (req) => `prediction:${req.params.id}`),
  predictionController.react,
);
router.get(
  '/users/search',
  authenticate,
  validate({ query: socialController.schemas.search }),
  socialController.search,
);
const userById = validate({ params: socialController.schemas.byId });
router.get('/users/:id', authenticate, userById, socialController.profile);
router.post(
  '/users/:id/follow',
  authenticate,
  userById,
  audit('social.follow'),
  socialController.follow,
);
router.delete(
  '/users/:id/follow',
  authenticate,
  userById,
  audit('social.unfollow', (req) => `user:${req.params.id}`),
  socialController.unfollow,
);
router.get(
  '/feed',
  authenticate,
  validate({ query: socialController.schemas.feed }),
  socialController.feed,
);

// Estatísticas e análise — RF12, RF39, RF42, RF63, RF66, RF74
router.get(
  '/stats/me/performance',
  authenticate,
  validate({ query: statsController.schemas.performance }),
  statsController.performance,
);
router.get('/stats/me/accuracy', authenticate, statsController.accuracy);
router.get('/stats/me/forecast', authenticate, statsController.forecast);
router.get(
  '/stats/community',
  cacheResponse({ ttlSeconds: 60, prefix: 'community' }),
  statsController.community,
);
router.get(
  '/stats/leagues/compare',
  validate({ query: statsController.schemas.leagues }),
  statsController.compareLeagues,
);
router.get('/tips/today', cacheResponse({ ttlSeconds: 300, prefix: 'tip' }), statsController.tip);

// Ranking — RF10, RF71, RF80
router.get(
  '/ranking',
  validate({ query: rankingController.schemas.list }),
  cacheResponse({ ttlSeconds: 30, prefix: 'ranking' }),
  rankingController.list,
);
router.get('/ranking/me', authenticate, rankingController.myPosition);
router.get(
  '/ranking/me/changes',
  authenticate,
  validate({ query: rankingController.schemas.changes }),
  rankingController.myChanges,
);
router.get(
  '/ranking/me/history',
  authenticate,
  validate({ query: rankingController.schemas.history }),
  rankingController.myHistory,
);

// Resumos — RF53, RF77
router.get(
  '/digest/daily',
  optionalAuthenticate,
  validate({ query: digestController.schemas.daily }),
  digestController.daily,
);
router.get(
  '/digest/previous-round',
  validate({ query: digestController.schemas.bulletin }),
  digestController.bulletin,
);

// Operação restrita a administradores
router.post(
  '/admin/sync',
  authenticate,
  requireRole('admin'),
  validate({ query: systemController.syncQuerySchema }),
  audit('admin.sync'),
  systemController.sync,
);
router.post(
  '/admin/settle',
  authenticate,
  requireRole('admin'),
  audit('admin.settle'),
  systemController.settle,
);
router.post(
  '/admin/ranking/snapshot',
  authenticate,
  requireRole('admin'),
  audit('admin.ranking_snapshot'),
  systemController.snapshotRanking,
);

// Sprint 3 — offline/gamificação
router.use(require('./gamification'));
router.use(require('./sync'));
// Sprint 3 — complementares (RF23, RF40, RF50, RF51)
router.use(require('./groups'));
router.use(require('./audio'));
router.use(require('./reports'));
router.use(require('./live'));

module.exports = router;
