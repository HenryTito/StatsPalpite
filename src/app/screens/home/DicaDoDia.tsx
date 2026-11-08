import { Image, Pressable, StyleSheet, Text, View } from 'react-native';

import { useAsync } from '../../../core/hooks/useAsync';
import { useI18n } from '../../../core/i18n';
import { colors, radius, spacing } from '../../../core/theme';
import { Icon } from '../../../core/ui';
import { statsRepository } from '../../../infrastructure/repositories/apiRepositories';
import { escudoDesenhavel } from '../../../modules/partidas/domain/escalacao';

type Props = {
  onOpen: (matchId: string) => void;
};

function Escudo({ url }: { url: string | null }) {
  return escudoDesenhavel(url) ? <Image source={{ uri: url }} style={styles.crest} /> : null;
}

/**
 * Dica do dia (RF42). Sai de uma rede neural pequena, então o card diz isso.
 * Sem dica — nenhuma partida aberta nas próximas 48 h, ou a API fora —, some.
 */
export function DicaDoDia({ onOpen }: Props) {
  const { t, formatTime, formatDate } = useI18n();
  const { data } = useAsync(() => statsRepository.tip(), []);

  const tip = data?.tip;
  if (!tip) return null;

  const time = tip.choice === 'home' ? tip.match.homeTeam : tip.match.awayTeam;
  const escolha = t(`tip.choice.${tip.choice}`, { team: time ?? '' });

  return (
    <Pressable
      onPress={() => onOpen(tip.match.id)}
      accessibilityRole="button"
      accessibilityLabel={`${t('tip.title')}: ${escolha}`}
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}
    >
      <View style={styles.header}>
        <Icon name="flame" size={18} color={colors.onBrand} />
        <Text style={styles.title}>{t('tip.title')}</Text>
        <Text style={styles.confidence}>{t('tip.confidence', { value: tip.confidence })}</Text>
      </View>

      <View style={styles.match}>
        <Escudo url={tip.match.homeCrest} />
        <Text style={styles.teams} numberOfLines={1}>
          {tip.match.homeTeam} x {tip.match.awayTeam}
        </Text>
        <Escudo url={tip.match.awayCrest} />
      </View>
      <Text style={styles.meta}>
        {[
          tip.match.league,
          `${formatDate(tip.match.kickoffAt)} · ${formatTime(tip.match.kickoffAt)}`,
        ]
          .filter(Boolean)
          .join(' · ')}
      </Text>

      <View style={styles.pick}>
        <Text style={styles.pickText}>{escolha}</Text>
        <Icon name="chevron-right" size={18} color={colors.acc} />
      </View>
      <Text style={styles.note}>{t('tip.note', { count: data.model.trainedOn })}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.sur2,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.accLine,
    overflow: 'hidden',
  },
  pressed: { opacity: 0.85 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.brand,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  title: { flex: 1, fontSize: 14, fontWeight: '700', color: colors.onBrand },
  confidence: { fontSize: 12, fontWeight: '700', color: colors.onBrand },
  match: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.md,
  },
  crest: { width: 22, height: 22, resizeMode: 'contain' },
  teams: { flexShrink: 1, fontSize: 15, fontWeight: '700', color: colors.ink },
  meta: { fontSize: 12, color: colors.ink3, paddingHorizontal: spacing.md, marginTop: 2 },
  pick: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    margin: spacing.md,
    marginBottom: spacing.sm,
    backgroundColor: colors.accBg,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  pickText: { fontSize: 14, fontWeight: '700', color: colors.acc },
  note: {
    fontSize: 11,
    color: colors.ink3,
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.md,
  },
});
