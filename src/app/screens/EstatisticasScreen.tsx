import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useI18n } from '../../core/i18n';
import { colors, radius, spacing } from '../../core/theme';
import { Screen, TopBar } from '../../core/ui';
import type { RootStackParamList } from '../navigation/types';
import { ComunidadeEstatisticas } from './stats/ComunidadeEstatisticas';
import { LigasComparacao } from './stats/LigasComparacao';
import { MinhasEstatisticas } from './stats/MinhasEstatisticas';

type Props = NativeStackScreenProps<RootStackParamList, 'Estatisticas'>;

type Aba = 'mine' | 'community' | 'leagues';
const ABAS: Aba[] = ['mine', 'community', 'leagues'];

/** Estatísticas do usuário (RF12, RF39, RF74), da comunidade (RF66) e das ligas (RF63). */
export function EstatisticasScreen({ navigation }: Props) {
  const { t } = useI18n();
  const [aba, setAba] = useState<Aba>('mine');

  return (
    <Screen
      header={
        <>
          <TopBar title={t('stats.title')} back="arrow" onBack={() => navigation.goBack()} />
          <View style={styles.segmented} accessibilityRole="tablist">
            {ABAS.map((item) => (
              <Pressable
                key={item}
                onPress={() => setAba(item)}
                accessibilityRole="tab"
                accessibilityState={{ selected: aba === item }}
                style={[styles.segment, aba === item && styles.segmentActive]}
              >
                <Text style={[styles.segmentLabel, aba === item && styles.segmentLabelActive]}>
                  {t(`stats.tabs.${item}`)}
                </Text>
              </Pressable>
            ))}
          </View>
        </>
      }
      contentStyle={styles.content}
    >
      {aba === 'mine' ? <MinhasEstatisticas /> : null}
      {aba === 'community' ? <ComunidadeEstatisticas /> : null}
      {aba === 'leagues' ? <LigasComparacao /> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  segmented: {
    flexDirection: 'row',
    marginHorizontal: spacing.xl,
    marginTop: spacing.md,
    padding: 3,
    borderRadius: radius.lg,
    backgroundColor: colors.sur2,
  },
  segment: {
    flex: 1,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 10,
  },
  segmentActive: { backgroundColor: colors.accStrong },
  segmentLabel: { fontSize: 13, fontWeight: '600', color: colors.ink2 },
  segmentLabelActive: { color: colors.onAcc },
  content: { paddingBottom: spacing.xxxl },
});
