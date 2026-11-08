import { StyleSheet, Text, View } from 'react-native';

import type { Budget } from '../../../core/api/types';
import { useI18n } from '../../../core/i18n';
import { colors, radius, spacing } from '../../../core/theme';
import { avaliarOrcamento } from '../../../modules/palpites/domain/regrasPalpite';

type Props = {
  budget: Budget;
  /** Pontos que o usuário está prestes a apostar, desenhados por cima do já usado. */
  stake: number;
};

/** Barra do orçamento diário (RF47): usado, o que esta aposta ocupa e o restante. */
export function BudgetBar({ budget, stake }: Props) {
  const { t, formatTime } = useI18n();
  const situacao = avaliarOrcamento(budget, stake);

  return (
    <View style={styles.root}>
      <View style={styles.header}>
        <Text style={styles.title}>{t('budget.title')}</Text>
        <Text style={[styles.remaining, !situacao.cabe && styles.danger]}>
          {t('budget.remaining', { value: budget.remaining })}
        </Text>
      </View>
      <View style={styles.track}>
        <View style={[styles.used, { width: `${situacao.usado * 100}%` }]} />
        <View
          style={[
            situacao.cabe ? styles.reserved : styles.reservedOver,
            { width: `${situacao.reservado * 100}%` },
          ]}
        />
      </View>
      <View style={styles.header}>
        <Text style={styles.caption}>
          {t('budget.summary', { used: budget.used, limit: budget.limit })}
        </Text>
        <Text style={styles.caption}>
          {t('budget.resetsAt', { time: formatTime(budget.resetsAt) })}
        </Text>
      </View>
      {!situacao.cabe ? (
        <Text style={styles.warning}>
          {t('prediction.overBudget', { value: situacao.excedente })}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    gap: 6,
    backgroundColor: colors.sur2,
    borderRadius: radius.lg,
    padding: spacing.md,
  },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  title: { fontSize: 13, fontWeight: '600', color: colors.ink2 },
  remaining: { fontSize: 13, fontWeight: '700', color: colors.ok },
  danger: { color: colors.dan },
  track: {
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.bd,
    overflow: 'hidden',
    flexDirection: 'row',
  },
  used: { height: '100%', backgroundColor: colors.ink3 },
  reserved: { height: '100%', backgroundColor: colors.acc },
  reservedOver: { height: '100%', backgroundColor: colors.dan },
  caption: { fontSize: 11, color: colors.ink3 },
  warning: { fontSize: 12, color: colors.dan, fontWeight: '600' },
});
