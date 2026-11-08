import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import type { PredictionChoice, PredictionReplay, Probability, Trend } from '../../core/api/types';
import { useAsync } from '../../core/hooks/useAsync';
import { useI18n } from '../../core/i18n';
import { colors, radius, spacing } from '../../core/theme';
import { AsyncBoundary, Badge, Card, Icon, Screen, SectionTitle, TopBar } from '../../core/ui';
import { predictionRepository } from '../../infrastructure/repositories/apiRepositories';
import type { RootStackParamList } from '../navigation/types';

type Props = NativeStackScreenProps<RootStackParamList, 'ReplayPalpite'>;

const SETA = {
  up: { name: 'arrow-up', color: colors.ok },
  flat: { name: 'minus', color: colors.ink3 },
  down: { name: 'arrow-down', color: colors.dan },
} as const;

/** Setas da tendência (RF45), da mais antiga para a mais recente. */
function Setas({ trend }: { trend: Trend | undefined }) {
  if (!trend?.arrows.length) return <Text style={styles.value}>—</Text>;
  return (
    <View style={styles.arrows}>
      {trend.arrows.map((arrow, index) => (
        <Icon
          key={index}
          name={SETA[arrow].name}
          size={14}
          color={SETA[arrow].color}
          strokeWidth={2.2}
        />
      ))}
    </View>
  );
}

/** Uma linha "rótulo · antes · agora", com destaque no que mudou. */
function Linha({ label, then, now }: { label: string; then: ReactNode; now: ReactNode }) {
  return (
    <View style={styles.row}>
      <Text style={styles.rowLabel}>{label}</Text>
      <View style={styles.cell}>
        {typeof then === 'string' ? <Text style={styles.value}>{then}</Text> : then}
      </View>
      <View style={styles.cell}>
        {typeof now === 'string' ? <Text style={styles.valueNow}>{now}</Text> : now}
      </View>
    </View>
  );
}

const probabilidade = (p: Probability, choice: PredictionChoice) => `${p[choice]}%`;

/**
 * Replay do palpite (RF55): o retrato salvo no momento do palpite ao lado do
 * que a partida é agora, para o usuário ver o que sabia e o que aconteceu.
 */
export function ReplayPalpiteScreen({ navigation, route }: Props) {
  const { t, formatDate, formatTime } = useI18n();
  const palpiteId = route.params?.palpiteId ?? '';
  const { data, loading, error, reload } = useAsync(
    () => predictionRepository.replay(palpiteId),
    [palpiteId],
  );

  const semRetrato = error?.code === 'NO_SNAPSHOT';

  return (
    <Screen
      header={<TopBar title={t('replay.title')} back="arrow" onBack={() => navigation.goBack()} />}
      contentStyle={styles.content}
    >
      {semRetrato ? (
        <Text style={styles.muted}>{t('replay.noSnapshot')}</Text>
      ) : (
        <AsyncBoundary loading={loading} error={error} hasData={data !== null} onRetry={reload}>
          {data ? (
            <Conteudo data={data} t={t} formatDate={formatDate} formatTime={formatTime} />
          ) : null}
        </AsyncBoundary>
      )}
    </Screen>
  );
}

