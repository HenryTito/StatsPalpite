import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { StyleSheet, Text, View } from 'react-native';

import { useAsync } from '../../core/hooks/useAsync';
import { useI18n } from '../../core/i18n';
import { colors, radius, spacing } from '../../core/theme';
import { AsyncBoundary, Icon, Screen, TopBar } from '../../core/ui';
import { gamificationRepository } from '../../infrastructure/repositories/sprint3Repositories';
import type { RootStackParamList } from '../navigation/types';

type Props = NativeStackScreenProps<RootStackParamList, 'Conquistas'>;

/**
 * Conquistas (RF19): o catálogo inteiro, com o que já foi ganho e quanto
 * falta para o resto. As regras vivem no motor do backend (B081); aqui só
 * título e descrição, pelo código.
 */
export function ConquistasScreen({ navigation }: Props) {
  const { t, formatDate } = useI18n();
  const { data, loading, error, reload } = useAsync(
    () => gamificationRepository.achievements(),
    [],
  );

  return (
    <Screen
      header={
        <TopBar title={t('achievements.title')} back="arrow" onBack={() => navigation.goBack()} />
      }
      contentStyle={styles.content}
    >
      <AsyncBoundary loading={loading} error={error} hasData={data !== null} onRetry={reload}>
        {data ? (
          <>
            <Text style={styles.summary}>
              {t('achievements.summary', { unlocked: data.unlockedCount, total: data.total })}
            </Text>
            {data.newlyUnlocked.length > 0 ? (
              <View style={styles.news}>
                <Text style={styles.newsText}>
                  {t('achievements.newlyUnlocked', { count: data.newlyUnlocked.length })}
                </Text>
              </View>
            ) : null}
            <View style={styles.grid}>
              {data.achievements.map((achievement) => (
                <View
                  key={achievement.code}
                  style={[styles.badge, !achievement.unlocked && styles.locked]}
                  accessibilityLabel={`${t(`achievements.items.${achievement.code}.title`)}, ${
                    achievement.unlocked ? '' : t('achievements.locked')
                  }`}
                >
                  <View style={[styles.medal, achievement.unlocked && styles.medalOn]}>
                    <Icon
                      name={achievement.unlocked ? 'trophy' : 'lock'}
                      size={22}
                      color={achievement.unlocked ? colors.onBrand : colors.ink3}
                    />
                  </View>
                  <Text style={styles.title}>
                    {t(`achievements.items.${achievement.code}.title`)}
                  </Text>
                  <Text style={styles.description}>
                    {t(`achievements.items.${achievement.code}.description`)}
                  </Text>
                  {achievement.unlocked && achievement.unlockedAt ? (
                    <Text style={styles.meta}>
                      {t('achievements.unlockedAt', { when: formatDate(achievement.unlockedAt) })}
                    </Text>
                  ) : (
                    <View style={styles.track}>
                      <View
                        style={[
                          styles.fill,
                          { width: `${Math.round(achievement.progress * 100)}%` },
                        ]}
                      />
                    </View>
                  )}
                </View>
              ))}
            </View>
          </>
        ) : null}
      </AsyncBoundary>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { paddingBottom: spacing.xxxl },
  summary: { fontSize: 15, fontWeight: '600', color: colors.ink },
  news: { backgroundColor: colors.okBg, borderRadius: radius.lg, padding: 12 },
  newsText: { color: colors.ok, fontWeight: '600', fontSize: 13 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  badge: {
    width: '47%',
    flexGrow: 1,
    backgroundColor: colors.sur2,
    borderRadius: radius.lg,
    padding: spacing.md,
    gap: 6,
  },
  locked: { opacity: 0.75 },
  medal: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.bd,
    alignItems: 'center',
    justifyContent: 'center',
  },
  medalOn: { backgroundColor: colors.brand },
  title: { fontSize: 14, fontWeight: '700', color: colors.ink },
  description: { fontSize: 12, color: colors.ink2, lineHeight: 17 },
  meta: { fontSize: 11, color: colors.ok },
  track: { height: 6, borderRadius: 3, backgroundColor: colors.bd, overflow: 'hidden' },
  fill: { height: 6, backgroundColor: colors.acc },
});
