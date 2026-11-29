'use strict';

const { z } = require('zod');

const { getSharedCache } = require('../providers/cache/shared');
const liveChannel = require('../realtime/liveChannel');
const liveService = require('../services/liveService');
const { handle } = require('./predictionController');

const schemas = {
  byId: z.object({ id: z.string().uuid('Identificador de partida inválido') }),
  pick: z.object({ pick: z.enum(['home', 'away', 'none'], { message: 'Escolha inválida' }) }),
};

/** Contagem do palpite ao vivo, para quem está no polling (canal caído). */
const tally = handle(async (req, res) => {
  res.json(await liveService.tally(req.params.id, req.user.id));
});

/** Palpite ao vivo pela API REST: mesmo efeito do canal, e avisa quem está no canal. */
const pick = handle(async (req, res) => {
  const result = await liveService.setPick(req.user.id, req.params.id, req.body.pick);
  liveChannel.broadcast(req.params.id, {
    type: 'picks',
    matchId: req.params.id,
    picks: { ...result, myPick: undefined },
  });
  res.json(result);
});

/** Admin: estado do cache (Redis ou memória) e do canal ao vivo. */
const runtime = handle(async (req, res) => {
  res.json({ cache: { mode: getSharedCache().mode }, live: liveChannel.stats() });
});

module.exports = { schemas, tally, pick, runtime };
