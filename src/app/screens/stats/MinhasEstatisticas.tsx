import { StyleSheet, Text, View } from 'react-native';

import { BarRow } from './BarRow';
import { PerformanceBars } from './PerformanceBars';
import type { SegmentForecast } from '../../../core/api/types';
import { useAsync } from '../../../core/hooks/useAsync';
import { useI18n } from '../../../core/i18n';
import { colors, radius, spacing } from '../../../core/theme';
import { AsyncBoundary, SectionTitle, StatTile } from '../../../core/ui';
import { statsRepository } from '../../../infrastructure/repositories/apiRepositories';

type ForecastRow = SegmentForecast['league'][number];

/** Aba "Minhas": desempenho (RF12), acerto (RF39) e previsão por segmento (RF74). */
export function MinhasEstatisticas() {
  const { t, formatNumber } = useI18n();
  const { data, loading, error, reload } = useAsync(async () => {
    const [performance, accuracy, forecast] = await Promise.all([
      statsRepository.performance(7),
      statsRepository.accuracy(),
      statsRepository.forecast(),
    ]);
    return { performance, accuracy, forecast };
  }, []);

  /** Rótulo legível de cada segmento: escolha traduzida, faixa de aposta em pontos. */
  const segmentLabel = (segment: string, row: ForecastRow) => {
    if (segment === 'choice') return t(`stats.choice.${row.key}`);
    if (segment === 'stakeBand') return t('stats.segment.stakeLabel', { band: row.label });
    return row.label;
  };

  const percent = (value: number | null) => (value === null ? '—' : `${formatNumber(value)}%`);

  return (
    <AsyncBoundary loading={loading} error={error} hasData={data !== null} onRetry={reload}>
      {data ? (
        <View style={styles.body}>
          <SectionTitle>{t('stats.performance')}</SectionTitle>
          <View style={styles.tiles}>
            <StatTile
              label={t('stats.points')}
              value={formatNumber(data.performance.totals.points)}
            />
            <StatTile
              label={t('stats.settled')}
              value={formatNumber(data.performance.totals.settled)}
            />
            <StatTile label={t('stats.hitRate')} value={percent(data.performance.totals.hitRate)} />
          </View>
          <View style={styles.card}>
            {data.performance.totals.settled > 0 ? (
              <PerformanceBars series={data.performance.series} />
            ) : (
              <Text style={styles.muted}>{t('stats.performanceEmpty')}</Text>
            )}
          </View>

          <SectionTitle style={styles.section}>{t('stats.byChoice')}</SectionTitle>
          <View style={styles.tiles}>
            <StatTile label={t('stats.won')} value={formatNumber(data.accuracy.overall.won)} />
            <StatTile label={t('stats.exact')} value={formatNumber(data.accuracy.overall.exact)} />
            <StatTile label={t('stats.hitRate')} value={percent(data.accuracy.overall.hitRate)} />
          </View>
          <View style={styles.card}>
            {data.accuracy.byChoice.map((row) => (
              <BarRow
                key={row.key}
                label={t(`stats.choice.${row.key}`)}
                value={row.hitRate}
                detail={`${row.won}/${row.settled}`}
                tone="ok"
              />
            ))}
          </View>

          <SectionTitle style={styles.section}>{t('stats.byLeague')}</SectionTitle>
          <View style={styles.card}>
            {data.accuracy.byLeague.length ? (
              data.accuracy.byLeague.map((row) => (
                <BarRow
                  key={row.key}
                  label={row.label}
                  value={row.hitRate}
                  detail={`${row.won}/${row.settled} · ${formatNumber(row.points)} ${t('ranking.points')}`}
                />
              ))
            ) : (
              <Text style={styles.muted}>{t('stats.noData')}</Text>
            )}
          </View>

          <SectionTitle style={styles.section}>{t('stats.forecast')}</SectionTitle>
          <Text style={styles.hint}>{t('stats.forecastHint')}</Text>
          <View style={styles.callouts}>
            {data.forecast.strongest ? (
              <Callout
                title={t('stats.strongest')}
                label={segmentLabel(data.forecast.strongest.segment, data.forecast.strongest)}
                value={t('stats.expected', { value: data.forecast.strongest.expectedHitRate })}
                tone="ok"
              />
            ) : null}
            {data.forecast.weakest ? (
              <Callout
                title={t('stats.weakest')}
                label={segmentLabel(data.forecast.weakest.segment, data.forecast.weakest)}
                value={t('stats.expected', { value: data.forecast.weakest.expectedHitRate })}
                tone="dan"
              />
            ) : null}
          </View>
          {(['league', 'choice', 'stakeBand'] as const).map((segment) =>
            data.forecast[segment].length ? (
              <View key={segment} style={styles.card}>
                <Text style={styles.cardTitle}>{t(`stats.segment.${segment}`)}</Text>
                {data.forecast[segment].map((row) => (
                  <View key={row.key} style={styles.forecastRow}>
                    <Text style={styles.forecastLabel} numberOfLines={1}>
                      {segmentLabel(segment, row)}
                    </Text>
                    <View style={styles.forecastValues}>
                      <Text style={styles.forecastExpected}>
                        {t('stats.expected', { value: row.expectedHitRate })}
                      </Text>
                      <Text style={styles.forecastDetail}>
                        {t('stats.real', { value: percent(row.hitRate) })} · {row.settled}
                        {row.returnPerPoint !== null
                          ? ` · ${t('stats.returnPerPoint', { value: row.returnPerPoint })}`
                          : ''}
                      </Text>
                    </View>
                  </View>
                ))}
              </View>
            ) : null,
          )}
        </View>
      ) : null}
    </AsyncBoundary>
  );
}

function Callout({
  title,
  label,
  value,
  tone,
}: {
  title: string;
  label: string;
  value: string;
  tone: 'ok' | 'dan';
}) {
  const color = tone === 'ok' ? colors.ok : colors.dan;
  const background = tone === 'ok' ? colors.okBg : colors.danBg;
  return (
    <View style={[styles.callout, { backgroundColor: background }]}>
      <Text style={[styles.calloutTitle, { color }]}>{title}</Text>
      <Text style={styles.calloutLabel} numberOfLines={2}>
        {label}
      </Text>
      <Text style={[styles.calloutValue, { color }]}>{value}</Text>
    </View>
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
  cardTitle: { fontSize: 13, fontWeight: '700', color: colors.ink2 },
  muted: { fontSize: 13, color: colors.ink2, textAlign: 'center', paddingVertical: spacing.md },
  hint: { fontSize: 12, color: colors.ink3 },
  callouts: { flexDirection: 'row', gap: 10 },
  callout: { flex: 1, borderRadius: radius.lg, padding: spacing.md, gap: 4 },
  calloutTitle: { fontSize: 11, fontWeight: '700', textTransform: 'uppercase' },
  calloutLabel: { fontSize: 14, fontWeight: '700', color: colors.ink },
  calloutValue: { fontSize: 12, fontWeight: '600' },
  forecastRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.sm,
  },
  forecastLabel: { flex: 1, fontSize: 13, color: colors.ink },
  forecastValues: { alignItems: 'flex-end' },
  forecastExpected: { fontSize: 13, fontWeight: '700', color: colors.acc },
  forecastDetail: { fontSize: 11, color: colors.ink3 },
});
