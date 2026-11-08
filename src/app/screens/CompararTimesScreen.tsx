import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { StyleSheet, Text, View } from 'react-native';

import { ApiError } from '../../core/api/ApiError';
import { useAsync } from '../../core/hooks/useAsync';
import { useI18n } from '../../core/i18n';
import { colors, spacing } from '../../core/theme';
import {
  AsyncBoundary,
  ComparisonPanel,
  Screen,
  SectionTitle,
  Timeline,
  TopBar,
  type ComparisonMetric,
  type TimelineItem,
} from '../../core/ui';
import { matchRepository } from '../../infrastructure/repositories/apiRepositories';
import { resultadoMandante } from '../../modules/partidas/domain/linhaDoTempo';
import type { RootStackParamList } from '../navigation/types';

type Props = NativeStackScreenProps<RootStackParamList, 'CompararTimes'>;

export function CompararTimesScreen({ navigation, route }: Props) {
  const { t, formatDate } = useI18n();
  const homeTeamId = route.params?.mandante ?? '';
  const awayTeamId = route.params?.visitante ?? '';

  const { data, loading, error, reload } = useAsync(
    () =>
      homeTeamId && awayTeamId
        ? matchRepository.compare(homeTeamId, awayTeamId)
        : Promise.reject(new ApiError('Selecione dois times', 400, 'MISSING_TEAMS')),
    [homeTeamId, awayTeamId],
  );

  const metrics: ComparisonMetric[] = data
    ? [
        {
          label: t('compare.goalsPerGame'),
          home: data.record.played ? (data.goals.for / data.record.played).toFixed(1) : '0',
          away: data.record.played ? (data.goals.against / data.record.played).toFixed(1) : '0',
        },
        {
          label: t('compare.formScore'),
          home: data.form.home.score,
          away: data.form.away.score,
        },
      ]
    : [];

  /**
   * RF44: o confronto direto como linha do tempo. O tom segue a ótica do
   * mandante consultado: verde quando ele venceu, vermelho quando perdeu,
   * mesmo nos jogos em que ele era o visitante.
   */
  const confrontos: TimelineItem[] = data
    ? data.history.slice(0, 10).map((confronto) => {
        const resultado = resultadoMandante(confronto.score.home, confronto.score.away);
        const vencedor =
          resultado === 'vitoria'
            ? confronto.homeTeam
            : resultado === 'derrota'
              ? confronto.awayTeam
              : null;
        const tone: TimelineItem['tone'] =
          vencedor === null ? 'neutral' : vencedor === data.homeTeam.name ? 'ok' : 'danger';
        return {
          id: confronto.id,
          time: formatDate(confronto.kickoffAt, { month: 'short', year: '2-digit' }),
          icon: 'ball',
          tone,
          title: `${confronto.homeTeam} ${confronto.score.home ?? '-'} x ${confronto.score.away ?? '-'} ${confronto.awayTeam}`,
          subtitle: [
            vencedor ? t('compare.winnerHome', { team: vencedor }) : t('compare.draw'),
            confronto.league,
          ]
            .filter(Boolean)
            .join(' · '),
        };
      })
    : [];

  return (
    <Screen
      header={<TopBar title={t('compare.title')} back="arrow" onBack={() => navigation.goBack()} />}
      contentStyle={styles.content}
    >
      <AsyncBoundary loading={loading} error={error} hasData={data !== null} onRetry={reload}>
        {data ? (
          <>
            <View style={styles.teams}>
              <Text style={styles.teamName} numberOfLines={1}>
                {data.homeTeam.name}
              </Text>
              <Text style={styles.versus}>x</Text>
              <Text style={[styles.teamName, styles.teamNameRight]} numberOfLines={1}>
                {data.awayTeam.name}
              </Text>
            </View>

            <View style={styles.record}>
              {[
                { valor: data.record.homeWins, rotulo: t('compare.wins') },
                { valor: data.record.draws, rotulo: t('compare.draws') },
                { valor: data.record.awayWins, rotulo: t('compare.losses') },
              ].map((item) => (
                <View key={item.rotulo} style={styles.recordItem}>
                  <Text style={styles.recordValue}>{item.valor}</Text>
                  <Text style={styles.recordLabel}>{item.rotulo}</Text>
                </View>
              ))}
            </View>

            <ComparisonPanel metrics={metrics} />

            <SectionTitle style={styles.section}>{t('compare.timeline')}</SectionTitle>
            <Timeline items={confrontos} emptyMessage={t('common.empty')} />
          </>
        ) : null}
      </AsyncBoundary>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { gap: 14, paddingBottom: spacing.xxxl },
  teams: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  teamName: { flex: 1, fontSize: 15, fontWeight: '600', color: colors.ink },
  teamNameRight: { textAlign: 'right' },
  versus: { fontSize: 12, color: colors.ink3 },
  record: {
    backgroundColor: colors.sur2,
    borderRadius: 14,
    padding: spacing.lg,
    flexDirection: 'row',
    justifyContent: 'space-around',
  },
  recordItem: { alignItems: 'center' },
  recordValue: { fontSize: 20, fontWeight: '600', color: colors.ink },
  recordLabel: { fontSize: 12, color: colors.ink3, marginTop: 2 },
  section: { marginTop: 4 },
});
