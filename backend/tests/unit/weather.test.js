'use strict';

const OpenMeteoWeatherProvider = require('../../src/providers/weather/OpenMeteoWeatherProvider');
const { conditionOf } = require('../../src/providers/weather/OpenMeteoWeatherProvider');
const {
  cityCandidates,
  countryCodeOf,
  pickPlace,
  geocodeAddress,
} = require('../../src/services/venueGeocodingService');
const { venueKeyOf } = require('../../src/providers/football/FootballDataProvider');

const NOW = new Date('2026-11-29T12:00:00Z');

/** Resposta no formato do Open-Meteo para um dia, hora a hora. */
function hourlyFor(day) {
  const time = Array.from({ length: 24 }, (_, h) => `${day}T${String(h).padStart(2, '0')}:00`);
  return {
    hourly: {
      time,
      temperature_2m: time.map((_, h) => 15 + h * 0.5),
      apparent_temperature: time.map((_, h) => 14 + h * 0.5),
      relative_humidity_2m: time.map(() => 80),
      precipitation: time.map((_, h) => (h === 20 ? 6.2 : 0)),
      wind_speed_10m: time.map(() => 12.4),
      weather_code: time.map((_, h) => (h === 20 ? 65 : 2)),
    },
  };
}

function mockFetch(body) {
  const calls = [];
  global.fetch = jest.fn(async (url) => {
    calls.push(String(url));
    return { ok: true, status: 200, json: async () => body };
  });
  return calls;
}

afterEach(() => {
  delete global.fetch;
});

describe('OpenMeteoWeatherProvider (RF15)', () => {
  it('escolhe a hora mais próxima do apito e traduz o código WMO', async () => {
    const calls = mockFetch(hourlyFor('2026-12-01'));
    const provider = new OpenMeteoWeatherProvider({ now: () => NOW });

    const forecast = await provider.fetchForecast({
      latitude: -23.55,
      longitude: -46.63,
      at: new Date('2026-12-01T20:10:00Z'),
    });

    expect(forecast).toEqual({
      temperatureC: 25,
      feelsLikeC: 24,
      condition: 'Chuva forte',
      humidity: 80,
      windKph: 12,
      precipitationMm: 6.2,
      observedFor: '2026-12-01T20:00:00.000Z',
    });
    expect(calls[0]).toContain('start_date=2026-12-01');
    expect(calls[0]).toContain('latitude=-23.550');
  });

  it('memoriza o dia: a segunda partida no mesmo estádio e dia não consulta de novo', async () => {
    const calls = mockFetch(hourlyFor('2026-12-01'));
    const provider = new OpenMeteoWeatherProvider({ now: () => NOW });
    const query = { latitude: 51.5, longitude: -0.12 };

    await provider.fetchForecast({ ...query, at: new Date('2026-12-01T15:00:00Z') });
    await provider.fetchForecast({ ...query, at: new Date('2026-12-01T19:30:00Z') });

    expect(calls).toHaveLength(1);
  });

  it('devolve null fora da janela de previsão, sem chamar a API', async () => {
    const calls = mockFetch(hourlyFor('2026-12-30'));
    const provider = new OpenMeteoWeatherProvider({ now: () => NOW });

    const longe = await provider.fetchForecast({
      latitude: 40.4,
      longitude: -3.7,
      at: new Date('2026-12-30T20:00:00Z'),
    });
    const semCoordenada = await provider.fetchForecast({
      latitude: null,
      longitude: null,
      at: NOW,
    });

    expect(longe).toBeNull();
    expect(semCoordenada).toBeNull();
    expect(calls).toHaveLength(0);
  });

  it('cobre os grupos de código WMO', () => {
    expect(conditionOf(0)).toBe('Céu limpo');
    expect(conditionOf(3)).toBe('Nublado');
    expect(conditionOf(61)).toBe('Chuva fraca');
    expect(conditionOf(95)).toBe('Trovoada');
    expect(conditionOf(1234)).toBe('Desconhecido');
  });
});

describe('cidade a partir do endereço do Football-Data', () => {
  it.each([
    [
      'Rua Álvaro Chaves 41, Bairro Laranjeiras Rio de Janeiro, RJ 22231-220',
      'Rio de Janeiro',
    ],
    ['75 Drayton Park London N5 1BU', 'London'],
    ['Avenida Concha Espina, 1 Madrid 28036', 'Madrid'],
    ['null São Paulo, SP null', 'São Paulo'],
    ['Sports Direct Arena Newcastle upon Tyne NE1 4ST', 'Newcastle upon Tyne'],
    ['Via di Trigoria km. 3,600 Roma 00128', 'Roma'],
  ])('%s contém %s entre os candidatos', (address, city) => {
    expect(cityCandidates(address)).toContain(city);
  });

  it('não propõe pedaços que começam por palavra minúscula', () => {
    const candidates = cityCandidates('Rua X 1, Centro Rio de Janeiro, RJ 20000-000');
    expect(candidates).not.toContain('de Janeiro');
  });

  it('endereço vazio não gera candidato', () => {
    expect(cityCandidates(null)).toEqual([]);
    expect(cityCandidates('null null null')).toEqual([]);
  });

  it('traduz o código de país do Football-Data', () => {
    expect(countryCodeOf('BRA')).toBe('BR');
    expect(countryCodeOf('ENG')).toBe('GB');
    expect(countryCodeOf('XYZ')).toBeNull();
  });

  it('ignora bairro homônimo e cidade pequena demais', () => {
    const results = [
      { name: 'Laranjeiras', feature_code: 'PPLX', country_code: 'BR', population: 50000 },
      { name: 'Vila', feature_code: 'PPL', country_code: 'BR', population: 200 },
      { name: 'Rio de Janeiro', feature_code: 'PPLA', country_code: 'BR', population: 6e6 },
    ];
    expect(pickPlace(results, 'BR').name).toBe('Rio de Janeiro');
    expect(pickPlace(results, 'PT')).toBeNull();
  });

  it('geocodifica do candidato mais longo ao mais curto e memoriza por cidade', async () => {
    const asked = [];
    const fetchJson = jest.fn(async (url) => {
      const name = new URL(url).searchParams.get('name');
      asked.push(name);
      if (name !== 'São Paulo') return { results: [] };
      return {
        results: [
          {
            name: 'São Paulo',
            latitude: -23.5475,
            longitude: -46.63611,
            feature_code: 'PPLA',
            country_code: 'BR',
            population: 10021295,
          },
        ],
      };
    });
    const memo = new Map();

    const palmeiras = await geocodeAddress(
      'Rua Palestra Italia nº 214, Perdizes São Paulo, SP 05005-030',
      'BR',
      { memo, fetchJson },
    );
    const corinthians = await geocodeAddress(
      'Rua São Jorge 777, Tatuapé São Paulo, SP 03087-000',
      'BR',
      { memo, fetchJson },
    );

    expect(palmeiras).toEqual({ city: 'São Paulo', latitude: -23.5475, longitude: -46.63611 });
    expect(corinthians).toEqual(palmeiras);
    expect(asked).toEqual(['Perdizes São Paulo', 'São Paulo', 'Tatuapé São Paulo']);
  });
});

describe('estádio do Football-Data', () => {
  it('gera a mesma chave para o mesmo estádio, com e sem acento', () => {
    expect(venueKeyOf({ venue: 'Estádio do Morumbi' })).toBe('fd-venue:estadio-do-morumbi');
    expect(venueKeyOf({ venue: 'Estadio do Morumbi ' })).toBe('fd-venue:estadio-do-morumbi');
    expect(venueKeyOf({ venue: null })).toBeNull();
  });
});
