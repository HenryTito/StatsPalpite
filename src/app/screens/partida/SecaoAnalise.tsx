import { StyleSheet, Text, View } from 'react-native';

import type { GoalIntervals, MatchDetail, Trend } from '../../../core/api/types';
import { useAsync } from '../../../core/hooks/useAsync';
import { useI18n } from '../../../core/i18n';
import { colors, radius, spacing } from '../../../core/theme';
import { AsyncBoundary, Icon, SectionTitle, type IconName } from '../../../core/ui';
import { matchRepository } from '../../../infrastructure/repositories/apiRepositories';
import { percentuais } from '../../../modules/partidas/domain/linhaDoTempo';

const SETA: Record<Trend['arrows'][number], { icon: IconName; color: string }> = {
  up: { icon: 'arrow-up', color: colors.ok },
  flat: { icon: 'minus', color: colors.ink3 },
  down: { icon: 'arrow-down', color: colors.dan },
};

const DIRECAO_COR: Record<Trend['direction'], string> = {
  up: colors.ok,
  stable: colors.ink2,
  down: colors.dan,
};

/** Cor da barra de forma: verde em alta, laranja no meio, vermelho em baixa. */
function corDaForma(valor: number): string {
  if (valor >= 60) return colors.ok;
  if (valor >= 40) return colors.acc;
  return colors.dan;
}

/** RF59 + RF45: índice de forma 0-100 e as setas das últimas 5 partidas. */
export function SecaoForma({ detail }: { detail: MatchDetail }) {
  const { t } = useI18n();
  if (!detail.formIndex || !detail.trend) return null;

  return (
    <View style={styles.block}>
      <SectionTitle>{t('matchDetail.form.title')}</SectionTitle>
      <Text style={styles.hint}>{t('matchDetail.form.hint')}</Text>
      {(['home', 'away'] as const).map((lado) => {
        const valor = detail.formIndex?.[lado] ?? 0;
        const trend = detail.trend?.[lado];
        const nome = lado === 'home' ? detail.homeTeam?.name : detail.awayTeam?.name;
        return (
          <View key={lado} style={styles.formCard}>
            <View style={styles.formHeader}>
              <Text style={styles.team} numberOfLines={1}>
                {nome}
              </Text>
              <Text style={[styles.formValue, { color: corDaForma(valor) }]}>{valor}</Text>
            </View>
            <View
              style={styles.track}
              accessible
              accessibilityLabel={`${t('matchDetail.form.index')} ${valor}`}
            >
              <View
                style={[styles.fill, { width: `${valor}%`, backgroundColor: corDaForma(valor) }]}
              />
            </View>
            {trend ? (
              <View style={styles.trendRow}>
                <Text style={styles.trendLabel}>{t('matchDetail.form.trend')}</Text>
                <View style={styles.arrows}>
                  {trend.arrows.map((seta, indice) => (
                    <Icon
                      key={`${lado}-${indice}`}
                      name={SETA[seta].icon}
                      size={16}
                      color={SETA[seta].color}
                      strokeWidth={2.2}
                    />
                  ))}
                </View>
                <Text style={[styles.direction, { color: DIRECAO_COR[trend.direction] }]}>
                  {t(`matchDetail.form.direction.${trend.direction}`)}
                </Text>
              </View>
            ) : null}
          </View>
        );
      })}
    </View>
  );
}

/** RF24: como a comunidade palpitou nesta partida. */
export function SecaoComunidade({ detail }: { detail: MatchDetail }) {
  const { t } = useI18n();
  const community = detail.community;

  const fatias = community
    ? community.percentages
      ? [community.percentages.home, community.percentages.draw, community.percentages.away]
      : percentuais([community.home, community.draw, community.away])
    : [0, 0, 0];
  const rotulos = [
    detail.homeTeam?.shortName ?? detail.homeTeam?.name ?? '',
    t('matchDetail.community.draw'),
    detail.awayTeam?.shortName ?? detail.awayTeam?.name ?? '',
  ];
  const cores = [colors.acc, colors.bd2, colors.ok];

  return (
    <View style={styles.block}>
      <SectionTitle>{t('matchDetail.community.title')}</SectionTitle>
      {!community || community.total === 0 ? (
        <Text style={styles.muted}>{t('matchDetail.community.empty')}</Text>
      ) : (
        <>
          <View style={styles.stack}>
            {fatias.map((fatia, indice) =>
              fatia > 0 ? (
                <View
                  key={rotulos[indice]}
                  style={{ width: `${fatia}%`, backgroundColor: cores[indice] }}
                />
              ) : null,
            )}
          </View>
          <View style={styles.legend}>
            {fatias.map((fatia, indice) => (
              <View key={rotulos[indice]} style={styles.legendItem}>
                <View style={[styles.swatch, { backgroundColor: cores[indice] }]} />
                <Text style={styles.legendText} numberOfLines={1}>
                  {rotulos[indice]} {fatia}%
                </Text>
              </View>
            ))}
          </View>
          <Text style={styles.hint}>
            {t('matchDetail.community.total', { count: community.total })}
          </Text>
        </>
      )}
    </View>
  );
}

/** RF70: só existe depois do apito final. */
export function SecaoSurpresa({ detail }: { detail: MatchDetail }) {
  const { t } = useI18n();
  const surprise = detail.surprise;
  if (!surprise) return null;

  const cor =
    surprise.label === 'zebra'
      ? colors.dan
      : surprise.label === 'surpresa'
        ? colors.warn
        : colors.ok;

  return (
    <View style={styles.surprise}>
      <View style={styles.surpriseText}>
        <Text style={styles.surpriseTitle}>{t('matchDetail.surprise.title')}</Text>
        <Text style={styles.hint}>{t('matchDetail.surprise.hint')}</Text>
      </View>
      <View style={styles.surpriseValue}>
        <Text style={[styles.surpriseNumber, { color: cor }]}>{surprise.index}</Text>
        <Text style={[styles.surpriseLabel, { color: cor }]}>
          {t(`matchDetail.surprise.label.${surprise.label}`)}
        </Text>
      </View>
    </View>
  );
}

