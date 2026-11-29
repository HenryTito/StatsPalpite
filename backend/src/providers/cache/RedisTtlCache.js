'use strict';

const { TtlCache, MemoryTtlCache } = require('./TtlCache');
const logger = require('../../config/logger');

/**
 * Cache do RNF02 em Redis, com queda para memória.
 *
 * O Redis é um acelerador, não uma dependência: se ele não estiver no ar ou
 * cair no meio do caminho, cada operação passa para o cache em memória e a API
 * segue respondendo, só que sem compartilhar o cache entre instâncias. Uma API
 * que derruba todas as rotas porque o cache caiu troca uma lentidão por uma
 * queda.
 *
 * Os valores vão como JSON. Sem fila offline: comando com o Redis fora falha
 * na hora, em vez de esperar a reconexão e segurar a requisição.
 */
class RedisTtlCache extends TtlCache {
  /**
   * @param {{ url?: string, client?: object, prefix?: string }} options
   *   `client` permite injetar um dublê nos testes.
   */
  constructor({ url = '', client = null, prefix = 'sp:' } = {}) {
    super();
    this.prefix = prefix;
    this.memory = new MemoryTtlCache();
    this.warned = false;
    this.client = client;

    if (!this.client && url) {
      // eslint-disable-next-line global-require
      const Redis = require('ioredis');
      this.client = new Redis(url, {
        lazyConnect: true,
        enableOfflineQueue: false,
        maxRetriesPerRequest: 0,
        connectTimeout: 1000,
        // Tenta reconectar a cada 10 s, para sempre: o Redis pode subir depois da API.
        retryStrategy: () => 10000,
      });
      this.client.on('error', (error) => this.warn(error));
      this.client.connect().catch((error) => this.warn(error));
    }
  }

  warn(error) {
    if (this.warned) return;
    this.warned = true;
    logger.warn('Redis indisponível; cache em memória', { error: error?.message });
  }

  /** 'redis' quando o Redis responde; 'memory' quando a API está no fallback. */
  get mode() {
    return this.client && this.client.status === 'ready' ? 'redis' : 'memory';
  }

  async withFallback(redisOperation, memoryOperation) {
    if (this.mode !== 'redis') return memoryOperation();
    try {
      const result = await redisOperation();
      this.warned = false;
      return result;
    } catch (error) {
      this.warn(error);
      return memoryOperation();
    }
  }

  async get(key) {
    return this.withFallback(
      async () => {
        const raw = await this.client.get(this.prefix + key);
        return raw === null ? undefined : JSON.parse(raw);
      },
      () => this.memory.get(key),
    );
  }

  async set(key, value, ttlSeconds) {
    return this.withFallback(
      async () => {
        await this.client.set(
          this.prefix + key,
          JSON.stringify(value),
          'EX',
          Math.max(1, ttlSeconds),
        );
        return value;
      },
      () => this.memory.set(key, value, ttlSeconds),
    );
  }

  async delete(key) {
    await this.memory.delete(key);
    return this.withFallback(
      () => this.client.del(this.prefix + key),
      () => undefined,
    );
  }

  async clear() {
    await this.memory.clear();
    return this.withFallback(
      async () => {
        // SCAN em vez de KEYS: não trava o Redis com milhões de chaves.
        let cursor = '0';
        do {
          // eslint-disable-next-line no-await-in-loop
          const [next, keys] = await this.client.scan(
            cursor,
            'MATCH',
            `${this.prefix}*`,
            'COUNT',
            200,
          );
          // eslint-disable-next-line no-await-in-loop
          if (keys.length) await this.client.del(...keys);
          cursor = next;
        } while (cursor !== '0');
      },
      () => undefined,
    );
  }

  async quit() {
    if (!this.client) return;
    // quit() espera a conexão ficar pronta; sem Redis no ar ela nunca fica,
    // e o processo não encerra. disconnect() corta na hora e para a reconexão.
    if (this.client.status === 'ready' && typeof this.client.quit === 'function') {
      await this.client.quit().catch(() => {});
    } else if (typeof this.client.disconnect === 'function') {
      this.client.disconnect();
    }
  }
}

module.exports = { RedisTtlCache };
