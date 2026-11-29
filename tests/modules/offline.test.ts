import {
  backupFileName,
  backupsToPrune,
  isBackupDue,
} from '../../src/modules/offline/domain/backupSchedule';
import { fromHex, toHex, utf8Decode, utf8Encode } from '../../src/modules/offline/domain/bytes';
import { open, seal } from '../../src/modules/offline/domain/cipher';
import {
  classifyFailure,
  MAX_ATTEMPTS,
  processQueue,
  type QueuedAction,
} from '../../src/modules/offline/domain/queue';
import { hmacSha256, sha256 } from '../../src/modules/offline/domain/sha256';
import {
  ageInHours,
  canonicalJson,
  checksumOf,
  isStale,
  mergeRemote,
  resolve,
} from '../../src/modules/offline/domain/sync';

// O projeto não instala @types/node; o crypto do Node serve só de referência no teste.
type NodeHash = {
  update: (data: string, encoding?: string) => NodeHash;
  digest: (enc: 'hex') => string;
};
declare const require: (id: 'crypto') => {
  createHash: (algorithm: string) => NodeHash;
  createHmac: (algorithm: string, key: string) => NodeHash;
};
const { createHash, createHmac } = require('crypto');

describe('SHA-256 e HMAC em TypeScript puro', () => {
  it.each(['', 'abc', 'a'.repeat(1000), 'Ação, São Paulo — ⚽ 2 x 1'])(
    'bate com o crypto do Node para %p',
    (text) => {
      const expected = createHash('sha256').update(text, 'utf8').digest('hex');
      expect(toHex(sha256(utf8Encode(text)))).toBe(expected);
    },
  );

  it('HMAC bate com o do Node, inclusive com chave maior que o bloco', () => {
    for (const key of ['chave', 'k'.repeat(100)]) {
      const expected = createHmac('sha256', key).update('mensagem').digest('hex');
      expect(toHex(hmacSha256(utf8Encode(key), utf8Encode('mensagem')))).toBe(expected);
    }
  });

  it('UTF-8 e hex vão e voltam', () => {
    const text = 'Grêmio 🇧🇷 x Inter';
    expect(utf8Decode(utf8Encode(text))).toBe(text);
    expect(toHex(fromHex('00ff10'))).toBe('00ff10');
    expect(() => fromHex('zz')).toThrow();
  });
});

describe('backup criptografado (RF67)', () => {
  const key = Uint8Array.from({ length: 32 }, (_, i) => i);
  const nonce = Uint8Array.from({ length: 16 }, (_, i) => 255 - i);
  const conteudo = JSON.stringify({ viewed: [{ id: 'm1', titulo: 'Fluminense x Flamengo' }] });

  it('cifra, autentica e devolve o mesmo conteúdo', () => {
    const sealed = seal(conteudo, key, nonce);
    expect(sealed.ciphertext).not.toContain(toHex(utf8Encode('Fluminense')));
    expect(open(sealed, key)).toBe(conteudo);
  });

  it('recusa arquivo alterado e chave errada', () => {
    const sealed = seal(conteudo, key, nonce);
    const adulterado = {
      ...sealed,
      ciphertext: (sealed.ciphertext[0] === 'a' ? 'b' : 'a') + sealed.ciphertext.slice(1),
    };
    expect(() => open(adulterado, key)).toThrow('corrompido');
    const outraChave = Uint8Array.from({ length: 32 }, () => 7);
    expect(() => open(sealed, outraChave)).toThrow('corrompido');
  });

  it('nonce diferente gera cifrado diferente para o mesmo conteúdo', () => {
    const outroNonce = Uint8Array.from({ length: 16 }, () => 1);
    expect(seal(conteudo, key, nonce).ciphertext).not.toBe(
      seal(conteudo, key, outroNonce).ciphertext,
    );
  });

  it('agenda a cada 24 h e guarda só os 3 mais recentes', () => {
    const agora = new Date('2026-11-29T12:00:00Z');
    expect(isBackupDue(null, agora)).toBe(true);
    expect(isBackupDue('2026-11-28T13:00:00Z', agora)).toBe(false);
    expect(isBackupDue('2026-11-28T12:00:00Z', agora)).toBe(true);

    const nomes = [
      backupFileName(new Date('2026-11-26T00:00:00Z')),
      backupFileName(new Date('2026-11-29T00:00:00Z')),
      backupFileName(new Date('2026-11-27T00:00:00Z')),
      backupFileName(new Date('2026-11-28T00:00:00Z')),
      'outro.txt',
    ];
    expect(backupsToPrune(nomes)).toEqual([backupFileName(new Date('2026-11-26T00:00:00Z'))]);
  });
});

