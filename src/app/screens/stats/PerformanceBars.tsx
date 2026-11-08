import { StyleSheet, Text, View } from 'react-native';

import type { Performance } from '../../../core/api/types';
import { useI18n } from '../../../core/i18n';
import { colors, spacing } from '../../../core/theme';

const CHART_HEIGHT = 120;

/**
 * Pontos por dia nos últimos 7 dias (RF12), em colunas. Colunas e não linha:
 * cada dia é um total independente, e um dia zerado precisa aparecer zerado,
 * não como um ponto intermediário de uma reta.
 */
export function PerformanceBars({ series }: { series: Performance['series'] }) {
  const { formatDate } = useI18n();
  const max = Math.max(1, ...series.map((day) => day.points));

  return (
    <View style={styles.chart} accessibilityRole="image">
      {series.map((day) => {
        const height = Math.round((day.points / max) * CHART_HEIGHT);
        return (
          <View key={day.date} style={styles.column}>
            <Text style={styles.points}>{day.points > 0 ? day.points : ''}</Text>
            <View style={styles.track}>
              <View
                style={[
                  styles.bar,
                  { height: Math.max(day.settled > 0 ? 3 : 0, height) },
                  day.won === 0 && day.settled > 0 && styles.barMiss,
                ]}
              />
            </View>
            <Text style={styles.rate}>
              {day.hitRate === null ? '—' : `${Math.round(day.hitRate)}%`}
            </Text>
            <Text style={styles.day}>
              {formatDate(`${day.date}T12:00:00Z`, { weekday: 'short' }).replace('.', '')}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  chart: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.sm },
  column: { flex: 1, alignItems: 'center', gap: 4 },
  points: { fontSize: 11, fontWeight: '700', color: colors.acc, height: 14 },
  track: { height: CHART_HEIGHT, width: '100%', justifyContent: 'flex-end' },
  bar: { width: '100%', backgroundColor: colors.acc, borderRadius: 4 },
  barMiss: { backgroundColor: colors.dan },
  rate: { fontSize: 10, color: colors.ink2 },
  day: { fontSize: 11, color: colors.ink3, textTransform: 'capitalize' },
});
