import { ReactNode } from 'react';
import { ScrollView, StyleSheet, View, ViewStyle } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { useScreenBanner } from './ScreenBanner';
import { colors, spacing } from '../theme';

type Props = {
  children: ReactNode;
  /** Conteudo fixo no topo, fora da area rolavel (TopBar, banners). */
  header?: ReactNode;
  /** Barra de acao fixa no rodape. */
  footer?: ReactNode;
  /** Desativa a rolagem quando a tela ja controla o proprio scroll. */
  scroll?: boolean;
  contentStyle?: ViewStyle;
  /**
   * Pinta a área da barra de status com a cor da marca, para emendar com a
   * faixa laranja do `TopBar variant="large"` das telas raiz.
   */
  brand?: boolean;
};

/** Esqueleto comum das telas: superficie, header fixo, corpo rolavel e rodape. */
export function Screen({
  children,
  header,
  footer,
  scroll = true,
  contentStyle,
  brand = false,
}: Props) {
  const insets = useSafeAreaInsets();
  // RF32: faixa de conexão, quando houver, acima do header de qualquer tela.
  const banner = useScreenBanner();
  const body = scroll ? (
    <ScrollView
      style={styles.flex}
      contentContainerStyle={[styles.content, contentStyle]}
      showsVerticalScrollIndicator={false}
    >
      {children}
    </ScrollView>
  ) : (
    <View style={[styles.flex, styles.content, contentStyle]}>{children}</View>
  );

  return (
    <SafeAreaView style={styles.root} edges={brand ? ['bottom'] : ['top', 'bottom']}>
      {brand ? <View style={[styles.brandTop, { height: insets.top }]} /> : null}
      {banner}
      {header}
      {body}
      {footer}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.sur },
  flex: { flex: 1 },
  brandTop: { backgroundColor: colors.brand },
  content: { padding: spacing.xl, gap: spacing.md },
});
