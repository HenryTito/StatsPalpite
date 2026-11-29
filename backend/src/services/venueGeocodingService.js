'use strict';

const { Op } = require('sequelize');

const logger = require('../config/logger');
const { Venue } = require('../models');
const { countryCodeOf } = require('../providers/countryCodes');
const { getJson } = require('../providers/http');

const GEOCODING_URL = 'https://geocoding-api.open-meteo.com/v1/search';

/** Cidades pequenas demais costumam ser bairro homônimo, não a cidade do clube. */
const MIN_POPULATION = 5000;
/** Até quantas palavras do fim do endereço formam o nome da cidade. */
const MAX_WORDS = 4;
const RETRY_MS = 7 * 86400000;

const hasDigit = (token) => /\d/.test(token);
/** Sigla de estado ou fim de código postal: "SP", "RJ", "NH", "AP". */
const isRegionCode = (token) => /^[A-Z]{2,3}$/.test(token);
const startsLikeName = (token) => /^\p{Lu}/u.test(token);

/**
 * Nomes de cidade candidatos, do mais longo para o mais curto.
 *
 * Os endereços do Football-Data terminam em "… Cidade[, UF] CEP":
 *   "Rua Álvaro Chaves 41, Bairro Laranjeiras Rio de Janeiro, RJ 22231-220"
 *   "75 Drayton Park London N5 1BU"
 *   "Avenida Concha Espina, 1 Madrid 28036"
 * Não há separador entre o bairro e a cidade, então devolvemos as últimas
 * 4, 3, 2 e 1 palavras, e a geocodificação fica com a primeira que existir
 * como cidade. Candidatos que começam por palavra minúscula ("de Janeiro")
 * ficam de fora: casariam com lugares errados.
 */
function cityCandidates(address) {
  if (!address) return [];
  const segments = String(address)
    .split(',')
    .map((segment) =>
      segment
        .split(/\s+/)
        .filter((token) => token && token.toLowerCase() !== 'null'),
    );

  // Do último segmento para trás: o primeiro que sobrar depois de tirar CEP e UF.
  let words = [];
  for (let i = segments.length - 1; i >= 0 && !words.length; i -= 1) {
    const tokens = [...segments[i]];
    while (tokens.length && (hasDigit(tokens.at(-1)) || isRegionCode(tokens.at(-1)))) {
      tokens.pop();
    }
    // Número da rua ou "km. 3" no meio do segmento: a cidade vem depois dele.
    const lastNumber = tokens.findLastIndex((token) => hasDigit(token));
    words = tokens.slice(lastNumber + 1).filter((token) => !token.includes('/'));
  }

  const candidates = [];
  for (let size = Math.min(MAX_WORDS, words.length); size >= 1; size -= 1) {
    const slice = words.slice(words.length - size);
    if (!startsLikeName(slice[0])) continue;
    candidates.push(slice.join(' '));
  }
  return candidates;
}

/** Primeiro resultado que é uma cidade de verdade, no país esperado. */
function pickPlace(results, countryCode) {
  return (
    (results ?? []).find(
      (place) =>
        (!countryCode || place.country_code === countryCode) &&
        String(place.feature_code ?? '').startsWith('PPL') &&
        place.feature_code !== 'PPLX' &&
        (place.population ?? 0) >= MIN_POPULATION,
    ) ?? null
  );
}

async function searchPlace(name, countryCode, { fetchJson = getJson } = {}) {
  const url = new URL(GEOCODING_URL);
  url.searchParams.set('name', name);
  url.searchParams.set('count', '10');
  url.searchParams.set('language', 'pt');
  url.searchParams.set('format', 'json');
  if (countryCode) url.searchParams.set('countryCode', countryCode);
  const body = await fetchJson(url.toString(), { provider: 'open-meteo-geocoding' });
  return pickPlace(body?.results, countryCode);
}

/**
 * Coordenadas a partir do endereço. Tenta do candidato mais longo ao mais
 * curto e memoriza por cidade dentro da mesma execução: vários clubes de
 * Londres, Madri ou São Paulo custam uma consulta só.
 */
async function geocodeAddress(address, countryCode, { memo = new Map(), fetchJson } = {}) {
  for (const candidate of cityCandidates(address)) {
    const memoKey = `${countryCode ?? '*'}:${candidate.toLowerCase()}`;
    if (!memo.has(memoKey)) {
      memo.set(memoKey, await searchPlace(candidate, countryCode, { fetchJson }));
    }
    const place = memo.get(memoKey);
    if (place) {
      return { city: place.name, latitude: place.latitude, longitude: place.longitude };
    }
  }
  return null;
}

/**
 * Preenche as coordenadas dos estádios que ainda não têm (RF15, RF49).
 *
 * Roda depois da sincronização e por script. Uma falha de rede num estádio
 * não derruba os outros; o estádio fica para a próxima rodada. Quem já tem
 * coordenada (a fonte local, ou uma correção manual) nunca é sobrescrito.
 */
async function geocodeMissingVenues({ limit = 200, fetchJson } = {}) {
  const venues = await Venue.findAll({
    where: {
      latitude: null,
      address: { [Op.ne]: null },
      // Endereço que já falhou só volta a ser tentado depois de uma semana.
      [Op.or]: [{ geocodedAt: null }, { geocodedAt: { [Op.lt]: new Date(Date.now() - RETRY_MS) } }],
    },
    limit,
  });

  const memo = new Map();
  let geocoded = 0;
  let failed = 0;
  for (const venue of venues) {
    try {
      const found = await geocodeAddress(venue.address, venue.countryCode, { memo, fetchJson });
      if (found) {
        await venue.update({
          city: venue.city ?? found.city,
          latitude: found.latitude,
          longitude: found.longitude,
          geocodedAt: new Date(),
        });
        geocoded += 1;
      } else {
        // Marca a tentativa para não reconsultar um endereço sem solução a cada sync.
        await venue.update({ geocodedAt: new Date() });
        failed += 1;
      }
    } catch (error) {
      failed += 1;
      logger.warn('geocodificação do estádio falhou', { venue: venue.name, error: error.message });
    }
  }

  logger.info('geocodificação de estádios', { pending: venues.length, geocoded, failed });
  return { pending: venues.length, geocoded, failed };
}

module.exports = {
  cityCandidates,
  countryCodeOf,
  pickPlace,
  geocodeAddress,
  geocodeMissingVenues,
};
