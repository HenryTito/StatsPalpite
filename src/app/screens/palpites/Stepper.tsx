import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, radius } from '../../../core/theme';
import { Icon } from '../../../core/ui';

type Props = {
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
  /** Rótulo lido pelo leitor de tela, ex.: "Gols do mandante". */
  label: string;
  compact?: boolean;
};

/** Seletor de inteiro com − e +; usado no placar e na aposta do palpite múltiplo. */
export function Stepper({ value, min, max, onChange, label, compact = false }: Props) {
  const size = compact ? 30 : 38;
  const button = (delta: -1 | 1) => {
    const next = value + delta;
    const disabled = next < min || next > max;
    return (
      <Pressable
        onPress={disabled ? undefined : () => onChange(next)}
        disabled={disabled}
        hitSlop={6}
        accessibilityRole="button"
        accessibilityLabel={`${label} ${delta > 0 ? '+1' : '−1'}`}
        style={[styles.button, { width: size, height: size }, disabled && styles.disabled]}
      >
        <Icon
          name={delta > 0 ? 'plus' : 'minus'}
          size={compact ? 16 : 18}
          color={disabled ? colors.ink3 : colors.acc}
          strokeWidth={2}
        />
      </Pressable>
    );
  };

  return (
    <View
      style={styles.root}
      accessibilityRole="adjustable"
      accessibilityLabel={label}
      accessibilityValue={{ min, max, now: value }}
    >
      {button(-1)}
      <Text style={[styles.value, compact && styles.valueCompact]}>{value}</Text>
      {button(1)}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  button: {
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.accLine,
    backgroundColor: colors.accBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  disabled: { borderColor: colors.bd, backgroundColor: colors.sur2 },
  value: { minWidth: 28, textAlign: 'center', fontSize: 22, fontWeight: '700', color: colors.ink },
  valueCompact: { minWidth: 22, fontSize: 16 },
});
