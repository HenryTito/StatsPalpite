import { StyleSheet, Text, View } from 'react-native';

import { isStale } from './domain/sync';
import { useI18n } from '../../core/i18n';
import { colors, radius, spacing } from '../../core/theme';

/**
 * Aviso de que a tela mostra a cópia local (RF05), e de que ela passou das
 * 48 horas (RF68): dado velho não serve para decidir um palpite.
 */
export function CachedNotice({ cachedAt }: { cachedAt: string | null }) {
  const { t, formatDate, formatTime } = useI18n();
  if (!cachedAt) return null;
  const when = `${formatDate(cachedAt)} ${formatTime(cachedAt)}`;
  const stale = isStale(cachedAt);

  return (
    <View style={[styles.box, stale && styles.stale]} accessibilityRole="alert">
      <Text style={styles.text}>{t('offline.cached.notice', { when })}</Text>
      {stale ? <Text style={[styles.text, styles.bold]}>{t('offline.cached.stale')}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { backgroundColor: colors.sur2, borderRadius: radius.lg, padding: 14, gap: spacing.xs },
  stale: { backgroundColor: colors.warnBg },
  text: { fontSize: 13, color: colors.warn, lineHeight: 19 },
  bold: { fontWeight: '600' },
});
