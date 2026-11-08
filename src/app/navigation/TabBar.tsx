import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useI18n } from '../../core/i18n';
import { colors, layout } from '../../core/theme';
import { Icon, IconName } from '../../core/ui';

const icons: Record<string, IconName> = {
  Home: 'home',
  MeusPalpites: 'ticket',
  Ranking: 'trophy',
  Comunidade: 'users',
  Perfil: 'user',
};

/** Chave de tradução do rótulo de cada aba. */
const labelKeys: Record<string, string> = {
  Home: 'tabs.home',
  MeusPalpites: 'tabs.predictions',
  Ranking: 'tabs.ranking',
  Comunidade: 'tabs.community',
  Perfil: 'tabs.profile',
};

/**
 * Barra inferior: 64pt, 5 itens com ícone e rótulo. A aba ativa fica em
 * laranja, com um traço da marca no topo, como na barra do Cartola.
 */
export function TabBar({ state, navigation }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  const { t } = useI18n();

  return (
    <View
      style={[
        styles.bar,
        { height: layout.tabBarHeight + insets.bottom, paddingBottom: insets.bottom },
      ]}
    >
      {state.routes.map((route, index) => {
        const focused = state.index === index;
        const label = t(labelKeys[route.name] ?? route.name);
        const onPress = () => {
          const event = navigation.emit({
            type: 'tabPress',
            target: route.key,
            canPreventDefault: true,
          });
          if (!focused && !event.defaultPrevented) {
            navigation.navigate(route.name);
          }
        };

        return (
          <Pressable
            key={route.key}
            onPress={onPress}
            accessibilityRole="tab"
            accessibilityState={{ selected: focused }}
            accessibilityLabel={label}
            style={styles.item}
          >
            <View style={[styles.indicator, focused && styles.indicatorActive]} />
            <Icon
              name={icons[route.name] ?? 'home'}
              size={22}
              color={focused ? colors.acc : colors.ink3}
              strokeWidth={focused ? 2 : 1.6}
            />
            <Text
              style={[styles.label, focused && styles.labelActive]}
              numberOfLines={1}
              allowFontScaling={false}
            >
              {label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'stretch',
    borderTopWidth: 1,
    borderTopColor: colors.bd,
    backgroundColor: colors.sur,
  },
  item: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 3 },
  indicator: {
    position: 'absolute',
    top: 0,
    width: 32,
    height: 3,
    borderBottomLeftRadius: 3,
    borderBottomRightRadius: 3,
    backgroundColor: 'transparent',
  },
  indicatorActive: { backgroundColor: colors.acc },
  label: { fontSize: 11, fontWeight: '500', color: colors.ink3 },
  labelActive: { color: colors.acc, fontWeight: '700' },
});
