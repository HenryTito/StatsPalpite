'use strict';

const path = require('path');

const logger = require('../../config/logger');

const APP_NAME = 'statspalpite-push';

/** Erros do FCM que significam "este token não existe mais". */
const INVALID_TOKEN_CODES = new Set([
  'messaging/registration-token-not-registered',
  'messaging/invalid-registration-token',
  'messaging/invalid-argument',
]);

/**
 * Push pelo Firebase Cloud Messaging (B067), com a conta de serviço do
 * projeto. Manda para vários aparelhos de uma vez e devolve os tokens que o
 * FCM recusou como inválidos, para o serviço apagá-los.
 */
class FcmPushProvider {
  constructor({ serviceAccountPath }) {
    // Carregado só aqui: sem credencial, ninguém paga o custo do SDK.
    // eslint-disable-next-line global-require
    const { initializeApp, getApps, cert } = require('firebase-admin/app');
    // eslint-disable-next-line global-require
    const { getMessaging } = require('firebase-admin/messaging');
    const resolved = path.resolve(__dirname, '..', '..', '..', serviceAccountPath);
    // eslint-disable-next-line global-require
    const credentials = require(resolved);
    this.app =
      getApps().find((app) => app.name === APP_NAME) ??
      initializeApp({ credential: cert(credentials) }, APP_NAME);
    this.messaging = getMessaging(this.app);
  }

  get name() {
    return 'fcm';
  }

  async send({ tokens, title, body, data = {}, channelId }) {
    if (!tokens.length) return { delivered: 0, invalidTokens: [] };

    // O FCM só aceita string nos valores de data.
    const stringData = Object.fromEntries(
      Object.entries(data).map(([key, value]) => [
        key,
        typeof value === 'string' ? value : JSON.stringify(value),
      ]),
    );

    const response = await this.messaging.sendEachForMulticast({
      tokens,
      notification: { title, body },
      data: stringData,
      android: {
        priority: 'high',
        notification: { channelId, sound: 'default' },
      },
    });

    const invalidTokens = [];
    response.responses.forEach((result, index) => {
      if (!result.success && INVALID_TOKEN_CODES.has(result.error?.code)) {
        invalidTokens.push(tokens[index]);
      } else if (!result.success) {
        logger.warn('FCM recusou um envio', { code: result.error?.code });
      }
    });

    return { delivered: response.successCount, invalidTokens };
  }
}

module.exports = FcmPushProvider;
module.exports.INVALID_TOKEN_CODES = INVALID_TOKEN_CODES;
