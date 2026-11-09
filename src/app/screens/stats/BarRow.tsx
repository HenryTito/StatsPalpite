import { StyleSheet, Text, View } from 'react-native';

import { useI18n } from '../../../core/i18n';
import { colors, radius, spacing } from '../../../core/theme';

type Props = {
  label: string;
  /** Percentual de 0 a 100; null vira traço e barra vazia. */
  value: number | null;
  detail?: string;
  tone?: 'acc' | 'ok';
};

/** Linha "rótulo · valor" com barra horizontal de percentual. */
export function BarRow({ label, value, detail, tone = 'acc' }: Props) {
  // Formatação do idioma: "32,6%" em português, como no resto da tela.
  const { formatNumber } = useI18n();
  const width = value === null ? 0 : Math.max(0, Math.min(100, value));
  return (
    <View style={styles.row}>
      <View style={styles.legend}>
        <Text style={styles.label} numberOfLines={1}>
          {label}
        </Text>
        <Text style={styles.value}>
          {value === null ? '—' : `${formatNumber(Math.round(value * 10) / 10)}%`}
        </Text>
      </View>
      <View style={styles.track}>
        <View
          style={[
            styles.fill,
            { width: `${width}%`, backgroundColor: tone === 'ok' ? colors.ok : colors.acc },
          ]}
        />
      </View>
      {detail ? <Text style={styles.detail}>{detail}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { gap: 4 },
  legend: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.sm },
  label: { flex: 1, fontSize: 13, color: colors.ink },
  value: { fontSize: 13, fontWeight: '700', color: colors.ink },
  track: { height: 6, borderRadius: radius.pill, backgroundColor: colors.sur2, overflow: 'hidden' },
  fill: { height: 6, borderRadius: radius.pill },
  detail: { fontSize: 11, color: colors.ink3 },
});
