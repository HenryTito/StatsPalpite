import { StyleSheet, Text, View } from 'react-native';

import { BarRow } from './BarRow';
import { useAsync } from '../../../core/hooks/useAsync';
import { useI18n } from '../../../core/i18n';
import { colors, radius, spacing } from '../../../core/theme';
import { AsyncBoundary, SectionTitle, StatTile } from '../../../core/ui';
import { statsRepository } from '../../../infrastructure/repositories/apiRepositories';

/** Aba "Comunidade": números globais (RF66). */
export function ComunidadeEstatisticas() {
  const { t, formatNumber } = useI18n();
  const { data, loading, error, reload } = useAsync(() => statsRepository.community(), []);
  const percent = (value: number | null) => (value === null ? '—' : `${formatNumber(value)}%`);

  return (
    <AsyncBoundary loading={loading} error={error} hasData={data !== null} onRetry={reload}>
      {data ? (
        <View style={styles.body}>
          <View style={styles.tiles}>
            <StatTile
              label={t('stats.community.users')}
              value={formatNumber(data.users)}
              size="lg"
            />
            <StatTile
              label={t('stats.community.active')}
              value={formatNumber(data.activeUsers)}
              size="lg"
            />
            <StatTile
              label={t('stats.community.predictions')}
              value={formatNumber(data.predictions)}
              size="lg"
            />
          </View>
          <View style={styles.tiles}>
            <StatTile label={t('stats.community.hitRate')} value={percent(data.hitRate)} />
            <StatTile label={t('stats.community.exact')} value={formatNumber(data.exactScores)} />
            <StatTile
              label={t('stats.community.avgStake')}
              value={data.averageStake === null ? '—' : formatNumber(data.averageStake)}
            />
          </View>

          <SectionTitle style={styles.section}>{t('stats.community.choices')}</SectionTitle>
          <View style={styles.card}>
            {data.choices.map((row) => (
              <BarRow
                key={row.choice}
                label={t(`stats.choice.${row.choice}`)}
                value={row.share}
                detail={`${t('stats.hitRate')} ${percent(row.hitRate)}`}
              />
            ))}
          </View>

          <SectionTitle style={styles.section}>{t('stats.community.topLeagues')}</SectionTitle>
          <View style={styles.card}>
            {data.topLeagues.length ? (
              data.topLeagues.map((league, index) => (
                <View key={league.id} style={styles.league}>
                  <Text style={styles.rank}>{index + 1}</Text>
                  <View style={styles.leagueBody}>
                    <Text style={styles.leagueName} numberOfLines={1}>
                      {league.name}
                    </Text>
                    <Text style={styles.leagueDetail}>
                      {t('stats.community.predictionsCount', { count: league.predictions })} ·{' '}
                      {t('stats.hitRate')} {percent(league.hitRate)}
                    </Text>
                  </View>
                </View>
              ))
            ) : (
              <Text style={styles.muted}>{t('stats.noData')}</Text>
            )}
          </View>
        </View>
      ) : null}
    </AsyncBoundary>
  );
}

const styles = StyleSheet.create({
  body: { gap: spacing.md },
  section: { marginTop: spacing.sm },
  tiles: { flexDirection: 'row', gap: 10 },
  card: {
    backgroundColor: colors.sur2,
    borderRadius: radius.lg,
    padding: spacing.md,
    gap: spacing.md,
  },
  muted: { fontSize: 13, color: colors.ink2, textAlign: 'center' },
  league: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  rank: { width: 20, fontSize: 15, fontWeight: '700', color: colors.acc },
  leagueBody: { flex: 1 },
  leagueName: { fontSize: 14, fontWeight: '600', color: colors.ink },
  leagueDetail: { fontSize: 12, color: colors.ink3, marginTop: 2 },
});
