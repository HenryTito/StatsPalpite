import { StyleSheet, Text, View } from 'react-native';

import { Icon, type IconName } from './Icon';
import { colors, radius, spacing } from '../theme';

export type TimelineTone = 'ok' | 'warn' | 'danger' | 'accent' | 'neutral';

export type TimelineItem = {
  id: string;
  /** Rótulo curto da coluna de tempo: "45+2'", "mar 26". */
  time?: string;
  icon?: IconName;
  /** Ícone preenchido, como o cartão. */
  iconFilled?: boolean;
  tone?: TimelineTone;
  title: string;
  subtitle?: string | null;
  /**
   * Lado do lance: com algum item lateral, a linha vira central e cada lance
   * cai do lado do seu time (mandante à esquerda), como numa transmissão.
   */
  side?: 'left' | 'right';
  /** Selo à direita do título, ex.: placar parcial "2 x 1". */
  badge?: string | null;
};

type Props = {
  items: TimelineItem[];
  emptyMessage?: string;
};

const TONS: Record<TimelineTone, { color: string; background: string }> = {
  ok: { color: colors.ok, background: colors.okBg },
  warn: { color: colors.warn, background: colors.warnBg },
  danger: { color: colors.dan, background: colors.danBg },
  accent: { color: colors.acc, background: colors.accBg },
  neutral: { color: colors.ink2, background: colors.sur2 },
};

const MARCADOR = 28;

/**
 * Linha do tempo vertical e genérica (B051). Usada nos lances ao vivo (RF22),
 * no resumo do fim de jogo (RF81) e no confronto direto (RF44).
 */
export function Timeline({ items, emptyMessage }: Props) {
  if (!items.length) {
    return emptyMessage ? <Text style={styles.empty}>{emptyMessage}</Text> : null;
  }

  const lateral = items.some((item) => item.side);

  return (
    <View style={styles.list}>
      {items.map((item, index) => {
        const tom = TONS[item.tone ?? 'neutral'];
        const ultimo = index === items.length - 1;

        const marcador = (
          <View style={styles.markerColumn}>
            <View style={[styles.marker, { backgroundColor: tom.background }]}>
              {item.icon ? (
                <Icon
                  name={item.icon}
                  size={16}
                  color={tom.color}
                  fill={item.iconFilled ? tom.color : 'none'}
                  strokeWidth={1.8}
                />
              ) : (
                <View style={[styles.dot, { backgroundColor: tom.color }]} />
              )}
            </View>
            {!ultimo ? <View style={styles.spine} /> : null}
          </View>
        );

        const conteudo = (alinhamento: 'left' | 'right') => (
          <View style={[styles.body, alinhamento === 'right' && styles.bodyRight]}>
            <View style={[styles.titleRow, alinhamento === 'right' && styles.titleRowRight]}>
              <Text style={styles.title} numberOfLines={2}>
                {item.title}
              </Text>
              {item.badge ? (
                <View style={styles.badge}>
                  <Text style={styles.badgeText}>{item.badge}</Text>
                </View>
              ) : null}
            </View>
            {item.subtitle ? (
              <Text
                style={[styles.subtitle, alinhamento === 'right' && styles.textRight]}
                numberOfLines={2}
              >
                {item.subtitle}
              </Text>
            ) : null}
          </View>
        );

        if (!lateral) {
          return (
            <View
              key={item.id}
              style={styles.row}
              accessible
              accessibilityLabel={[item.time, item.title, item.badge, item.subtitle]
                .filter(Boolean)
                .join(', ')}
            >
              <Text style={styles.time}>{item.time ?? ''}</Text>
              {marcador}
              {conteudo('left')}
            </View>
          );
        }

        // Linha central: o lance do mandante à esquerda, o do visitante à direita.
        const direita = item.side === 'right';
        return (
          <View
            key={item.id}
            style={styles.row}
            accessible
            accessibilityLabel={[item.time, item.title, item.badge, item.subtitle]
              .filter(Boolean)
              .join(', ')}
          >
            <View style={styles.half}>{!direita ? conteudo('right') : null}</View>
            <View style={styles.centerColumn}>
              <Text style={styles.centerTime}>{item.time ?? ''}</Text>
              {marcador}
            </View>
            <View style={styles.half}>{direita ? conteudo('left') : null}</View>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: 0 },
  empty: { fontSize: 13, color: colors.ink3 },
  row: { flexDirection: 'row', alignItems: 'stretch', gap: spacing.sm },
  time: { width: 44, fontSize: 12, color: colors.ink3, paddingTop: 6, textAlign: 'right' },
  markerColumn: { alignItems: 'center', width: MARCADOR },
  marker: {
    width: MARCADOR,
    height: MARCADOR,
    borderRadius: MARCADOR / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dot: { width: 8, height: 8, borderRadius: 4 },
  spine: { flex: 1, width: 2, minHeight: 12, backgroundColor: colors.bd },
  body: { flex: 1, paddingTop: 4, paddingBottom: spacing.md, gap: 2 },
  bodyRight: { alignItems: 'flex-end' },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexWrap: 'wrap' },
  titleRowRight: { justifyContent: 'flex-end' },
  title: { fontSize: 14, fontWeight: '600', color: colors.ink, flexShrink: 1 },
  subtitle: { fontSize: 12, color: colors.ink3 },
  textRight: { textAlign: 'right' },
  badge: {
    backgroundColor: colors.sur2,
    borderRadius: radius.sm,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  badgeText: { fontSize: 12, fontWeight: '700', color: colors.ink },
  half: { flex: 1 },
  centerColumn: { alignItems: 'center', width: 44 },
  centerTime: { fontSize: 11, color: colors.ink3, marginBottom: 2 },
});