function Conteudo({
  data,
  t,
  formatDate,
  formatTime,
}: {
  data: PredictionReplay;
  t: (key: string, options?: Record<string, unknown>) => string;
  formatDate: (value: string | Date) => string;
  formatTime: (value: string | Date) => string;
}) {
  const { prediction, then, now } = data;
  const match = prediction.match;
  const choice = prediction.choice;
  const nomeEscolha =
    choice === 'draw'
      ? t('prediction.draw')
      : choice === 'home'
        ? match?.homeTeam
        : match?.awayTeam;

  // Acerto só existe com resultado; o placar exato conta como acerto também.
  const veredito =
    now.outcome === null
      ? { label: t('replay.waiting'), tone: 'warn' as const }
      : now.outcome === choice
        ? { label: t('replay.hit'), tone: 'ok' as const }
        : { label: t('replay.miss'), tone: 'danger' as const };

  const placarFinal =
    now.score.home !== null && now.score.away !== null
      ? `${now.score.home} x ${now.score.away}`
      : '—';

  return (
    <>
      <Card>
        <Text style={styles.match}>
          {match?.homeTeam} x {match?.awayTeam}
        </Text>
        <Text style={styles.caption}>
          {match ? `${formatDate(match.kickoffAt)} · ${formatTime(match.kickoffAt)}` : ''}
        </Text>
        <View style={styles.pickRow}>
          <View style={styles.pickText}>
            <Text style={styles.caption}>{t('prediction.yourPick')}</Text>
            <Text style={styles.pick}>
              {nomeEscolha} · {t('prediction.stakeLine', { value: prediction.stake })}
            </Text>
            {prediction.predictedScore ? (
              <Text style={styles.caption}>
                {t('prediction.predictedScore', prediction.predictedScore)}
              </Text>
            ) : null}
          </View>
          <Badge label={veredito.label} tone={veredito.tone} />
        </View>
      </Card>

      <View style={styles.header}>
        <Text style={styles.rowLabel} />
        <Text style={styles.headerCell}>{t('replay.then')}</Text>
        <Text style={[styles.headerCell, styles.headerNow]}>{t('replay.now')}</Text>
      </View>
      <Text style={styles.caption}>
        {t('replay.capturedAt', {
          when: `${formatDate(then.capturedAt)} ${formatTime(then.capturedAt)}`,
        })}
      </Text>

      <Card style={styles.table}>
        <SectionTitle>{t('replay.probability')}</SectionTitle>
        {(['home', 'draw', 'away'] as const).map((side) => (
          <Linha
            key={side}
            label={
              (side === 'draw'
                ? t('prediction.draw')
                : side === 'home'
                  ? match?.homeTeam
                  : match?.awayTeam) ?? '—'
            }
            then={probabilidade(then.probability, side)}
            now={probabilidade(now.probability, side)}
          />
        ))}

        <SectionTitle style={styles.section}>{t('replay.formIndex')}</SectionTitle>
        <Linha
          label={match?.homeTeam ?? '—'}
          then={String(then.formIndex?.home ?? '—')}
          now={String(now.formIndex?.home ?? '—')}
        />
        <Linha
          label={match?.awayTeam ?? '—'}
          then={String(then.formIndex?.away ?? '—')}
          now={String(now.formIndex?.away ?? '—')}
        />

        <SectionTitle style={styles.section}>{t('replay.trend')}</SectionTitle>
        <Linha
          label={match?.homeTeam ?? '—'}
          then={<Setas trend={then.trend?.home} />}
          now={<Setas trend={now.trend?.home} />}
        />
        <Linha
          label={match?.awayTeam ?? '—'}
          then={<Setas trend={then.trend?.away} />}
          now={<Setas trend={now.trend?.away} />}
        />

        <SectionTitle style={styles.section}>{t('replay.injuries')}</SectionTitle>
        <Linha
          label={`${match?.homeTeam ?? '—'} / ${match?.awayTeam ?? '—'}`}
          then={`${then.injuries.home} / ${then.injuries.away}`}
          now={now.injuries ? `${now.injuries.home} / ${now.injuries.away}` : '—'}
        />

        <SectionTitle style={styles.section}>{t('replay.result')}</SectionTitle>
        <Linha label={t('replay.status')} then="—" now={t(`replay.statuses.${now.status}`)} />
        <Linha label={t('replay.result')} then="—" now={placarFinal} />
      </Card>
    </>
  );
}

const styles = StyleSheet.create({
  content: { paddingBottom: spacing.xxxl },
  muted: { fontSize: 14, color: colors.ink2, textAlign: 'center', marginTop: spacing.xxl },
  match: { fontSize: 16, fontWeight: '700', color: colors.ink },
  caption: { fontSize: 12, color: colors.ink3 },
  pickRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    marginTop: spacing.md,
  },
  pickText: { flex: 1, gap: 2 },
  pick: { fontSize: 14, fontWeight: '600', color: colors.acc },
  header: { flexDirection: 'row', alignItems: 'center' },
  headerCell: {
    width: 84,
    textAlign: 'center',
    fontSize: 12,
    fontWeight: '700',
    color: colors.ink2,
  },
  headerNow: { color: colors.acc },
  table: { gap: spacing.sm },
  section: { marginTop: spacing.sm },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 4,
    borderBottomWidth: 1,
    borderBottomColor: colors.bd,
  },
  rowLabel: { flex: 1, fontSize: 13, color: colors.ink2 },
  cell: { width: 84, alignItems: 'center' },
  value: { fontSize: 14, color: colors.ink, fontWeight: '600' },
  valueNow: { fontSize: 14, color: colors.acc, fontWeight: '700' },
  arrows: {
    flexDirection: 'row',
    gap: 2,
    backgroundColor: colors.sur2,
    borderRadius: radius.sm,
    paddingHorizontal: 4,
    paddingVertical: 2,
  },
});
