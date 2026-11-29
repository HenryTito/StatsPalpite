import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useI18n } from '../../core/i18n';
import { colors, radius, spacing } from '../../core/theme';
import { Button, Icon, type IconName } from '../../core/ui';
import { markOnboardingSeen } from '../../modules/onboarding/onboarding';
import type { RootStackParamList } from '../navigation/types';

type Props = NativeStackScreenProps<RootStackParamList, 'Onboarding'>;

type Passo = 'pick' | 'stake' | 'analysis' | 'community';
const PASSOS: Passo[] = ['pick', 'stake', 'analysis', 'community'];
const ICONES: Record<Passo, IconName> = {
  pick: 'target',
  stake: 'ticket',
  analysis: 'chart',
  community: 'users',
};

/**
 * Tutorial da primeira execução (RF33). Interativo nos dois primeiros passos:
 * a pessoa escolhe um lado e mexe na aposta, e vê o que ganharia, antes de
 * fazer o primeiro palpite de verdade.
 */
export function OnboardingScreen({ navigation }: Props) {
  const { t } = useI18n();
  const insets = useSafeAreaInsets();
  const [indice, setIndice] = useState(0);
  const [escolha, setEscolha] = useState<'home' | 'draw' | 'away' | null>(null);
  const [aposta, setAposta] = useState(5);

  const passo = PASSOS[indice] ?? 'pick';
  const ultimo = indice === PASSOS.length - 1;

  const concluir = async () => {
    await markOnboardingSeen();
    navigation.goBack();
  };

  return (
    <View
      style={[
        styles.root,
        { paddingTop: insets.top + spacing.md, paddingBottom: insets.bottom + spacing.lg },
      ]}
    >
      <View style={styles.top}>
        <Text style={styles.step}>
          {t('onboarding.step', { current: indice + 1, total: PASSOS.length })}
        </Text>
        <Pressable onPress={concluir} hitSlop={10} accessibilityRole="button">
          <Text style={styles.skip}>{t('onboarding.skip')}</Text>
        </Pressable>
      </View>

      <View style={styles.body}>
        <View style={styles.icon}>
          <Icon name={ICONES[passo]} size={40} color={colors.acc} />
        </View>
        <Text style={styles.title}>{t(`onboarding.${passo}.title`)}</Text>
        <Text style={styles.text}>{t(`onboarding.${passo}.body`)}</Text>

        {passo === 'pick' ? (
          <View style={styles.demo}>
            <View style={styles.choices}>
              {(['home', 'draw', 'away'] as const).map((opcao) => (
                <Pressable
                  key={opcao}
                  onPress={() => setEscolha(opcao)}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: escolha === opcao }}
                  style={[styles.choice, escolha === opcao && styles.choiceOn]}
                >
                  <Text style={[styles.choiceText, escolha === opcao && styles.choiceTextOn]}>
                    {t(`onboarding.pick.${opcao}`)}
                  </Text>
                </Pressable>
              ))}
            </View>
            {escolha ? (
              <Text style={styles.feedback}>
                {t('onboarding.pick.chosen', { choice: t(`onboarding.pick.${escolha}`) })}
              </Text>
            ) : null}
          </View>
        ) : null}

        {passo === 'stake' ? (
          <View style={styles.demo}>
            <View style={styles.stepper}>
              <Pressable
                onPress={() => setAposta((valor) => Math.max(1, valor - 1))}
                accessibilityRole="button"
                accessibilityLabel="-"
                style={styles.stepButton}
              >
                <Icon name="minus" size={20} color={colors.ink} />
              </Pressable>
              <Text style={styles.stake}>{aposta}</Text>
              <Pressable
                onPress={() => setAposta((valor) => Math.min(10, valor + 1))}
                accessibilityRole="button"
                accessibilityLabel="+"
                style={styles.stepButton}
              >
                <Icon name="plus" size={20} color={colors.ink} />
              </Pressable>
            </View>
            <Text style={styles.feedback}>
              {t('onboarding.stake.payout', { winner: aposta * 2, exact: aposta * 5 })}
            </Text>
          </View>
        ) : null}
      </View>

      <View style={styles.dots}>
        {PASSOS.map((item, posicao) => (
          <View key={item} style={[styles.dot, posicao === indice && styles.dotOn]} />
        ))}
      </View>
      <Button
        label={ultimo ? t('onboarding.start') : t('onboarding.next')}
        onPress={ultimo ? concluir : () => setIndice((valor) => valor + 1)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.sur, paddingHorizontal: spacing.xl, gap: spacing.lg },
  top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  step: { fontSize: 12, color: colors.ink3 },
  skip: { fontSize: 14, fontWeight: '600', color: colors.acc },
  body: { flex: 1, justifyContent: 'center', gap: spacing.md },
  icon: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: colors.accBg,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
    marginBottom: spacing.sm,
  },
  title: { fontSize: 24, fontWeight: '700', color: colors.ink, textAlign: 'center' },
  text: { fontSize: 15, lineHeight: 22, color: colors.ink2, textAlign: 'center' },
  demo: { gap: spacing.md, marginTop: spacing.md },
  choices: { flexDirection: 'row', gap: spacing.sm },
  choice: {
    flex: 1,
    height: 52,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.bd,
    backgroundColor: colors.sur2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  choiceOn: { backgroundColor: colors.accStrong, borderColor: colors.accStrong },
  choiceText: { fontSize: 14, fontWeight: '600', color: colors.ink },
  choiceTextOn: { color: colors.onAcc },
  feedback: { fontSize: 14, fontWeight: '600', color: colors.ok, textAlign: 'center' },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xl,
  },
  stepButton: {
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: colors.bd2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stake: { fontSize: 40, fontWeight: '700', color: colors.ink, minWidth: 60, textAlign: 'center' },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: spacing.sm },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.bd2 },
  dotOn: { width: 24, backgroundColor: colors.acc },
});
