import { Pressable, StyleSheet, Text, View } from 'react-native';

import { AudioPlayerButton } from './AudioPlayerButton';
import { DenunciarPalpite } from './DenunciarPalpite';
import type { PublicPrediction } from '../../../core/api/types';
import { useI18n } from '../../../core/i18n';
import { colors, radius, spacing } from '../../../core/theme';
import { Badge, Icon, type BadgeTone } from '../../../core/ui';
import { REACOES } from '../../../modules/social/domain/feed';

type Props = {
  item: PublicPrediction;
  /** Id de quem está vendo: o próprio palpite não pode ser curtido. */
  viewerId?: string | null;
  onPressUser?: (userId: string) => void;
  onToggleLike?: (item: PublicPrediction) => void;
  onReact?: (item: PublicPrediction, emoji: string) => void;
};

const statusTone: Record<PublicPrediction['status'], BadgeTone> = {
  pending: 'neutral',
  won: 'ok',
  lost: 'danger',
  cancelled: 'neutral',
};

/** Palpite de outra pessoa, com curtida (RF46) e reações (RF65). */
export function PublicPredictionCard({
  item,
  viewerId,
  onPressUser,
  onToggleLike,
  onReact,
}: Props) {
  const { t, formatDate, formatTime } = useI18n();
  const { social, match } = item;
  const own = item.user?.id === viewerId;

  const escolha =
    item.choice === 'home'
      ? (match?.homeTeam ?? t('social.choice.home'))
      : item.choice === 'away'
        ? (match?.awayTeam ?? t('social.choice.away'))
        : t('social.choice.draw');

  return (
    <View style={styles.card}>
      <View style={styles.header}>
        <Pressable
          onPress={item.user && onPressUser ? () => onPressUser(item.user!.id) : undefined}
          accessibilityRole="link"
          style={styles.user}
        >
          <View style={styles.avatar}>
            <Text style={styles.initials}>
              {(item.user?.username ?? '??').slice(0, 2).toUpperCase()}
            </Text>
          </View>
          <View style={styles.userText}>
            <Text style={styles.username}>{item.user?.username ?? '—'}</Text>
            <Text style={styles.when}>
              {formatDate(item.createdAt, { day: '2-digit', month: 'short' })} ·{' '}
              {formatTime(item.createdAt)}
            </Text>
          </View>
        </Pressable>
        <Badge
          label={t(`social.status.${item.status}`, { points: item.pointsAwarded ?? 0 })}
          tone={statusTone[item.status]}
        />
      </View>

      {match ? (
        <Text style={styles.match} numberOfLines={1}>
          {match.homeTeam} x {match.awayTeam}
          {match.league ? <Text style={styles.league}> · {match.league}</Text> : null}
        </Text>
      ) : null}

      <View style={styles.pick}>
        <Text style={styles.choice}>{escolha}</Text>
        {item.predictedScore ? (
          <Text style={styles.detail}>{t('social.exactScore', item.predictedScore)}</Text>
        ) : null}
        <Text style={styles.detail}>{t('social.stake', { stake: item.stake })}</Text>
      </View>

      {item.justification ? <Text style={styles.justification}>“{item.justification}”</Text> : null}
      {item.audio ? <AudioPlayerButton audio={item.audio} /> : null}
      {/* RF85: texto ocultado pela moderação, ou opção de denunciar. */}
      {item.moderated ? <Text style={styles.moderated}>{t('moderation.hiddenPublic')}</Text> : null}
      {item.justification && !own ? <DenunciarPalpite predictionId={item.id} /> : null}

      <View style={styles.actions}>
        <Pressable
          onPress={!own && onToggleLike ? () => onToggleLike(item) : undefined}
          disabled={own}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={
            own ? t('social.ownPick') : social.likedByMe ? t('social.unlike') : t('social.like')
          }
          accessibilityState={{ selected: social.likedByMe, disabled: own }}
          style={[styles.like, own && styles.disabled]}
        >
          <Icon
            name="heart"
            size={18}
            color={social.likedByMe ? colors.acc : colors.ink2}
            fill={social.likedByMe ? colors.acc : 'none'}
          />
          <Text style={[styles.likeCount, social.likedByMe && styles.active]}>{social.likes}</Text>
        </Pressable>

        <View style={styles.reactions}>
          {REACOES.map((emoji) => {
            const mine = social.myReactions.includes(emoji);
            const count = social.reactions[emoji] ?? 0;
            return (
              <Pressable
                key={emoji}
                onPress={onReact ? () => onReact(item, emoji) : undefined}
                accessibilityRole="button"
                accessibilityLabel={t('social.react', { emoji })}
                accessibilityState={{ selected: mine }}
                style={[styles.reaction, mine && styles.reactionMine]}
              >
                <Text style={styles.emoji}>{emoji}</Text>
                {count > 0 ? (
                  <Text style={[styles.reactionCount, mine && styles.active]}>{count}</Text>
                ) : null}
              </Pressable>
            );
          })}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  moderated: { fontSize: 12, color: colors.ink3, fontStyle: 'italic' },
  card: {
    borderWidth: 1,
    borderColor: colors.bd,
    borderRadius: 14,
    padding: 14,
    backgroundColor: colors.sur,
    gap: spacing.sm,
  },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  user: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexShrink: 1 },
  avatar: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: colors.accBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  initials: { fontSize: 12, fontWeight: '700', color: colors.acc },
  userText: { flexShrink: 1 },
  username: { fontSize: 14, fontWeight: '700', color: colors.ink },
  when: { fontSize: 11, color: colors.ink3 },
  match: { fontSize: 13, color: colors.ink2 },
  league: { color: colors.ink3 },
  pick: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm },
  choice: { fontSize: 15, fontWeight: '700', color: colors.acc },
  detail: { fontSize: 12, color: colors.ink2 },
  justification: { fontSize: 13, color: colors.ink2, fontStyle: 'italic' },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderTopWidth: 1,
    borderTopColor: colors.bd,
    paddingTop: spacing.sm,
    gap: spacing.sm,
  },
  like: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 4 },
  disabled: { opacity: 0.4 },
  likeCount: { fontSize: 13, fontWeight: '600', color: colors.ink2 },
  active: { color: colors.acc },
  reactions: { flexDirection: 'row', gap: 4, flexShrink: 1, flexWrap: 'wrap' },
  reaction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    paddingHorizontal: 6,
    height: 28,
    borderRadius: radius.pill,
    backgroundColor: colors.sur2,
  },
  reactionMine: { backgroundColor: colors.accBg, borderWidth: 1, borderColor: colors.accLine },
  emoji: { fontSize: 14 },
  reactionCount: { fontSize: 12, fontWeight: '600', color: colors.ink2 },
});
