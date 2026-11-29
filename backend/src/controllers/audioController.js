'use strict';

const multer = require('multer');
const { z } = require('zod');

const settings = require('../config/complementares');
const audioService = require('../services/audioService');
const AppError = require('../utils/AppError');
const { handle } = require('./predictionController');

const schemas = {
  byId: z.object({ id: z.string().uuid('Identificador de palpite inválido') }),
  upload: z.object({
    durationMs: z.coerce
      .number({ message: 'Informe a duração do áudio' })
      .int('A duração precisa ser inteira, em milissegundos'),
  }),
};

/** Arquivo em memória: o limite de 1 MB torna isso seguro, e o StorageProvider decide onde gravar. */
const parser = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: settings.audio.maxBytes, files: 1, fields: 5 },
}).single('audio');

/** Traduz os erros do multer para o formato de erro da API. */
function receiveAudio(req, res, next) {
  parser(req, res, (error) => {
    if (!error) return next();
    if (error.code === 'LIMIT_FILE_SIZE') {
      return next(
        new AppError('O áudio passou do tamanho máximo', 413, {
          code: 'AUDIO_TOO_LARGE',
          details: { maxBytes: settings.audio.maxBytes },
        }),
      );
    }
    return next(AppError.unprocessable('Envio de áudio inválido', { code: 'AUDIO_UPLOAD' }));
  });
}

const upload = handle(async (req, res) => {
  res
    .status(201)
    .json(await audioService.attach(req.user.id, req.params.id, req.file, req.body.durationMs));
});

const stream = handle(async (req, res) => {
  const { audio, stream: body } = await audioService.getForStreaming(req.params.id);
  res.set({
    'Content-Type': audio.mimeType,
    'Content-Length': String(audio.sizeBytes),
    'Cache-Control': 'private, max-age=3600',
  });
  body.on('error', () => res.destroy());
  body.pipe(res);
});

const remove = handle(async (req, res) => {
  res.json(await audioService.remove(req.user.id, req.params.id));
});

module.exports = { schemas, receiveAudio, upload, stream, remove };
