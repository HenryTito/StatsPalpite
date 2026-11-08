import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { ApiError } from '../../../core/api/ApiError';
import type { LeagueComparison } from '../../../core/api/types';
import { useAsync } from '../../../core/hooks/useAsync';
import { useI18n } from '../../../core/i18n';
import { colors, radius, spacing } from '../../../core/theme';
import {
  AsyncBoundary,
  Chip,
  ComparisonPanel,
  SectionTitle,
  type ComparisonMetric,
} from '../../../core/ui';
import {
  matchRepository,
  statsRepository,
} from '../../../infrastructure/repositories/apiRepositories';

type Metrics = LeagueComparison['leagues'][number]['metrics'];

/** Métricas comparadas, na ordem da tela. Sem-gol é a única em que menos não é pior nem melhor. */
const METRICS: (keyof Metrics)[] = [
  'goalsPerMatch',
  'homeWinRate',
  'drawRate',
  'awayWinRate',
  'over25Rate',
  'bothScoreRate',
  'cleanSheetRate',
];

/** Aba "Ligas": as mesmas métricas lado a lado para duas ligas (RF63). */
export function LigasComparacao() {
  const { t } = useI18n();
  const leagues = useAsync(() => matchRepository.leagues(), []);
  const [selected, setSelected] = useState<string[]>([]);
  const [comparison, setComparison] = useState<LeagueComparison | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);

  // Começa com as duas primeiras ligas, para a aba não abrir vazia.
  useEffect(() => {
    const list = leagues.data?.leagues ?? [];
    if (selected.length === 0 && list.length >= 2) setSelected([list[0]!.id, list[1]!.id]);
  }, [leagues.data, selected.length]);

  useEffect(() => {
    const [a, b] = selected;
    if (!a || !b) {
      setComparison(null);
      return undefined;
    }
    let cancelled = false;
    setLoading(true);
    statsRepository
      .compareLeagues(a, b)
      .then((result) => {
        if (cancelled) return;
        setComparison(result);
        setError(null);
      })
      .catch(
        (caught) =>
          !cancelled && setError(caught instanceof ApiError ? caught : ApiError.offline()),
      )
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [selected]);

  /** Tocar numa liga a seleciona; com duas já marcadas, a mais antiga sai. */
  const toggle = (id: string) =>
    setSelected((current) => {
      if (current.includes(id)) return current.filter((item) => item !== id);
      return [...current, id].slice(-2);
    });

  const [home, away] = comparison?.leagues ?? [];
  const metrics: ComparisonMetric[] =
    home && away
      ? METRICS.map((key) => ({
          label: t(`stats.leagues.${key}`),
          home: home.metrics[key],
          away: away.metrics[key],
        }))
      : [];

  return (
    <AsyncBoundary
      loading={leagues.loading}
      error={leagues.error}
      hasData={leagues.data !== null}
      onRetry={leagues.reload}
    >
      <View style={styles.body}>
        <SectionTitle>{t('stats.leagues.pick')}</SectionTitle>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chips}
        >
          {(leagues.data?.leagues ?? []).map((league) => (
            <Chip
              key={league.id}
              label={league.name}
              selected={selected.includes(league.id)}
              onPress={() => toggle(league.id)}
            />
          ))}
        </ScrollView>

        {selected.length < 2 ? (
          <Text style={styles.muted}>{t('stats.leagues.needTwo')}</Text>
        ) : (
          <AsyncBoundary
            loading={loading}
            error={error}
            hasData={comparison !== null}
            onRetry={() => setSelected([...selected])}
          >
            {home && away ? (
              <View style={styles.card}>
                <View style={styles.header}>
                  <View style={styles.side}>
                    <Text style={styles.name} numberOfLines={2}>
                      {home.name}
                    </Text>
                    <Text style={styles.matches}>
                      {t('stats.leagues.matches', { count: home.matches })}
                    </Text>
                  </View>
                  <View style={[styles.side, styles.sideRight]}>
                    <Text style={[styles.name, styles.right]} numberOfLines={2}>
                      {away.name}
                    </Text>
                    <Text style={[styles.matches, styles.right]}>
                      {t('stats.leagues.matches', { count: away.matches })}
                    </Text>
                  </View>
                </View>
                <ComparisonPanel metrics={metrics} />
              </View>
            ) : null}
          </AsyncBoundary>
        )}
      </View>
    </AsyncBoundary>
  );
}

const styles = StyleSheet.create({
  body: { gap: spacing.md },
  chips: { gap: spacing.sm, paddingVertical: 2 },
  muted: { fontSize: 13, color: colors.ink2, textAlign: 'center', marginTop: spacing.lg },
  card: {
    backgroundColor: colors.sur2,
    borderRadius: radius.lg,
    padding: spacing.md,
    gap: spacing.md,
  },
  header: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.md },
  side: { flex: 1 },
  sideRight: { alignItems: 'flex-end' },
  name: { fontSize: 14, fontWeight: '700', color: colors.ink },
  right: { textAlign: 'right' },
  matches: { fontSize: 11, color: colors.ink3, marginTop: 2 },
});
