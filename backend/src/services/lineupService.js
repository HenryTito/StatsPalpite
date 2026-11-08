'use strict';

const { Op } = require('sequelize');

const { Match, Team, Player, Injury } = require('../models');
const AppError = require('../utils/AppError');

/**
 * Escalação provável dos dois times.
 *
 * Nenhuma fonte configurada entrega a escalação oficial — o plano gratuito do
 * Football-Data não traz lineup —, então ela é montada a partir do elenco,
 * descartando quem está fora por lesão ou suspensão, e devolvida com
 * `source: 'probable'`. A tela escreve "provável" por causa disso: chamar de
 * escalação confirmada seria anunciar um dado que ninguém publicou.
 */

const DEFAULT_FORMATION = '4-3-3';

/**
 * Papel no campo a partir da posição informada pela fonte.
 *
 * As fontes misturam vocabulários: o dataset local usa "Zagueiro" e
 * "Lateral"; o Football-Data às vezes manda "Centre-Back" e "Left-Back", mas
 * na maioria das vezes só "Defence". Esse último vira DEF, que pode ocupar
 * qualquer vaga da defesa.
 */
function roleOf(position) {
  const text = (position ?? '').toLowerCase();
  if (!text) return null;
  if (/goleiro|goalkeeper|keeper/.test(text)) return 'GOL';
  if (/zagueiro|centre-back|center-back|central defender/.test(text)) return 'ZAG';
  if (/lateral|left-back|right-back|wing-back|full-back/.test(text)) return 'LAT';
  if (/volante|meia|meio|midfield/.test(text)) return 'MEI';
  if (/atacante|ponta|centroavante|forward|winger|offence|striker|attack/.test(text)) return 'ATA';
  if (/defen[cs]e|defender|zaga/.test(text)) return 'DEF';
  return null;
}

/** Linhas da formação, do goleiro para frente. "4-3-3" → [1, 4, 3, 3]. */
function formationLines(formation = DEFAULT_FORMATION) {
  const parts = formation.split('-').map(Number);
  return [1, ...parts];
}

/**
 * Escolhe os onze. Cada setor tira primeiro de quem é do papel exato e, se
 * faltar, de um setor vizinho — um meia improvisado na zaga é melhor que um
 * buraco no desenho.
 *
 * @returns {{players: object[], incomplete: boolean}} na ordem goleiro,
 *   defesa da esquerda para a direita, meio, ataque
 */
function pickEleven(squad, formation = DEFAULT_FORMATION) {
  const [, defenders, midfielders, attackers] = formationLines(formation);
  const pool = squad.map((player) => ({ ...player, role: roleOf(player.position) }));
  const used = new Set();

  const take = (roles, count) => {
    const chosen = [];
    for (const role of roles) {
      for (const player of pool) {
        if (chosen.length >= count) break;
        if (used.has(player.id) || player.role !== role) continue;
        used.add(player.id);
        chosen.push(player);
      }
    }
    return chosen;
  };

  const goalkeeper = take(['GOL'], 1).map((player) => ({ ...player, role: 'GOL' }));

  // Defesa de 4 ou 5: laterais nas pontas, zagueiros no meio.
  const fullBackSlots = defenders >= 4 ? 2 : 0;
  const centreBackSlots = defenders - fullBackSlots;
  const fullBacks = take(['LAT', 'DEF', 'ZAG', 'MEI'], fullBackSlots).map((player) => ({
    ...player,
    role: 'LAT',
  }));
  const centreBacks = take(['ZAG', 'DEF', 'LAT', 'MEI'], centreBackSlots).map((player) => ({
    ...player,
    role: 'ZAG',
  }));
  const defence = fullBackSlots
    ? [fullBacks[0], ...centreBacks, fullBacks[1]].filter(Boolean)
    : centreBacks;

  const midfield = take(['MEI', 'ATA', 'DEF'], midfielders).map((player) => ({
    ...player,
    role: 'MEI',
  }));
  const attack = take(['ATA', 'MEI'], attackers).map((player) => ({ ...player, role: 'ATA' }));

  const players = [...goalkeeper, ...defence, ...midfield, ...attack];
  return { players, incomplete: players.length < 11 };
}

async function teamLineup(team, unavailableIds, formation) {
  const squad = await Player.findAll({
    where: { teamId: team.id },
    // Quem mais jogou é o titular provável; sem estatística, a ordem da fonte.
    order: [
      ['appearances', 'DESC'],
      ['goals', 'DESC'],
      ['createdAt', 'ASC'],
      ['name', 'ASC'],
    ],
  });

  const available = squad
    .filter((player) => !unavailableIds.has(player.id))
    .map((player) => ({ id: player.id, name: player.name, position: player.position }));

  const { players, incomplete } = pickEleven(available, formation);

  return {
    teamId: team.id,
    name: team.name,
    shortName: team.shortName,
    crestUrl: team.logoUrl ?? null,
    coach: team.coachName ? { name: team.coachName } : null,
    formation,
    source: 'probable',
    incomplete,
    squadSize: squad.length,
    players: players.map((player) => ({
      id: player.id,
      name: player.name,
      role: player.role,
      position: player.position,
    })),
    unavailable: squad
      .filter((player) => unavailableIds.has(player.id))
      .map((player) => ({ id: player.id, name: player.name })),
  };
}

async function getLineups(matchId, { formation = DEFAULT_FORMATION } = {}) {
  const match = await Match.findByPk(matchId, {
    include: [
      { model: Team, as: 'homeTeam' },
      { model: Team, as: 'awayTeam' },
    ],
  });
  if (!match) throw AppError.notFound('Partida não encontrada');

  const injuries = await Injury.findAll({
    attributes: ['playerId'],
    where: {
      teamId: { [Op.in]: [match.homeTeamId, match.awayTeamId] },
      // Dúvida pode jogar; fora e suspenso, não.
      status: { [Op.in]: ['out', 'suspended'] },
    },
  });
  const unavailable = new Set(injuries.map((injury) => injury.playerId));

  const [home, away] = await Promise.all([
    teamLineup(match.homeTeam, unavailable, formation),
    teamLineup(match.awayTeam, unavailable, formation),
  ]);

  return { matchId: match.id, home, away };
}

module.exports = { getLineups, pickEleven, roleOf, formationLines, DEFAULT_FORMATION };
