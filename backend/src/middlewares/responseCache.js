'use strict';

const settings = require('../config/complementares');
const { getSharedCache } = require('../providers/cache/shared');

/**
 * Cache de resposta para rotas públicas e iguais para todo mundo (RNF02).
 *
 * Só serve rota cujo corpo não depende de quem pede: ranking global, lista de
 * partidas, estatística da comunidade, dica do dia. A chave é a URL completa,
 * com a query, então "página 2" e "fuso -180" não se misturam.
 *
 * O TTL é curto de propósito: o ranking muda a cada apuração, e meio minuto de
 * atraso é aceitável onde uma consulta pesada a cada toque não seria.
 */
function cacheResponse({ ttlSeconds, prefix }) {
  return async (req, res, next) => {
    if (req.method !== 'GET' || !settings.responseCache) return next();
    const key = `http:${prefix}:${req.originalUrl}`;
    const cache = getSharedCache();

    try {
      const hit = await cache.get(key);
      if (hit !== undefined) {
        res.set('X-Cache', 'HIT');
        return res.status(hit.status).json(hit.body);
      }
    } catch {
      // Cache com defeito nunca derruba a rota: segue para o handler.
    }

    const originalJson = res.json.bind(res);
    res.json = (body) => {
      if (res.statusCode === 200) {
        cache.set(key, { status: 200, body }, ttlSeconds).catch(() => {});
      }
      res.set('X-Cache', 'MISS');
      return originalJson(body);
    };
    return next();
  };
}

module.exports = { cacheResponse };
