'use strict';

const logger = require('../../config/logger');

/**
 * Provedor de push sem envio: registra o que sairia. Usado sem credencial do
 * Firebase e nos testes, onde guarda as mensagens para conferência.
 */
class LogPushProvider {
  constructor() {
    this.sent = [];
  }

  get name() {
    return 'log';
  }

  async send({ tokens, title, body, data = {}, channelId }) {
    this.sent.push({ tokens, title, body, data, channelId });
    logger.debug('push (sem FCM)', { tokens: tokens.length, title, channelId });
    return { delivered: tokens.length, invalidTokens: [] };
  }
}

module.exports = LogPushProvider;
