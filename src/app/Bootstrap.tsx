import { type ComponentType, useEffect, useState } from 'react';
import { View } from 'react-native';

import { colors } from '../core/theme/colors';
import { loadThemePreference } from '../core/theme/preference';

/**
 * Raiz registrada no Expo (RF26).
 *
 * Os estilos das telas são criados quando cada módulo é carregado, lendo a
 * paleta naquele instante. Por isso a preferência de tema é lida AQUI, antes
 * de o App (e com ele todas as telas) ser carregado com require(). Este
 * arquivo não pode importar nenhuma tela nem componente com StyleSheet.
 */
export function Bootstrap() {
  const [App, setApp] = useState<ComponentType | null>(null);

  useEffect(() => {
    let active = true;
    loadThemePreference()
      .catch(() => undefined)
      .then(() => {
        // require tardio de propósito: só agora o App e as telas são avaliados.
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const module = require('./App') as { default: ComponentType };
        if (active) setApp(() => module.default);
      });
    return () => {
      active = false;
    };
  }, []);

  if (!App) return <View style={{ flex: 1, backgroundColor: colors.bg }} />;
  return <App />;
}
