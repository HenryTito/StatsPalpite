import { StyleSheet, Text, View } from 'react-native';

import { eventosParaTimeline } from './eventos';
import type { MatchDetail, MatchTimeline } from '../../../core/api/types';
import { useAsync } from '../../../core/hooks/useAsync';
import { useI18n } from '../../../core/i18n';
import { colors, radius, spacing } from '../../../core/theme';
import { AsyncBoundary, Button, SectionTitle, Timeline } from '../../../core/ui';
import { matchRepository } from '../../../infrastructure/repositories/apiRepositories';
import { rotuloMinuto } from '../../../modules/partidas/domain/linhaDoTempo';

type Props = {
  detail: MatchDetail;
  /** Abre a tela ao vivo; só aparece enquanto a partida está rolando. */
  onLive: () => void;
};

/** RF81: o resumo visual do fim de jogo, lado a lado. */
function Resumo({ timeline, detail }: { timeline: MatchTimeline; detail: MatchDetail }) {
  const { t } = useI18n();
  const { summary } = timeline;
  const nome = (lado: 'home' | 'away') =>
    (lado === 'home' ? detail.homeTeam?.name : detail.awayTeam?.name) ?? '';

  if (!summary.complete) {
    return <Text style={styles.muted}>{t('matchDetail.summary.incomplete')}</Text>;
  }

  return (
    <View style={styles.summary}>
      <View style={styles.scoreRow}>
        <Text style={styles.scoreTeam} numberOfLines={1}>
          {nome('home')}
        </Text>
        <Text style={styles.score}>
          {timeline.score.home ?? 0} x {timeline.score.away ?? 0}
        </Text>
        <Text style={[styles.scoreTeam, styles.right]} numberOfLines={1}>
          {nome('away')}
        </Text>
      </View>

      <View style={styles.columns}>
        {(['home', 'away'] as const).map((lado) => {
          const dados = summary[lado];
          return (
            <View key={lado} style={[styles.column, lado === 'away' && styles.columnRight]}>
              {dados.goals.length === 0 ? (
                <Text style={styles.muted}>{t('matchDetail.summary.noGoals')}</Text>
              ) : (
                dados.goals.map((gol, indice) => (
                  <Text
                    key={`${lado}-${indice}`}
                    style={[styles.goal, lado === 'away' && styles.right]}
                    numberOfLines={1}
                  >
                    ⚽ {gol.player ?? '—'} {rotuloMinuto(gol.minute, gol.extraMinute)}
                  </Text>
                ))
              )}
            </View>
          );
        })}
      </View>

      {[
        {
          label: t('matchDetail.summary.cards'),
          home: `🟨 ${summary.home.yellowCards}  🟥 ${summary.home.redCards}`,
          away: `🟨 ${summary.away.yellowCards}  🟥 ${summary.away.redCards}`,
        },
        {
          label: t('matchDetail.summary.subs'),
          home: String(summary.home.substitutions),
          away: String(summary.away.substitutions),
        },
      ].map((linha) => (
        <View key={linha.label} style={styles.statRow}>
          <Text style={styles.statValue}>{linha.home}</Text>
          <Text style={styles.statLabel}>{linha.label}</Text>
          <Text style={[styles.statValue, styles.right]}>{linha.away}</Text>
        </View>
      ))}

      {summary.firstGoal ? (
        <Text style={styles.fact}>
          {t('matchDetail.summary.firstGoal', {
            team: nome(summary.firstGoal.side),
            minute: rotuloMinuto(summary.firstGoal.minute),
          })}
        </Text>
      ) : null}
      {summary.winningGoal ? (
        <Text style={styles.fact}>
          {t('matchDetail.summary.winningGoal', {
            player: summary.winningGoal.player ?? nome(summary.winningGoal.side),
            minute: rotuloMinuto(summary.winningGoal.minute),
          })}
        </Text>
      ) : null}
    </View>
  );
}

/** Lances da partida: resumo ao fim (RF81) e o lance a lance. */
export function SecaoLances({ detail, onLive }: Props) {
  const { t } = useI18n();
  const { data, loading, error, reload } = useAsync(
    () => matchRepository.timeline(detail.id),
    [detail.id],
  );

  return (
    <View style={styles.block}>
      {detail.status === 'live' ? (
        <Button label={t('matchDetail.summary.live')} onPress={onLive} height={40} />
      ) : null}

      <SectionTitle>{t('matchDetail.summary.title')}</SectionTitle>
      <AsyncBoundary loading={loading} error={error} hasData={data !== null} onRetry={reload}>
        {data ? (
          <View style={styles.block}>
            {data.status === 'finished' ? (
              <Resumo timeline={data} detail={detail} />
            ) : (
              <Text style={styles.muted}>{t('matchDetail.summary.notFinished')}</Text>
            )}

            <SectionTitle>{t('matchDetail.summary.timeline')}</SectionTitle>
            <Timeline
              items={eventosParaTimeline(data.events, t)}
              emptyMessage={t('matchDetail.summary.noEvents')}
            />
          </View>
        ) : null}
      </AsyncBoundary>
    </View>
  );
}

const styles = StyleSheet.create({
  block: { gap: spacing.md },
  muted: { fontSize: 13, color: colors.ink3 },
  summary: {
    backgroundColor: colors.sur2,
    borderRadius: radius.lg,
    padding: spacing.md,
    gap: spacing.sm,
  },
  scoreRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  scoreTeam: { flex: 1, fontSize: 14, fontWeight: '600', color: colors.ink },
  score: { fontSize: 24, fontWeight: '800', color: colors.ink },
  right: { textAlign: 'right' },
  columns: { flexDirection: 'row', gap: spacing.md },
  column: { flex: 1, gap: 2 },
  columnRight: { alignItems: 'flex-end' },
  goal: { fontSize: 12, color: colors.ink2 },
  statRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderTopWidth: 1,
    borderTopColor: colors.bd,
    paddingTop: spacing.sm,
  },
  statValue: { flex: 1, fontSize: 13, color: colors.ink },
  statLabel: { fontSize: 12, color: colors.ink3 },
  fact: { fontSize: 12, color: colors.acc, fontWeight: '600' },
});
