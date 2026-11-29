'use strict';

const fs = require('fs');
const path = require('path');

const StorageProvider = require('./StorageProvider');

/** Chave segura: só letras, números, hífen, ponto e barra entre segmentos. */
const SAFE_KEY = /^[a-z0-9-]+(\/[a-z0-9.-]+)*$/i;

/**
 * Arquivos em disco, num diretório configurável (STORAGE_DIR).
 *
 * A chave é validada antes de virar caminho: sem isso, uma chave como
 * "../../.env" leria qualquer arquivo do servidor.
 */
class LocalStorageProvider extends StorageProvider {
  constructor({ root }) {
    super();
    this.root = path.resolve(root);
  }

  get name() {
    return 'local';
  }

  resolve(key) {
    if (!SAFE_KEY.test(key) || key.includes('..')) throw new Error(`chave inválida: ${key}`);
    const full = path.resolve(this.root, key);
    if (!full.startsWith(this.root + path.sep)) throw new Error(`chave inválida: ${key}`);
    return full;
  }

  async put(key, buffer) {
    const full = this.resolve(key);
    await fs.promises.mkdir(path.dirname(full), { recursive: true });
    await fs.promises.writeFile(full, buffer);
    return { key, size: buffer.length };
  }

  async read(key) {
    const full = this.resolve(key);
    await fs.promises.access(full);
    return fs.createReadStream(full);
  }

  async remove(key) {
    await fs.promises.rm(this.resolve(key), { force: true });
  }
}

module.exports = LocalStorageProvider;
