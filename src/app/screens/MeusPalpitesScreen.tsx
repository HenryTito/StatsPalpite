import { useFocusEffect } from '@react-navigation/native';
import { useCallback, useRef, useState } from 'react';
import { Alert, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';

import { ApiError } from '../../core/api/ApiError';
import type { Prediction } from '../../core/api/types';
import { useAsync } from '../../core/hooks/useAsync';
import { useI18n } from '../../core/i18n';
import { colors, spacing } from '../../core/theme';
import { AsyncBoundary, Badge, BadgeTone, Card, Screen, TopBar } from '../../core/ui';
import { predictionRepository } from '../../infrastructure/repositories/apiRepositories';

type Aba = 'pending' | 'settled';

/** Selo de situação no canto do card. */
function statusBadge(
  prediction: Prediction,
  t: (key: string) => string,
): { label: string; tone: BadgeTone } {
  switch (prediction.status) {
    case 'pending':
      return { label: t('prediction.awaiting'), tone: 'warn' };
    case 'won':
      return { label: `+${prediction.pointsAwarded ?? 0} pts`, tone: 'ok' };
    case 'lost':
      return { label: `${prediction.pointsAwarded ?? 0} pts`, tone: 'danger' };
    case 'cancelled':
      return { label: t('prediction.cancelled'), tone: 'neutral' };
  }
}

export function MeusPalpitesScreen() {
  const { t, formatDate, formatTime } = useI18n();
  const [aba, setAba] = useState<Aba>('pending');
  const [refreshing, setRefreshing] = useState(false);

  const { data, loading, error, reload } = useAsync(() => predictionRepository.mine(aba), [aba]);

  const palpites = data?.predictions ?? [];

  // A aba fica montada ao trocar de tela: sem isto, um palpite feito ou
  // cancelado em outra tela só aparece depois de puxar para atualizar.
  // O primeiro foco é ignorado porque o useAsync já busca na montagem.
  const primeiroFoco = useRef(true);
  useFocusEffect(
    useCallback(() => {
      if (primeiroFoco.current) {
        primeiroFoco.current = false;
        return;
      }
      reload();
    }, [reload]),
  );

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    reload();
    setRefreshing(false);
  }, [reload]);

  /** Cancelamento com confirmação em duas etapas, como pede o RF41. */
  const cancelar = useCallback(
    (prediction: Prediction) => {
      Alert.alert(
        t('prediction.cancel'),
        `${prediction.match?.homeTeam} x ${prediction.match?.awayTeam}`,
        [
          { text: t('common.cancel'), style: 'cancel' },
          {
            text: t('common.confirm'),
            style: 'destructive',
            onPress: async () => {
              try {
                await predictionRepository.cancel(prediction.id);
                reload();
              } catch (caught) {
                Alert.alert(
                  t('common.error'),
                  caught instanceof ApiError ? caught.message : t('common.error'),
                );
              }
            },
          },
        ],
      );
    },
    [reload, t],
  );

  /** Rótulo da escolha, usando o nome do time da própria partida. */
  const escolhaLabel = (prediction: Prediction): string => {
    if (prediction.choice === 'draw') return t('prediction.draw');
    return (
      (prediction.choice === 'home' ? prediction.match?.homeTeam : prediction.match?.awayTeam) ??
      '—'
    );
  };

  return (
    <Screen
      brand
      header={
        <>
          <TopBar title={t('tabs.predictions')} variant="large" />
          <View style={styles.tabs}>
            {(['pending', 'settled'] as Aba[]).map((item) => {
              const ativa = item === aba;
              return (
                <Pressable
                  key={item}
                  onPress={() => setAba(item)}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: ativa }}
                  style={[styles.tab, ativa && styles.tabActive]}
                >
                  <Text style={[styles.tabLabel, ativa && styles.tabLabelActive]}>
                    {t(`prediction.tabs.${item}`)}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </>
      }
      scroll={false}
      contentStyle={styles.content}
    >
      <AsyncBoundary
        loading={loading}
        error={error}
        hasData={palpites.length > 0}
        onRetry={reload}
        isEmpty={!loading && palpites.length === 0}
        emptyMessage={t('prediction.empty')}
      >
        <ScrollView
          contentContainerStyle={styles.list}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.acc} />
          }
        >
          {palpites.map((palpite) => {
            const badge = statusBadge(palpite, t);
            const kickoff = palpite.match?.kickoffAt;

            return (
              <Card key={palpite.id}>
                <View style={styles.header}>
                  <Text style={styles.when}>
                    {kickoff ? `${formatDate(kickoff)} · ${formatTime(kickoff)}` : '—'}
                  </Text>
                  <Badge label={badge.label} tone={badge.tone} />
                </View>

                <Text style={styles.match}>
                  {palpite.match?.homeTeam} x {palpite.match?.awayTeam}
                </Text>

                {palpite.match?.score.home !== null && palpite.match?.score.away !== null ? (
                  <Text style={styles.score}>
                    {palpite.match?.score.home} x {palpite.match?.score.away}
                  </Text>
                ) : null}

                <Text style={styles.detail}>
                  {escolhaLabel(palpite)} · {palpite.stake} pts
                </Text>

                {palpite.justification ? (
                  <Text style={styles.justification}>“{palpite.justification}”</Text>
                ) : null}

                {palpite.status === 'pending' ? (
                  <Pressable onPress={() => cancelar(palpite)} accessibilityRole="button">
                    <Text style={styles.cancel}>{t('prediction.cancel')}</Text>
                  </Pressable>
                ) : null}
              </Card>
            );
          })}
        </ScrollView>
      </AsyncBoundary>
    </Screen>
  );
}

const styles = StyleSheet.create({
  tabs: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: colors.bd },
  tab: { flex: 1, height: 46, alignItems: 'center', justifyContent: 'center' },
  tabActive: { borderBottomWidth: 2, borderBottomColor: colors.acc },
  tabLabel: { fontSize: 14, color: colors.ink2 },
  tabLabelActive: { color: colors.acc, fontWeight: '600' },
  content: { padding: 0, gap: 0, flex: 1 },
  list: { padding: spacing.xl, gap: spacing.md, paddingBottom: spacing.xxxl },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  when: { fontSize: 12, color: colors.ink3 },
  match: { fontSize: 14, fontWeight: '600', color: colors.ink, marginTop: 10 },
  score: { fontSize: 18, fontWeight: '700', color: colors.ink, marginTop: 4 },
  detail: { fontSize: 13, color: colors.ink2, marginTop: 4 },
  justification: { fontSize: 12, color: colors.ink3, marginTop: 6, fontStyle: 'italic' },
  cancel: { fontSize: 13, color: colors.dan, fontWeight: '600', marginTop: 10 },
});
