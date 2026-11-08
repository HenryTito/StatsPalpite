import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { MatchAnalysis, PredictionChoice } from '../../../core/api/types';
import { useI18n } from '../../../core/i18n';
import { colors, radius, spacing } from '../../../core/theme';
import { Badge, type BadgeTone, SectionTitle, Surface } from '../../../core/ui';
import { placarCoerente, type Placar } from '../../../modules/palpites/domain/regrasPalpite';

type Props = {
  analysis: MatchAnalysis;
  choice: PredictionChoice;
  /** Rótulo de cada resultado com o nome dos times. */
  labels: Record<PredictionChoice, string>;
  /** Placar tocado na lista de mais prováveis; só é oferecido o coerente com a escolha. */
  onPickScore: (score: Placar) => void;
};

const RATING_TONE: Record<string, BadgeTone> = {
  favoravel: 'ok',
  neutro: 'warn',
  desfavoravel: 'danger',
};

/** Barra horizontal de 0 a 100. */
function Bar({ value, tone = 'acc' }: { value: number; tone?: 'acc' | 'ok' }) {
  return (
    <View style={styles.barTrack}>
      <View
        style={[
          styles.barFill,
          { width: `${Math.max(0, Math.min(100, value))}%` },
          tone === 'ok' && styles.barOk,
        ]}
      />
    </View>
  );
}

/**
 * Análise antes do palpite: confiança com os 5 fatores (RF18), simulação
 * Monte Carlo (RF28) e custo-benefício (RF83). Os números vêm prontos da API;
 * aqui só se desenha.
 */
