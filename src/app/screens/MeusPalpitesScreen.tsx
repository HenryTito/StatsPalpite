import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';

import { ApiError } from '../../core/api/ApiError';
import type { Prediction } from '../../core/api/types';
import { useAsync } from '../../core/hooks/useAsync';
import { useI18n } from '../../core/i18n';
import { colors, spacing } from '../../core/theme';
import { AsyncBoundary, Badge, BadgeTone, Button, Card, Icon, Screen, TopBar } from '../../core/ui';
import { predictionRepository } from '../../infrastructure/repositories/apiRepositories';

type Aba = 'pending' | 'settled';

/** Sem segundo toque neste tempo, o cancelamento armado se desfaz sozinho. */
const DESARMAR_EM_MS = 6000;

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
  const navigation = useNavigation();
  const [aba, setAba] = useState<Aba>('pending');
  const [refreshing, setRefreshing] = useState(false);
  /** Palpite com o cancelamento armado, à espera do segundo toque (RF41). */
  const [armado, setArmado] = useState<string | null>(null);
  const [cancelando, setCancelando] = useState(false);
  const [erroCancelamento, setErroCancelamento] = useState<{ id: string; message: string } | null>(
    null,
  );

  useEffect(() => {
    if (!armado) return undefined;
    const timer = setTimeout(() => setArmado(null), DESARMAR_EM_MS);
    return () => clearTimeout(timer);
  }, [armado]);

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

  /**
   * Cancelamento em duas etapas (RF41): o primeiro toque só arma e mostra o
   * que será cancelado; o segundo, num botão diferente, confirma. Um toque
   * acidental nunca cancela nada.
   */
  const confirmarCancelamento = useCallback(
    async (prediction: Prediction) => {
      setCancelando(true);
      setErroCancelamento(null);
      try {
        await predictionRepository.cancel(prediction.id);
        setArmado(null);
        reload();
      } catch (caught) {
        setErroCancelamento({
          id: prediction.id,
          message: caught instanceof ApiError ? caught.message : t('prediction.cancelFailed'),
        });
      } finally {
        setCancelando(false);
      }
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
                  onPress={() => {
                    setAba(item);
                    setArmado(null);
                  }}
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
              // O card inteiro abre o detalhe da partida. Os botões de rever e
              // cancelar ficam por dentro e ganham o toque quando acertados.
              <Card
                key={palpite.id}
                onPress={
                  // Com o painel de cancelamento aberto, um toque fora dos botões
                  // não deve tirar a pessoa da tela no meio da confirmação.
                  palpite.match && armado !== palpite.id
                    ? () => navigation.navigate('DetalhePartida', { partidaId: palpite.match!.id })
                    : undefined
                }
              >
                <View style={styles.header}>
                  <Text style={styles.when}>
                    {kickoff ? `${formatDate(kickoff)} · ${formatTime(kickoff)}` : '—'}
                  </Text>
                  <Badge label={badge.label} tone={badge.tone} />
                </View>

                <View style={styles.matchLink}>
                  <Text style={styles.match}>
                    {palpite.match?.homeTeam} x {palpite.match?.awayTeam}
                  </Text>
                  <Icon name="chevron-right" size={16} color={colors.ink3} />
                </View>

                {palpite.match?.score.home !== null && palpite.match?.score.away !== null ? (
                  <Text style={styles.score}>
                    {t('prediction.finalScore', {
                      home: palpite.match?.score.home,
                      away: palpite.match?.score.away,
                    })}
                  </Text>
                ) : null}

                <View style={styles.pick}>
                  <Text style={styles.pickLabel}>{t('prediction.yourPick')}</Text>
                  <Text style={styles.detail}>
                    {escolhaLabel(palpite)} · {t('prediction.stakeLine', { value: palpite.stake })}
                  </Text>
                  {palpite.predictedScore ? (
                    <Text style={styles.detail}>
                      {t('prediction.predictedScore', palpite.predictedScore)}
                    </Text>
                  ) : null}
                </View>

                {palpite.justification ? (
                  <Text style={styles.justification}>“{palpite.justification}”</Text>
                ) : null}
                {/* RF85: só o dono vê o texto ocultado, e sabe disso. */}
                {palpite.moderationStatus === 'hidden' || palpite.moderationStatus === 'removed' ? (
                  <Text style={styles.moderated}>{t('moderation.hiddenOwn')}</Text>
                ) : null}

                <View style={styles.actions}>
                  {palpite.hasReplay ? (
                    <Pressable
                      onPress={() =>
                        navigation.navigate('ReplayPalpite', { palpiteId: palpite.id })
                      }
                      accessibilityRole="button"
                      hitSlop={8}
                      style={styles.action}
                    >
                      <Icon name="replay" size={16} color={colors.acc} />
                      <Text style={styles.replay}>{t('prediction.replay')}</Text>
                    </Pressable>
                  ) : null}
                  {palpite.status === 'pending' && armado !== palpite.id ? (
                    <Pressable
                      onPress={() => {
                        setErroCancelamento(null);
                        setArmado(palpite.id);
                      }}
                      accessibilityRole="button"
                      hitSlop={8}
                    >
                      <Text style={styles.cancel}>{t('prediction.cancelArm')}</Text>
                    </Pressable>
                  ) : null}
                </View>

                {armado === palpite.id ? (
                  <View style={styles.confirm}>
                    <Text style={styles.confirmTitle}>{t('prediction.cancelConfirm')}</Text>
                    <Text style={styles.detail}>
                      {t('prediction.cancelDetails', {
                        choice: escolhaLabel(palpite),
                        stake: palpite.stake,
                      })}
                    </Text>
                    <View style={styles.confirmButtons}>
                      <Button
                        label={t('prediction.cancelKeep')}
                        variant="secondary"
                        height={40}
                        style={styles.confirmButton}
                        onPress={() => setArmado(null)}
                      />
                      <Button
                        label={t('prediction.cancel')}
                        variant="danger"
                        height={40}
                        style={styles.confirmButton}
                        disabled={cancelando}
                        onPress={cancelando ? undefined : () => confirmarCancelamento(palpite)}
                      />
                    </View>
                  </View>
                ) : null}

                {erroCancelamento?.id === palpite.id ? (
                  <Text style={styles.erro}>{erroCancelamento.message}</Text>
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
  matchLink: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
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
  pick: { marginTop: 8, gap: 2 },
  pickLabel: { fontSize: 11, color: colors.ink3, textTransform: 'uppercase' },
  detail: { fontSize: 13, color: colors.ink2 },
  moderated: { fontSize: 12, color: colors.warn, marginTop: 4 },
  justification: { fontSize: 12, color: colors.ink3, marginTop: 6, fontStyle: 'italic' },
  actions: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 10 },
  action: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  replay: { fontSize: 13, color: colors.acc, fontWeight: '600' },
  cancel: { fontSize: 13, color: colors.dan, fontWeight: '600' },
  confirm: {
    marginTop: 10,
    padding: spacing.md,
    borderRadius: 10,
    backgroundColor: colors.danBg,
    gap: 6,
  },
  confirmTitle: { fontSize: 13, fontWeight: '700', color: colors.dan },
  confirmButtons: { flexDirection: 'row', gap: spacing.sm, marginTop: 4 },
  confirmButton: { flex: 1 },
  erro: { fontSize: 12, color: colors.dan, marginTop: 6 },
});
