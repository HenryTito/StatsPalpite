import { concatBytes, equalBytes, fromHex, toHex, utf8Decode, utf8Encode } from './bytes';
import { hmacSha256, sha256 } from './sha256';

/**
 * Cifra do backup local (RF67), nível Mínimo.
 *
 * O Expo Go não expõe AES nativo, então a cifra é montada só com SHA-256:
 *  - fluxo de chave em modo contador: bloco i = SHA-256(chaveCifra ‖ nonce ‖ i);
 *  - autenticação encrypt-then-MAC: HMAC-SHA-256(chaveMac, versão ‖ nonce ‖ cifrado).
 * As duas chaves derivam da chave-mestra guardada no SecureStore, para que a
 * mesma chave nunca cifre e autentique ao mesmo tempo. O nonce é aleatório e
 * novo a cada backup: repetir nonce com a mesma chave quebraria o sigilo.
 *
 * Simplificação declarada: é uma construção padrão (CTR com função de hash),
 * mas não é AES-GCM. Num build com módulo nativo, a troca é só deste arquivo.
 */

export const CIPHER_VERSION = 1;
const NONCE_BYTES = 16;

function deriveKeys(masterKey: Uint8Array) {
  return {
    encryption: hmacSha256(masterKey, utf8Encode('statspalpite-backup-enc')),
    mac: hmacSha256(masterKey, utf8Encode('statspalpite-backup-mac')),
  };
}

function keystreamXor(key: Uint8Array, nonce: Uint8Array, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(data.length);
  const counter = new Uint8Array(4);
  const counterView = new DataView(counter.buffer);
  for (let block = 0; block * 32 < data.length; block += 1) {
    counterView.setUint32(0, block);
    const stream = sha256(concatBytes(key, nonce, counter));
    const start = block * 32;
    const end = Math.min(start + 32, data.length);
    for (let i = start; i < end; i += 1) out[i] = (data[i] ?? 0) ^ (stream[i - start] ?? 0);
  }
  return out;
}

export type SealedBackup = {
  version: number;
  nonce: string;
  ciphertext: string;
  mac: string;
};

export function seal(plaintext: string, masterKey: Uint8Array, nonce: Uint8Array): SealedBackup {
  if (nonce.length !== NONCE_BYTES) throw new Error('nonce precisa de 16 bytes');
  const keys = deriveKeys(masterKey);
  const ciphertext = keystreamXor(keys.encryption, nonce, utf8Encode(plaintext));
  const mac = hmacSha256(keys.mac, concatBytes(Uint8Array.of(CIPHER_VERSION), nonce, ciphertext));
  return {
    version: CIPHER_VERSION,
    nonce: toHex(nonce),
    ciphertext: toHex(ciphertext),
    mac: toHex(mac),
  };
}

/** Lança se o arquivo foi alterado ou a chave não é a mesma: backup corrompido não é restaurado. */
export function open(sealed: SealedBackup, masterKey: Uint8Array): string {
  if (sealed.version !== CIPHER_VERSION) throw new Error('versão de backup desconhecida');
  const keys = deriveKeys(masterKey);
  const nonce = fromHex(sealed.nonce);
  const ciphertext = fromHex(sealed.ciphertext);
  const expected = hmacSha256(
    keys.mac,
    concatBytes(Uint8Array.of(sealed.version), nonce, ciphertext),
  );
  if (!equalBytes(expected, fromHex(sealed.mac))) {
    throw new Error('backup corrompido ou chave diferente');
  }
  return utf8Decode(keystreamXor(keys.encryption, nonce, ciphertext));
}
