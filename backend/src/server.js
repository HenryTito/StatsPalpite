'use strict';

const fs = require('fs');
const https = require('https');
const path = require('path');

const { createApp } = require('./app');
const env = require('./config/env');
const logger = require('./config/logger');
const scheduler = require('./jobs/scheduler');
const liveChannel = require('./realtime/liveChannel');
const { sequelize } = require('./models');

async function start() {
  try {
    await sequelize.authenticate();
    logger.info('banco conectado', { database: env.database.name });
  } catch (error) {
    logger.error('não foi possível conectar ao banco', { error: error.message });
    process.exit(1);
  }

  const app = createApp();
  const server = app.listen(env.port, () => {
    logger.info('API no ar', { port: env.port, env: env.nodeEnv });
  });

  // RF51: canal WebSocket no mesmo servidor HTTP, em /api/v1/live.
  liveChannel.attach(server);
  // RNF07: HTTPS opcional, com o certificado gerado por scripts/generate-cert.sh
  // em desenvolvimento ou um certificado válido no deploy. O HTTP continua no
  // ar para o emulador, que não confia em certificado autoassinado.
  let secureServer = null;
  if (env.http.https.keyFile && env.http.https.certFile) {
    const root = path.resolve(__dirname, '..');
    secureServer = https
      .createServer(
        {
          key: fs.readFileSync(path.resolve(root, env.http.https.keyFile)),
          cert: fs.readFileSync(path.resolve(root, env.http.https.certFile)),
        },
        app,
      )
      .listen(env.http.https.port, () => {
        logger.info('API no ar em HTTPS', { port: env.http.https.port });
      });
  }

  scheduler.start();

  // Encerramento limpo: para de aceitar conexões antes de fechar o pool.
  const shutdown = (signal) => async () => {
    logger.info('encerrando', { signal });
    scheduler.stop();
    liveChannel.close();
    if (secureServer) secureServer.close();
    server.close(async () => {
      await sequelize.close();
      process.exit(0);
    });
  };

  process.on('SIGTERM', shutdown('SIGTERM'));
  process.on('SIGINT', shutdown('SIGINT'));
}

if (require.main === module) {
  start();
}

module.exports = { start };
