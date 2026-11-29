'use strict';

const crypto = require('crypto');
const { Op } = require('sequelize');

const settings = require('../config/complementares');
const logger = require('../config/logger');
const { Prediction, PredictionAudio } = require('../models');
const { getStorageProvider } = require('../providers/storage');
const AppError = require('../utils/AppError');

/**
 * Áudio do palpite (RF50), nível Mínimo: até 30 s, um por palpite, gravado no
 * app e guardado pelo StorageProvider (em disco, no backend).
 *
 * Simplificação declarada: a duração vem do aparelho, que é quem gravou. O
 * servidor não decodifica o áudio; ele limita o tamanho (o que já impede um
 * arquivo longo de verdade) e confere a assinatura do formato, para não aceitar
 * um executável com extensão .m4a.
 */

const FORMATS = {
  'audio/mp4': 'm4a',
  'audio/m4a': 'm4a',
  'audio/x-m4a': 'm4a',
  'audio/aac': 'aac',
  'audio/mpeg': 'mp3',
  'audio/webm': 'webm',
  'audio/ogg': 'ogg',
  'audio/3gpp': '3gp',
};

/**
 * Formato real do arquivo, pela assinatura. O tipo declarado pelo cliente não
 * basta: o Android grava AAC dentro de um contêiner MP4 e o `expo-file-system`
 * declara `audio/mpeg` pela extensão. Servir um MP4 como `audio/mpeg` faz o
 * player recusar o arquivo, então o que se guarda e se serve é o detectado.
 *
 * @returns {{mimeType: string, extension: string} | null}
 */
function detectFormat(buffer) {
  if (!buffer || buffer.length < 12) return null;
  const ascii = (start, end) => buffer.subarray(start, end).toString('latin1');
  if (ascii(4, 8) === 'ftyp') {
    // Marcas 3GPP têm seu próprio tipo; o resto (mp42, M4A, isom) é MP4.
    if (ascii(8, 11) === '3gp') return { mimeType: 'audio/3gpp', extension: '3gp' };
    return { mimeType: 'audio/mp4', extension: 'm4a' };
  }
  if (ascii(0, 3) === 'ID3') return { mimeType: 'audio/mpeg', extension: 'mp3' };
  if (ascii(0, 4) === 'OggS') return { mimeType: 'audio/ogg', extension: 'ogg' };
  if (buffer.readUInt32BE(0) === 0x1a45dfa3) return { mimeType: 'audio/webm', extension: 'webm' };
  // Quadro MPEG/ADTS: 11 bits de sincronia ligados. Camada 00 é ADTS (AAC).
  if (buffer[0] === 0xff && (buffer[1] & 0xe0) === 0xe0) {
    const isAdts = (buffer[1] & 0x06) === 0;
    return isAdts
      ? { mimeType: 'audio/aac', extension: 'aac' }
      : { mimeType: 'audio/mpeg', extension: 'mp3' };
  }
  return null;
}

function looksLikeAudio(buffer) {
  return detectFormat(buffer) !== null;
}

function present(audio) {
  if (!audio) return null;
  return {
    durationMs: audio.durationMs,
    mimeType: audio.mimeType,
    sizeBytes: audio.sizeBytes,
    url: `/predictions/${audio.predictionId}/audio`,
    createdAt: audio.createdAt,
  };
}

async function attach(userId, predictionId, file, durationMs) {
  const prediction = await Prediction.findByPk(predictionId, {
    attributes: ['id', 'userId', 'status'],
  });
  if (!prediction || prediction.status === 'cancelled') {
    throw AppError.notFound('Palpite não encontrado');
  }
  if (prediction.userId !== userId) {
    throw AppError.forbidden('Só quem fez o palpite pode gravar o áudio', {
      code: 'NOT_PREDICTION_OWNER',
    });
  }
  if (!file || !file.buffer?.length) {
    throw AppError.unprocessable('Envie o arquivo de áudio no campo "audio"', {
      code: 'AUDIO_MISSING',
    });
  }
  const detected = detectFormat(file.buffer);
  if (!FORMATS[file.mimetype] || !detected) {
    throw AppError.unprocessable('Formato de áudio não aceito', {
      code: 'AUDIO_FORMAT',
      details: { accepted: Object.keys(FORMATS) },
    });
  }
  if (
    !Number.isInteger(durationMs) ||
    durationMs < 1 ||
    durationMs > settings.audio.maxDurationMs
  ) {
    throw AppError.unprocessable('O áudio pode ter no máximo 30 segundos', {
      code: 'AUDIO_TOO_LONG',
    });
  }

  const { mimeType, extension } = detected;
  const storage = getStorageProvider();
  // Nome novo a cada envio: um player com o arquivo antigo em cache não toca o errado.
  const key = `audios/${predictionId}-${crypto.randomBytes(6).toString('hex')}.${extension}`;
  await storage.put(key, file.buffer, { contentType: mimeType });

  const previous = await PredictionAudio.findOne({ where: { predictionId } });
  const oldKey = previous?.storageKey ?? null;
  let audio;
  try {
    if (previous) {
      audio = await previous.update({
        storageKey: key,
        mimeType,
        sizeBytes: file.buffer.length,
        durationMs,
      });
    } else {
      audio = await PredictionAudio.create({
        predictionId,
        userId,
        storageKey: key,
        mimeType,
        sizeBytes: file.buffer.length,
        durationMs,
      });
    }
  } catch (error) {
    // Banco recusou: o arquivo recém-gravado não pode ficar órfão.
    await storage.remove(key).catch(() => {});
    throw error;
  }

  if (oldKey && oldKey !== key) await storage.remove(oldKey).catch(() => {});
  return present(audio);
}

async function getForStreaming(predictionId) {
  const audio = await PredictionAudio.findOne({
    where: { predictionId },
    include: [{ model: Prediction, as: 'prediction', attributes: ['status'] }],
  });
  if (!audio || audio.prediction?.status === 'cancelled') {
    throw AppError.notFound('Áudio não encontrado');
  }
  try {
    const stream = await getStorageProvider().read(audio.storageKey);
    return { audio, stream };
  } catch (error) {
    logger.warn('arquivo de áudio sumiu do armazenamento', { key: audio.storageKey });
    throw AppError.notFound('Áudio não encontrado');
  }
}

async function remove(userId, predictionId) {
  const audio = await PredictionAudio.findOne({ where: { predictionId } });
  if (!audio) throw AppError.notFound('Áudio não encontrado');
  if (audio.userId !== userId) {
    throw AppError.forbidden('Só quem fez o palpite pode apagar o áudio', {
      code: 'NOT_PREDICTION_OWNER',
    });
  }
  await audio.destroy();
  await getStorageProvider()
    .remove(audio.storageKey)
    .catch(() => {});
  return { removed: true };
}

/** Acrescenta `audio` aos palpites públicos (feed e espectador) numa consulta só. */
async function decorate(items) {
  const ids = items.map((item) => item.id).filter(Boolean);
  if (!ids.length) return items;
  const audios = await PredictionAudio.findAll({ where: { predictionId: { [Op.in]: ids } } });
  const byPrediction = new Map(audios.map((audio) => [audio.predictionId, present(audio)]));
  return items.map((item) => ({ ...item, audio: byPrediction.get(item.id) ?? null }));
}

module.exports = { FORMATS, detectFormat, looksLikeAudio, attach, getForStreaming, remove, decorate, present };