/** Barras de um time: marcados para a direita (verde), sofridos (vermelho) abaixo. */
function IntervalosDoTime({ nome, dados }: { nome: string; dados: GoalIntervals }) {
  const maximo = Math.max(1, ...dados.intervals.flatMap((faixa) => [faixa.scored, faixa.conceded]));
  return (
    <View style={styles.intervalCard}>
      <Text style={styles.team} numberOfLines={1}>
        {nome}
      </Text>
      {dados.intervals.map((faixa) => (
        <View key={faixa.interval} style={styles.intervalRow}>
          <Text style={styles.intervalLabel}>{faixa.interval}</Text>
          <View style={styles.intervalBars}>
            <View style={styles.barLine}>
              <View
                style={[
                  styles.bar,
                  { width: `${(faixa.scored / maximo) * 100}%`, backgroundColor: colors.ok },
                ]}
              />
              <Text style={styles.barValue}>{faixa.scored}</Text>
            </View>
            <View style={styles.barLine}>
              <View
                style={[
                  styles.bar,
                  { width: `${(faixa.conceded / maximo) * 100}%`, backgroundColor: colors.dan },
                ]}
              />
              <Text style={styles.barValue}>{faixa.conceded}</Text>
            </View>
          </View>
        </View>
      ))}
    </View>
  );
}

/** RF60: gols marcados e sofridos por faixa de 15 minutos. */
export function SecaoGolsIntervalo({ detail }: { detail: MatchDetail }) {
  const { t } = useI18n();
  const { data, loading, error, reload } = useAsync(
    () => matchRepository.goalIntervals(detail.id),
    [detail.id],
  );

  const semEventos = data
    ? data.home.matchesWithEvents === 0 && data.away.matchesWithEvents === 0
    : false;

  return (
    <View style={styles.block}>
      <SectionTitle>{t('matchDetail.intervals.title')}</SectionTitle>
      <AsyncBoundary loading={loading} error={error} hasData={data !== null} onRetry={reload}>
        {data ? (
          semEventos ? (
            <Text style={styles.muted}>{t('matchDetail.intervals.unavailable')}</Text>
          ) : (
            <>
              <Text style={styles.hint}>
                {t('matchDetail.intervals.hint', {
                  count: Math.max(data.home.matchesWithEvents, data.away.matchesWithEvents),
                })}
              </Text>
              <View style={styles.legend}>
                <View style={styles.legendItem}>
                  <View style={[styles.swatch, { backgroundColor: colors.ok }]} />
                  <Text style={styles.legendText}>{t('matchDetail.intervals.scored')}</Text>
                </View>
                <View style={styles.legendItem}>
                  <View style={[styles.swatch, { backgroundColor: colors.dan }]} />
                  <Text style={styles.legendText}>{t('matchDetail.intervals.conceded')}</Text>
                </View>
              </View>
              <IntervalosDoTime nome={detail.homeTeam?.name ?? ''} dados={data.home} />
              <IntervalosDoTime nome={detail.awayTeam?.name ?? ''} dados={data.away} />
            </>
          )
        ) : null}
      </AsyncBoundary>
    </View>
  );
}

const styles = StyleSheet.create({
  block: { gap: spacing.sm },
  hint: { fontSize: 12, color: colors.ink3 },
  muted: { fontSize: 13, color: colors.ink3 },
  team: { fontSize: 14, fontWeight: '600', color: colors.ink, flexShrink: 1 },
  formCard: {
    backgroundColor: colors.sur2,
    borderRadius: radius.lg,
    padding: spacing.md,
    gap: spacing.sm,
  },
  formHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  formValue: { fontSize: 20, fontWeight: '700' },
  track: { height: 8, borderRadius: 4, backgroundColor: colors.bd, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 4 },
  trendRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  trendLabel: { fontSize: 12, color: colors.ink3 },
  arrows: { flexDirection: 'row', gap: 2, flex: 1 },
  direction: { fontSize: 12, fontWeight: '700' },
  stack: {
    height: 12,
    borderRadius: 6,
    overflow: 'hidden',
    flexDirection: 'row',
    backgroundColor: colors.sur2,
  },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 1 },
  swatch: { width: 10, height: 10, borderRadius: 2 },
  legendText: { fontSize: 12, color: colors.ink2 },
  surprise: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    backgroundColor: colors.sur2,
    borderRadius: radius.lg,
    padding: spacing.md,
  },
  surpriseText: { flex: 1, gap: 2 },
  surpriseTitle: { fontSize: 14, fontWeight: '600', color: colors.ink },
  surpriseValue: { alignItems: 'flex-end' },
  surpriseNumber: { fontSize: 28, fontWeight: '800' },
  surpriseLabel: { fontSize: 12, fontWeight: '700' },
  intervalCard: {
    backgroundColor: colors.sur2,
    borderRadius: radius.lg,
    padding: spacing.md,
    gap: 6,
  },
  intervalRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  intervalLabel: { width: 44, fontSize: 11, color: colors.ink3 },
  intervalBars: { flex: 1, gap: 2 },
  barLine: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  bar: { height: 6, borderRadius: 3, minWidth: 2 },
  barValue: { fontSize: 11, color: colors.ink2 },
});
