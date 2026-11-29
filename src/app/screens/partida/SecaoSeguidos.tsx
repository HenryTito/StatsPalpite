import { StyleSheet, Text, View } from 'react-native';

import type { MatchDetail, PredictionChoice } from '../../../core/api/types';
import { useAsync } from '../../../core/hooks/useAsync';
import { useI18n } from '../../../core/i18n';
import { colors, radius, spacing } from '../../../core/theme';
import { AsyncBoundary, Badge, Button, SectionTitle } from '../../../core/ui';
import { matchRepository } from '../../../infrastructure/repositories/apiRepositories';
import { AudioPlayerButton } from '../social/AudioPlayerButton';
import { DenunciarPalpite } from '../social/DenunciarPalpite';

type Props = {
  detail: MatchDetail;
  onFindPeople: () => void;
};

/** RF72: modo espectador — o que cada pessoa seguida palpitou nesta partida. */
export function SecaoSeguidos({ detail, onFindPeople }: Props) {
  const { t } = useI18n();
  const { data, loading, error, reload } = useAsync(
    () => matchRepository.followingPredictions(detail.id),
    [detail.id],
  );

  const escolha = (choice: PredictionChoice) =>
    choice === 'draw'
      ? t('matchDetail.community.draw')
      : ((choice === 'home' ? detail.homeTeam?.name : detail.awayTeam?.name) ?? '');

  return (
    <View style={styles.block}>
      <SectionTitle>{t('matchDetail.friends.title')}</SectionTitle>
      <AsyncBoundary loading={loading} error={error} hasData={data !== null} onRetry={reload}>
        {data ? (
          data.items.length === 0 ? (
            <View style={styles.empty}>
              <Text style={styles.muted}>
                {data.following === 0
                  ? t('matchDetail.friends.noFollowing')
                  : t('matchDetail.friends.empty')}
              </Text>
              <Button
                label={t('matchDetail.friends.find')}
                variant="secondary"
                height={40}
                onPress={onFindPeople}
              />
            </View>
          ) : (
            data.items.map((palpite) => (
              <View key={palpite.id} style={styles.card}>
                <View style={styles.header}>
                  <Text style={styles.user}>@{palpite.user?.username ?? '—'}</Text>
                  <Badge label={t('matchDetail.friends.stake', { count: palpite.stake })} />
                </View>
                <Text style={styles.choice}>
                  {escolha(palpite.choice)}
                  {palpite.predictedScore
                    ? ` · ${palpite.predictedScore.home} x ${palpite.predictedScore.away}`
                    : ''}
                </Text>
                {palpite.justification ? (
                  <Text style={styles.justification}>“{palpite.justification}”</Text>
                ) : null}
                {/* Sprint 3 — complementares (RF50) */}
                {palpite.audio ? <AudioPlayerButton audio={palpite.audio} /> : null}
                {/* RF85: oculto pela moderação, ou opção de denunciar. */}
                {palpite.moderated ? (
                  <Text style={styles.moderated}>{t('moderation.hiddenPublic')}</Text>
                ) : null}
                {palpite.justification ? <DenunciarPalpite predictionId={palpite.id} /> : null}
              </View>
            ))
          )
        ) : null}
      </AsyncBoundary>
    </View>
  );
}

const styles = StyleSheet.create({
  block: { gap: spacing.sm },
  empty: { gap: spacing.md },
  muted: { fontSize: 13, color: colors.ink3 },
  card: { backgroundColor: colors.sur2, borderRadius: radius.lg, padding: spacing.md, gap: 4 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  user: { fontSize: 14, fontWeight: '700', color: colors.acc },
  choice: { fontSize: 14, fontWeight: '600', color: colors.ink },
  justification: { fontSize: 12, color: colors.ink2, fontStyle: 'italic' },
  moderated: { fontSize: 12, color: colors.ink3, fontStyle: 'italic' },
});
