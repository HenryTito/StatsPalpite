'use strict';

/**
 * Contrato de armazenamento de arquivos (RF50).
 *
 * O documento pede o Firebase Storage. Em projetos novos ele só existe no
 * plano Blaze (pago por uso), e o projeto ficou no Spark. Por isso a
 * implementação ativa grava em disco no próprio backend (LocalStorageProvider),
 * e a do Firebase fica pronta atrás deste mesmo contrato: trocar é uma linha
 * de configuração (STORAGE_DRIVER=firebase), sem tocar em quem consome.
 */
class StorageProvider {
  get name() {
    return 'abstract';
  }

  // eslint-disable-next-line no-unused-vars
  async put(key, buffer, { contentType } = {}) {
    throw new Error('não implementado');
  }

  /** @returns {Promise<import('stream').Readable>} */
  // eslint-disable-next-line no-unused-vars
  async read(key) {
    throw new Error('não implementado');
  }

  // eslint-disable-next-line no-unused-vars
  async remove(key) {
    throw new Error('não implementado');
  }
}

module.exports = StorageProvider;
