import { useIsFocused } from '@react-navigation/native';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useAsync } from '../../../core/hooks/useAsync';
import { useI18n } from '../../../core/i18n';
import { colors, radius, spacing } from '../../../core/theme';
import { Icon } from '../../../core/ui';
import { gamificationRepository } from '../../../infrastructure/repositories/sprint3Repositories';

type Props = {
  onOpen: (matchId: string) => void;
};

/**
 * Desafio do dia (RF61): uma partida em que palpitar é o desafio, e acertar
 * rende pontos extras. Mostra o estado do usuário: aceitar, aceito, vencido.
 * Sem desafio (dia sem partida aberta, ou sem rede), o card some.
 */
export function DesafioDoDia({ onOpen }: Props) {
  const { t, formatTime } = useI18n();
  // Recarrega ao voltar para a Home, depois de palpitar na partida.
  const focused = useIsFocused();
  const { data } = useAsync(
    () => (focused ? gamificationRepository.todayChallenge() : Promise.resolve(null)),
    [focused],
  );

  const challenge = data?.challenge;
  if (!challenge) return null;

  const match = challenge.match;
  const mine = challenge.myPrediction;
  const choiceName =
    mine?.choice === 'home'
      ? match.homeTeam?.name
      : mine?.choice === 'away'
        ? match.awayTeam?.name
        : t('prediction.draw');

  const status = !mine
    ? challenge.open
      ? t('challenge.cta')
      : t('challenge.closed')
    : mine.status === 'won'
      ? t('challenge.won', { points: challenge.bonusAwarded ?? challenge.bonusPoints })
      : mine.status === 'lost'
        ? t('challenge.lost')
        : `${t('challenge.accepted', { choice: choiceName ?? '' })} · ${t('challenge.waiting')}`;

  return (
    <Pressable
      onPress={() => onOpen(match.id)}
      accessibilityRole="button"
      accessibilityLabel={`${t('challenge.title')}: ${match.homeTeam?.name} x ${match.awayTeam?.name}`}
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}
    >
      <View style={styles.header}>
        <Icon name="target" size={18} color={colors.acc} />
        <Text style={styles.title}>{t('challenge.title')}</Text>
        <Text style={styles.bonus}>{t('challenge.bonus', { points: challenge.bonusPoints })}</Text>
      </View>
      <Text style={styles.teams} numberOfLines={1}>
        {match.homeTeam?.name} x {match.awayTeam?.name}
      </Text>
      <Text style={styles.meta}>
        {[match.league?.name, formatTime(match.kickoffAt)].filter(Boolean).join(' · ')}
      </Text>
      <Text
        style={[
          styles.status,
          mine?.status === 'won' && { color: colors.ok },
          mine?.status === 'lost' && { color: colors.dan },
        ]}
      >
        {status}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    borderColor: colors.acc,
    borderRadius: radius.lg,
    padding: spacing.md,
    gap: 6,
    backgroundColor: colors.sur,
  },
  pressed: { opacity: 0.85 },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  title: { fontSize: 14, fontWeight: '700', color: colors.ink, flex: 1 },
  bonus: { fontSize: 12, fontWeight: '600', color: colors.acc },
  teams: { fontSize: 15, fontWeight: '600', color: colors.ink },
  meta: { fontSize: 12, color: colors.ink3 },
  status: { fontSize: 13, fontWeight: '600', color: colors.acc },
});
