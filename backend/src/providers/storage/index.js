'use strict';

const path = require('path');

const settings = require('../../config/complementares');
const LocalStorageProvider = require('./LocalStorageProvider');

let provider = null;

function buildProvider() {
  if (settings.storage.driver === 'firebase') {
    // eslint-disable-next-line global-require
    const FirebaseStorageProvider = require('./FirebaseStorageProvider');
    return new FirebaseStorageProvider({
      bucket: settings.storage.firebaseBucket,
      serviceAccountPath: path.resolve(__dirname, '..', '..', '..', settings.firebaseServiceAccount),
    });
  }
  return new LocalStorageProvider({ root: settings.storage.dir });
}

function getStorageProvider() {
  if (!provider) provider = buildProvider();
  return provider;
}

/** Usado pelos testes para trocar o diretório ou injetar um dublê. */
function resetStorageProvider(replacement = null) {
  provider = replacement;
}

module.exports = { getStorageProvider, resetStorageProvider };