export function AnalysisPanel({ analysis, choice, labels, onPickScore }: Props) {
  const { t, formatNumber } = useI18n();
  const confidence = analysis.confidence.find((entry) => entry.choice === choice);
  const { simulation, costBenefit } = analysis;
  const pct = (value: number) => `${formatNumber(value, { maximumFractionDigits: 1 })}%`;

  return (
    <View style={styles.root}>
      <SectionTitle>{t('analysis.title')}</SectionTitle>

      {confidence ? (
        <Surface style={styles.block}>
          <View style={styles.row}>
            <Text style={styles.blockTitle}>{t('analysis.confidence')}</Text>
            <Text style={styles.score}>{confidence.score}</Text>
          </View>
          <Bar value={confidence.score} />
          {confidence.factors.map((factor) => (
            <View key={factor.key} style={styles.factor}>
              <View style={styles.row}>
                <Text style={styles.factorLabel}>{t(`analysis.factors.${factor.key}`)}</Text>
                <Text style={styles.caption}>
                  {factor.value} ·{' '}
                  {t('analysis.weight', { value: Math.round(factor.weight * 100) })}
                </Text>
              </View>
              <Bar value={factor.value} />
            </View>
          ))}
        </Surface>
      ) : null}

      <Surface style={styles.block}>
        <View style={styles.row}>
          <Text style={styles.blockTitle}>{t('analysis.simulation')}</Text>
          <Text style={styles.caption}>
            {t('analysis.simulationCaption', {
              iterations: formatNumber(simulation.iterations),
            })}
          </Text>
        </View>
        {(['home', 'draw', 'away'] as const).map((outcome) => (
          <View key={outcome} style={styles.factor}>
            <View style={styles.row}>
              <Text
                style={[styles.factorLabel, outcome === choice && styles.selected]}
                numberOfLines={1}
              >
                {labels[outcome]}
              </Text>
              <Text style={styles.value}>{pct(simulation.outcomes[outcome])}</Text>
            </View>
            <Bar value={simulation.outcomes[outcome]} tone={outcome === choice ? 'ok' : 'acc'} />
          </View>
        ))}
        <View style={styles.tiles}>
          <View style={styles.tile}>
            <Text style={styles.tileValue}>{formatNumber(simulation.averageGoals)}</Text>
            <Text style={styles.caption}>{t('analysis.averageGoals')}</Text>
          </View>
          <View style={styles.tile}>
            <Text style={styles.tileValue}>{pct(simulation.over25)}</Text>
            <Text style={styles.caption}>{t('analysis.over25')}</Text>
          </View>
          <View style={styles.tile}>
            <Text style={styles.tileValue}>{pct(simulation.bothTeamsScore)}</Text>
            <Text style={styles.caption}>{t('analysis.bothScore')}</Text>
          </View>
        </View>
        <Text style={styles.factorLabel}>{t('analysis.topScores')}</Text>
        <View style={styles.scores}>
          {simulation.topScores.map((score) => {
            const usable = placarCoerente(choice, score);
            return (
              <Pressable
                key={`${score.home}-${score.away}`}
                onPress={
                  usable ? () => onPickScore({ home: score.home, away: score.away }) : undefined
                }
                disabled={!usable}
                accessibilityRole="button"
                accessibilityState={{ disabled: !usable }}
                style={[styles.scoreChip, usable ? styles.scoreUsable : styles.scoreIdle]}
              >
                <Text style={[styles.scoreText, usable && styles.selected]}>
                  {score.home} x {score.away}
                </Text>
                <Text style={styles.caption}>{pct(score.probability)}</Text>
              </Pressable>
            );
          })}
        </View>
        <Text style={styles.caption}>{t('analysis.topScoresHint')}</Text>
      </Surface>

      <Surface style={styles.block}>
        <Text style={styles.blockTitle}>{t('analysis.costBenefit')}</Text>
        <Text style={styles.caption}>
          {t('analysis.costBenefitCaption', { stake: costBenefit.stake })}
        </Text>
        {costBenefit.options.map((option) => {
          const recommended = option.choice === costBenefit.recommendation;
          return (
            <View
              key={option.choice}
              style={[styles.cbRow, option.choice === choice && styles.cbSelected]}
            >
              <View style={styles.cbText}>
                <Text style={styles.factorLabel} numberOfLines={1}>
                  {labels[option.choice]}
                  {recommended ? ` · ${t('analysis.recommended')}` : ''}
                </Text>
                <Text style={styles.caption}>
                  {t('analysis.expected', { value: formatNumber(option.expectedPoints) })} ·{' '}
                  {t('analysis.perPoint', { value: formatNumber(option.returnPerPoint) })}
                </Text>
              </View>
              <Badge
                label={t(`analysis.rating.${option.rating}`)}
                tone={RATING_TONE[option.rating] ?? 'neutral'}
              />
            </View>
          );
        })}
        {costBenefit.exact ? (
          <View style={styles.cbRow}>
            <View style={styles.cbText}>
              <Text style={styles.factorLabel}>
                {t('analysis.exactRow', costBenefit.exact.score)}
              </Text>
              <Text style={styles.caption}>
                {t('analysis.expected', { value: formatNumber(costBenefit.exact.expectedPoints) })}{' '}
                ·{' '}
                {t('analysis.perPoint', { value: formatNumber(costBenefit.exact.returnPerPoint) })}
              </Text>
            </View>
            <Badge
              label={t(`analysis.rating.${costBenefit.exact.rating}`)}
              tone={RATING_TONE[costBenefit.exact.rating] ?? 'neutral'}
            />
          </View>
        ) : null}
      </Surface>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: spacing.md },
  block: { gap: spacing.sm },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  blockTitle: { fontSize: 14, fontWeight: '600', color: colors.ink },
  score: { fontSize: 22, fontWeight: '700', color: colors.acc },
  factor: { gap: 4 },
  factorLabel: { flexShrink: 1, fontSize: 13, color: colors.ink },
  selected: { color: colors.acc, fontWeight: '700' },
  value: { fontSize: 13, fontWeight: '600', color: colors.ink },
  caption: { fontSize: 11, color: colors.ink3 },
  barTrack: { height: 6, borderRadius: 3, backgroundColor: colors.bd, overflow: 'hidden' },
  barFill: { height: '100%', backgroundColor: colors.acc, borderRadius: 3 },
  barOk: { backgroundColor: colors.ok },
  tiles: { flexDirection: 'row', gap: spacing.sm, marginTop: 4 },
  tile: {
    flex: 1,
    backgroundColor: colors.sur,
    borderRadius: radius.md,
    padding: spacing.sm,
    gap: 2,
  },
  tileValue: { fontSize: 15, fontWeight: '700', color: colors.ink },
  scores: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  scoreChip: {
    borderRadius: radius.md,
    paddingVertical: 6,
    paddingHorizontal: 10,
    alignItems: 'center',
    borderWidth: 1,
  },
  scoreUsable: { borderColor: colors.accLine, backgroundColor: colors.accBg },
  scoreIdle: { borderColor: colors.bd, backgroundColor: colors.sur, opacity: 0.6 },
  scoreText: { fontSize: 14, fontWeight: '600', color: colors.ink },
  cbRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: 6,
    paddingHorizontal: 8,
    borderRadius: radius.md,
  },
  cbSelected: { backgroundColor: colors.sur },
  cbText: { flex: 1, gap: 2 },
});