describe('sincronização por timestamp (RF21)', () => {
  const item = (key: string, updatedAt: string, value: unknown = key) => ({
    key,
    value,
    updatedAt,
  });

  it('o mais recente vence e o empate fica com o local', () => {
    expect(resolve(undefined, item('a', '2026-11-29T10:00:00Z'))).toBe('take-remote');
    expect(resolve(item('a', '2026-11-29T10:00:00Z'), item('a', '2026-11-29T11:00:00Z'))).toBe(
      'take-remote',
    );
    expect(resolve(item('a', '2026-11-29T10:00:00Z'), item('a', '2026-11-29T10:00:00Z'))).toBe(
      'keep-local',
    );
  });

  it('mescla e diz o que mudou', () => {
    const local = [item('a', '2026-11-29T10:00:00Z', 'local'), item('b', '2026-11-29T12:00:00Z')];
    const remoto = [item('a', '2026-11-29T11:00:00Z', 'remoto'), item('b', '2026-11-29T09:00:00Z')];
    const { merged, changed } = mergeRemote(local, remoto);
    expect(changed.map((c) => c.key)).toEqual(['a']);
    expect(merged.find((m) => m.key === 'a')?.value).toBe('remoto');
    expect(merged.find((m) => m.key === 'b')?.updatedAt).toBe('2026-11-29T12:00:00Z');
  });
});

describe('checksum de integridade (RF73)', () => {
  // Mesmo vetor de backend/tests/unit/gamification.test.js.
  const itens = [
    { key: 'b', value: { z: 1, a: [2, { y: 'x' }] }, updatedAt: '2026-11-29T10:00:00.000Z' },
    { key: 'a', value: 'texto', updatedAt: '2026-11-29T09:00:00.000Z' },
    { key: 'c', value: null, deleted: true, updatedAt: '2026-11-29T11:00:00.000Z' },
  ];

  it('dá o mesmo valor que o servidor', () => {
    expect(checksumOf(itens)).toBe(
      '2f2fd1a8a452889a0196e8fbc40acf4556550fab2da821cf6e0af70098cc15ee',
    );
  });

  it('JSON canônico ordena chaves e ignora undefined', () => {
    expect(canonicalJson({ b: 1, a: { d: 2, c: undefined } })).toBe('{"a":{"d":2},"b":1}');
  });
});

describe('dados desatualizados (RF68)', () => {
  const agora = new Date('2026-11-29T12:00:00Z');

  it('mais de 48 h é velho; sem data também', () => {
    expect(isStale('2026-11-27T11:59:00Z', agora)).toBe(true);
    expect(isStale('2026-11-27T12:30:00Z', agora)).toBe(false);
    expect(isStale(null, agora)).toBe(true);
    expect(ageInHours('2026-11-29T09:10:00Z', agora)).toBe(2);
  });
});

const falha = (status: number, message: string) => Object.assign(new Error(message), { status });

describe('fila de ações offline (RF52)', () => {
  const acoes: QueuedAction[] = [
    { id: 1, type: 'prediction.create', payload: {}, attempts: 0 },
    { id: 2, type: 'prediction.create', payload: {}, attempts: 0 },
    { id: 3, type: 'prediction.create', payload: {}, attempts: 0 },
  ];

  it('classifica a falha: rede e servidor tentam de novo, regra de negócio sai da fila', () => {
    expect(classifyFailure(0)).toBe('retry');
    expect(classifyFailure(undefined)).toBe('retry');
    expect(classifyFailure(503)).toBe('retry');
    expect(classifyFailure(429)).toBe('retry');
    expect(classifyFailure(422)).toBe('drop');
    expect(classifyFailure(409)).toBe('drop');
  });

  it('envia em ordem e para no primeiro erro de rede', async () => {
    const enviados: number[] = [];
    const outcomes = await processQueue(acoes, async (acao) => {
      if (acao.id === 2) throw falha(0, 'sem rede');
      enviados.push(acao.id);
    });
    expect(enviados).toEqual([1]);
    expect(outcomes).toEqual([
      { id: 1, result: 'sent' },
      { id: 2, result: 'retry', error: 'sem rede' },
    ]);
  });

  it('recusa da API tira o item da fila e segue para o próximo', async () => {
    const outcomes = await processQueue(acoes, async (acao) => {
      if (acao.id === 1) throw falha(422, 'partida encerrada');
    });
    expect(outcomes.map((o) => o.result)).toEqual(['dropped', 'sent', 'sent']);
  });

  it('desiste depois do limite de tentativas', async () => {
    const outcomes = await processQueue(
      [{ id: 9, type: 'x', payload: {}, attempts: MAX_ATTEMPTS - 1 }],
      async () => {
        throw falha(503, 'fora do ar');
      },
    );
    expect(outcomes[0]?.result).toBe('dropped');
  });
});
