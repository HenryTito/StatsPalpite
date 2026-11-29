import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { LivePickChoice, LivePickTally } from '../../../core/api/complementares';
import { useI18n } from '../../../core/i18n';
import { colors, radius, spacing } from '../../../core/theme';
import { SectionTitle } from '../../../core/ui';

type Props = {
  homeTeam: string;
  awayTeam: string;
  picks: LivePickTally | null;
  enabled: boolean;
  onPick: (pick: LivePickChoice) => void;
  error?: string | null;
};

/** "Quem marca o próximo gol?" (RF51): três opções com a divisão da galera em tempo real. */
export function PalpiteAoVivo({ homeTeam, awayTeam, picks, enabled, onPick, error }: Props) {
  const { t } = useI18n();
  const opcoes: { key: LivePickChoice; label: string }[] = [
    { key: 'home', label: homeTeam },
    { key: 'none', label: t('live.none') },
    { key: 'away', label: awayTeam },
  ];

  return (
    <View style={styles.box}>
      <SectionTitle>{t('live.pickTitle')}</SectionTitle>
      <Text style={styles.hint}>{enabled ? t('live.pickHint') : t('live.notLive')}</Text>
      {opcoes.map((opcao) => {
        const escolhida = picks?.myPick === opcao.key;
        const percentual = picks?.percentages[opcao.key] ?? 0;
        return (
          <Pressable
            key={opcao.key}
            onPress={enabled ? () => onPick(opcao.key) : undefined}
            disabled={!enabled}
            accessibilityRole="button"
            accessibilityState={{ selected: escolhida, disabled: !enabled }}
            accessibilityLabel={`${opcao.label}, ${percentual}%`}
            style={[styles.option, escolhida && styles.optionSelected, !enabled && styles.disabled]}
          >
            <View style={[styles.bar, { width: `${percentual}%` }]} />
            <Text style={[styles.label, escolhida && styles.labelSelected]} numberOfLines={1}>
              {opcao.label}
              {escolhida ? ` · ${t('live.yourPick')}` : ''}
            </Text>
            <Text style={styles.percent}>{percentual}%</Text>
          </Pressable>
        );
      })}
      {picks ? <Text style={styles.votes}>{t('live.votes', { count: picks.total })}</Text> : null}
      {error ? <Text style={styles.error}>{t('live.failed')}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: spacing.sm },
  hint: { fontSize: 12, color: colors.ink3 },
  option: {
    height: 46,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.bd,
    backgroundColor: colors.sur2,
    overflow: 'hidden',
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.md,
  },
  optionSelected: { borderColor: colors.acc },
  disabled: { opacity: 0.6 },
  bar: { position: 'absolute', left: 0, top: 0, bottom: 0, backgroundColor: colors.accBg },
  label: { flex: 1, fontSize: 14, color: colors.ink, fontWeight: '500' },
  labelSelected: { color: colors.acc, fontWeight: '700' },
  percent: { fontSize: 14, fontWeight: '700', color: colors.ink },
  votes: { fontSize: 12, color: colors.ink3, textAlign: 'right' },
  error: { fontSize: 12, color: colors.dan },
});
