'use strict';

const env = require('../../config/env');
const logger = require('../../config/logger');
const LogPushProvider = require('./LogPushProvider');

let provider = null;

/**
 * Provedor de push da API: FCM quando há conta de serviço configurada,
 * registrador quando não há (e sempre em teste).
 */
function getPushProvider() {
  if (provider) return provider;
  const serviceAccountPath = env.push.firebaseServiceAccount;
  if (serviceAccountPath) {
    try {
      // eslint-disable-next-line global-require
      const FcmPushProvider = require('./FcmPushProvider');
      provider = new FcmPushProvider({ serviceAccountPath });
      logger.info('push pelo FCM habilitado');
      return provider;
    } catch (error) {
      logger.warn('FCM indisponível, alertas ficam só na caixa', { error: error.message });
    }
  }
  provider = new LogPushProvider();
  return provider;
}

/** Troca o provedor (testes). */
function setPushProvider(next) {
  provider = next;
}

module.exports = { getPushProvider, setPushProvider };
