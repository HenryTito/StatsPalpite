'use strict';

const StorageProvider = require('./StorageProvider');

/**
 * Firebase Storage (RF50), pronto para ligar.
 *
 * Não está ativo: o bucket padrão do Firebase só pode ser criado no plano
 * Blaze. Para ativar:
 *   1. Mudar o projeto para o Blaze e criar o Storage no console.
 *   2. STORAGE_DRIVER=firebase e FIREBASE_STORAGE_BUCKET=<projeto>.firebasestorage.app
 *   3. FIREBASE_SERVICE_ACCOUNT apontando para a chave da conta de serviço.
 *
 * O firebase-admin só é carregado aqui dentro, para quem usa o driver local
 * não pagar a inicialização dele.
 */
class FirebaseStorageProvider extends StorageProvider {
  constructor({ bucket, serviceAccountPath }) {
    super();
    if (!bucket) throw new Error('FirebaseStorageProvider exige FIREBASE_STORAGE_BUCKET');
    // eslint-disable-next-line global-require
    const admin = require('firebase-admin');
    const app =
      admin.apps.find((existing) => existing.name === 'storage') ||
      admin.initializeApp(
        {
          credential: admin.credential.cert(serviceAccountPath),
          storageBucket: bucket,
        },
        'storage',
      );
    this.bucket = app.storage().bucket();
  }

  get name() {
    return 'firebase';
  }

  async put(key, buffer, { contentType } = {}) {
    await this.bucket.file(key).save(buffer, { contentType, resumable: false });
    return { key, size: buffer.length };
  }

  async read(key) {
    return this.bucket.file(key).createReadStream();
  }

  async remove(key) {
    await this.bucket.file(key).delete({ ignoreNotFound: true });
  }
}

module.exports = FirebaseStorageProvider;
