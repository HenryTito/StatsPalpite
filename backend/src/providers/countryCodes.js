'use strict';

/** Códigos de país do Football-Data (FIFA/ISO-3) para o ISO-2 da geocodificação. */
const COUNTRY_CODES = {
  BRA: 'BR',
  ENG: 'GB',
  SCO: 'GB',
  WAL: 'GB',
  ESP: 'ES',
  ITA: 'IT',
  DEU: 'DE',
  GER: 'DE',
  FRA: 'FR',
  POR: 'PT',
  PRT: 'PT',
  NLD: 'NL',
  NED: 'NL',
  BEL: 'BE',
  TUR: 'TR',
  CZE: 'CZ',
  UKR: 'UA',
  GRC: 'GR',
  GRE: 'GR',
  AUT: 'AT',
  NOR: 'NO',
  SVK: 'SK',
  AZE: 'AZ',
  SUI: 'CH',
  CHE: 'CH',
  DEN: 'DK',
  DNK: 'DK',
  CRO: 'HR',
  HRV: 'HR',
  SRB: 'RS',
  CYP: 'CY',
  KAZ: 'KZ',
  ARG: 'AR',
  USA: 'US',
};

function countryCodeOf(area) {
  if (!area) return null;
  const code = String(area).toUpperCase();
  if (code.length === 2) return code;
  return COUNTRY_CODES[code] ?? null;
}

module.exports = { countryCodeOf, COUNTRY_CODES };
