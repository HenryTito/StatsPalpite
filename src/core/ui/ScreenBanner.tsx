import { createContext, useContext, type ReactNode } from 'react';

/**
 * Faixa global no topo de toda tela (ex.: "sem conexão", RF32).
 *
 * O core/ui não conhece os módulos: quem decide o conteúdo é um provider de
 * fora (o OfflineProvider), e o Screen só o desenha acima do header.
 */
export const ScreenBannerContext = createContext<ReactNode>(null);

export function useScreenBanner(): ReactNode {
  return useContext(ScreenBannerContext);
}
