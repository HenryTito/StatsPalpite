import { useNavigation } from '@react-navigation/native';
import { Pressable, StyleSheet, Text } from 'react-native';

import { useI18n } from '../../core/i18n';
import { colors, spacing } from '../../core/theme';
import { Icon } from '../../core/ui';

type Props = { online: boolean; pending: number; flushing: boolean };

/**
 * Faixa de conexão (RF32) e de pendências (RF52), no topo de toda tela.
 * Tocar leva à tela de offline, onde dá para ver e mandar a fila.
 */
export function ConnectionBanner({ online, pending, flushing }: Props) {
  const { t } = useI18n();
  const navigation = useNavigation();

  const text = !online
    ? pending > 0
      ? `${t('offline.banner.offline')} · ${t('offline.banner.pending', { count: pending })}`
      : t('offline.banner.offline')
    : flushing
      ? t('offline.banner.sending')
      : t('offline.banner.pending', { count: pending });

  return (
    <Pressable
      onPress={() => navigation.navigate('Offline')}
      accessibilityRole="button"
      accessibilityLabel={text}
      style={[styles.strip, online ? styles.pending : styles.offline]}
    >
      <Icon
        name={online ? 'replay' : 'alert'}
        size={16}
        color={online ? colors.acc : colors.warn}
        strokeWidth={1.8}
      />
      <Text style={[styles.text, { color: online ? colors.acc : colors.warn }]} numberOfLines={1}>
        {text}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  strip: {
    minHeight: 36,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.xl,
  },
  offline: { backgroundColor: colors.warnBg },
  pending: { backgroundColor: colors.sur2 },
  text: { flex: 1, fontSize: 13, fontWeight: '600' },
});
