'use strict';

const settings = require('../../config/complementares');
const { RedisTtlCache } = require('./RedisTtlCache');

/** Cache compartilhado da API (RNF02). Uma instância por processo. */
let cache = null;

function getSharedCache() {
  if (!cache) cache = new RedisTtlCache({ url: settings.redis.url });
  return cache;
}

/** Usado pelos testes. */
async function resetSharedCache(replacement = null) {
  if (cache && cache !== replacement) await cache.quit();
  cache = replacement;
}

module.exports = { getSharedCache, resetSharedCache };
