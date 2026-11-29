'use strict';

/**
 * Preenche as coordenadas dos estádios sem latitude (RF15, RF49).
 *
 * A sincronização já faz isso no fim; este script serve para rodar sozinho,
 * por exemplo depois de aplicar a migration num banco já sincronizado.
 * Uso: npm run venues:geocode
 */
const { sequelize } = require('../src/models');
const { geocodeMissingVenues } = require('../src/services/venueGeocodingService');

geocodeMissingVenues()
  .then(async (summary) => {
    // eslint-disable-next-line no-console
    console.log(JSON.stringify(summary, null, 2));
    await sequelize.close();
  })
  .catch(async (error) => {
    // eslint-disable-next-line no-console
    console.error('geocodificação falhou:', error);
    await sequelize.close();
    process.exit(1);
  });
