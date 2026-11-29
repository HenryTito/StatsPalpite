'use strict';

const WeatherProvider = require('./WeatherProvider');
const { MemoryTtlCache } = require('../cache/TtlCache');
const { getJson } = require('../http');

const BASE_URL = 'https://api.open-meteo.com/v1/forecast';

/** A previsão horária do Open-Meteo vai até 16 dias à frente. */
const MAX_DAYS_AHEAD = 16;
/** E o mesmo endpoint guarda até 92 dias para trás. */
const MAX_DAYS_BEHIND = 92;
const DAY_MS = 86400000;

/**
 * Códigos WMO de tempo presente, como o Open-Meteo devolve em `weather_code`.
 * https://open-meteo.com/en/docs (seção "WMO Weather interpretation codes").
 */
const WMO_CONDITIONS = [
  [[0], 'Céu limpo'],
  [[1], 'Predominantemente limpo'],
  [[2], 'Parcialmente nublado'],
  [[3], 'Nublado'],
  [[45, 48], 'Neblina'],
  [[51, 53, 55, 56, 57], 'Garoa'],
  [[61, 66, 80], 'Chuva fraca'],
  [[63, 81], 'Chuva moderada'],
  [[65, 67, 82], 'Chuva forte'],
  [[71, 73, 75, 77, 85, 86], 'Neve'],
  [[95, 96, 99], 'Trovoada'],
];

function conditionOf(code) {
  const match = WMO_CONDITIONS.find(([codes]) => codes.includes(code));
  return match ? match[1] : 'Desconhecido';
}

/**
 * Previsão do tempo pelo Open-Meteo (RF15): API pública, sem chave, com
 * previsão horária. É a fonte padrão quando não há chave do OpenWeatherMap.
 *
 * Fora da janela que a API cobre (mais de 16 dias à frente ou de 92 para
 * trás) devolve null em vez de inventar: o detalhe mostra "sem previsão" e o
 * fator clima da confiança fica neutro.
 */
class OpenMeteoWeatherProvider extends WeatherProvider {
  constructor({ cache = new MemoryTtlCache(), ttlSeconds = 1800, now = () => new Date() } = {}) {
    super();
    this.cache = cache;
    this.ttlSeconds = ttlSeconds;
    this.now = now;
  }

  get name() {
    return 'open-meteo';
  }

  async fetchForecast({ latitude, longitude, at }) {
    if (latitude === null || latitude === undefined) return null;
    if (longitude === null || longitude === undefined) return null;

    const moment = at instanceof Date ? at : new Date(at);
    if (Number.isNaN(moment.getTime())) return null;

    const diff = moment.getTime() - this.now().getTime();
    if (diff > MAX_DAYS_AHEAD * DAY_MS || diff < -MAX_DAYS_BEHIND * DAY_MS) return null;

    const lat = Number(latitude).toFixed(3);
    const lon = Number(longitude).toFixed(3);
    const day = moment.toISOString().slice(0, 10);
    const key = `open-meteo:${lat}:${lon}:${day}`;

    let hourly = await this.cache.get(key);
    if (!hourly) {
      const url = new URL(BASE_URL);
      url.searchParams.set('latitude', lat);
      url.searchParams.set('longitude', lon);
      url.searchParams.set(
        'hourly',
        'temperature_2m,apparent_temperature,relative_humidity_2m,precipitation,wind_speed_10m,weather_code',
      );
      url.searchParams.set('timezone', 'UTC');
      url.searchParams.set('start_date', day);
      url.searchParams.set('end_date', day);
      url.searchParams.set('wind_speed_unit', 'kmh');

      const body = await getJson(url.toString(), { provider: this.name });
      hourly = body?.hourly ?? null;
      if (!hourly?.time?.length) return null;
      await this.cache.set(key, hourly, this.ttlSeconds);
    }

    return pickHour(hourly, moment);
  }
}

/** A hora da previsão mais próxima do apito. */
function pickHour(hourly, moment) {
  const target = moment.getTime();
  let index = 0;
  let best = Infinity;
  hourly.time.forEach((time, i) => {
    // Com timezone=UTC as horas vêm sem sufixo: "2026-11-30T19:00".
    const distance = Math.abs(new Date(`${time}Z`).getTime() - target);
    if (distance < best) {
      best = distance;
      index = i;
    }
  });

  const value = (field) => {
    const raw = hourly[field]?.[index];
    return raw === undefined || raw === null ? null : Number(raw);
  };
  const round = (number) => (number === null ? null : Math.round(number));

  return {
    temperatureC: round(value('temperature_2m')),
    feelsLikeC: round(value('apparent_temperature')),
    condition: conditionOf(value('weather_code')),
    humidity: round(value('relative_humidity_2m')),
    windKph: round(value('wind_speed_10m')),
    precipitationMm: value('precipitation') ?? 0,
    observedFor: new Date(`${hourly.time[index]}Z`).toISOString(),
  };
}

module.exports = OpenMeteoWeatherProvider;
module.exports.conditionOf = conditionOf;
module.exports.pickHour = pickHour;
