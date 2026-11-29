import { useFocusEffect } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useCallback, useEffect, useState } from 'react';
import { FlatList, Image, Pressable, StyleSheet, Text, View } from 'react-native';

import type { FavoriteMatch } from '../../core/api/notificationTypes';
import { useI18n } from '../../core/i18n';
import { colors, radius, spacing } from '../../core/theme';
import { Button, Icon, Screen, TopBar } from '../../core/ui';
import { useSession } from '../../modules/auth/SessionContext';
import {
  cachedFavorites,
  setFavorite,
  subscribeFavorites,
  syncFavorites,
} from '../../modules/notifications/favoritesStore';
import type { RootStackParamList } from '../navigation/types';

type Props = NativeStackScreenProps<RootStackParamList, 'Favoritos'>;

/**
 * Partidas favoritas (RF38). Abre com a cópia local na hora e, em seguida,
 * pede ao servidor só o que mudou desde a última sincronização — inclusive o
 * que foi favoritado ou removido em outro aparelho.
 */
export function FavoritosScreen({ navigation }: Props) {
  const { t, formatDate, formatTime } = useI18n();
  const { user } = useSession();
  const [items, setItems] = useState<FavoriteMatch[]>([]);
  const [syncedAt, setSyncedAt] = useState<Date | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [failed, setFailed] = useState(false);

  const sync = useCallback(async () => {
    if (!user) return;
    setSyncing(true);
    try {
      setItems(await syncFavorites(user.id));
      setSyncedAt(new Date());
      setFailed(false);
    } catch {
      setFailed(true);
    } finally {
      setSyncing(false);
    }
  }, [user]);

  useEffect(() => {
    if (!user) return undefined;
    cachedFavorites(user.id).then(setItems);
    return subscribeFavorites(() => cachedFavorites(user.id).then(setItems));
  }, [user]);

  useFocusEffect(
    useCallback(() => {
      sync();
    }, [sync]),
  );

  const remove = (matchId: string) => {
    if (!user) return;
    setFavorite(user.id, matchId, false).catch(() => undefined);
  };

  return (
    <Screen
      scroll={false}
      contentStyle={styles.content}
      header={
        <TopBar
          title={t('notifications.favorites.title')}
          back="arrow"
          onBack={() => navigation.goBack()}
          right={
            <Pressable
              onPress={() => navigation.navigate('PreferenciasNotificacoes')}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={t('notifications.preferences')}
            >
              <Icon name="settings" size={22} color={colors.ink} />
            </Pressable>
          }
        />
      }
    >
      <FlatList
        data={items}
        keyExtractor={(item) => item.matchId}
        contentContainerStyle={styles.list}
        ListHeaderComponent={
          <Text style={[styles.sync, failed && styles.failed]}>
            {failed
              ? t('common.error')
              : syncing
                ? t('common.loading')
                : syncedAt
                  ? t('notifications.favorites.synced', { time: formatTime(syncedAt) })
                  : ''}
          </Text>
        }
        ListEmptyComponent={
          syncing ? null : (
            <View style={styles.empty}>
              <Text style={styles.muted}>{t('notifications.favorites.empty')}</Text>
              <Button
                label={t('notifications.prefs.teamsTitle')}
                variant="secondary"
                onPress={() => navigation.navigate('PreferenciasNotificacoes')}
              />
            </View>
          )
        }
        renderItem={({ item }) => {
          const match = item.match;
          return (
            <Pressable
              onPress={() => navigation.navigate('DetalhePartida', { partidaId: item.matchId })}
              accessibilityRole="button"
              style={styles.row}
            >
              <View style={styles.teams}>
                <View style={styles.team}>
                  {match?.homeCrest ? (
                    <Image source={{ uri: match.homeCrest }} style={styles.crest} />
                  ) : null}
                  <Text style={styles.teamName} numberOfLines={1}>
                    {match?.homeTeam ?? '—'}
                  </Text>
                  {match?.score.home !== null && match?.score.home !== undefined ? (
                    <Text style={styles.score}>{match.score.home}</Text>
                  ) : null}
                </View>
                <View style={styles.team}>
                  {match?.awayCrest ? (
                    <Image source={{ uri: match.awayCrest }} style={styles.crest} />
                  ) : null}
                  <Text style={styles.teamName} numberOfLines={1}>
                    {match?.awayTeam ?? '—'}
                  </Text>
                  {match?.score.away !== null && match?.score.away !== undefined ? (
                    <Text style={styles.score}>{match.score.away}</Text>
                  ) : null}
                </View>
                {match ? (
                  <Text style={styles.meta}>
                    {match.league ? `${match.league} · ` : ''}
                    {formatDate(match.kickoffAt)} · {formatTime(match.kickoffAt)}
                  </Text>
                ) : null}
              </View>
              <Pressable
                onPress={() => remove(item.matchId)}
                hitSlop={10}
                accessibilityRole="button"
                accessibilityLabel={t('notifications.favorites.remove')}
              >
                <Icon name="star" size={22} color={colors.warn} fill={colors.warn} />
              </Pressable>
            </Pressable>
          );
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { padding: 0, gap: 0, flex: 1 },
  list: { padding: spacing.xl, gap: spacing.sm, paddingBottom: spacing.xxxl },
  sync: { fontSize: 12, color: colors.ink3, marginBottom: spacing.sm },
  failed: { color: colors.dan },
  empty: { gap: spacing.md },
  muted: { fontSize: 13, color: colors.ink3 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.bd,
    borderRadius: radius.md,
  },
  teams: { flex: 1, gap: 4 },
  team: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  crest: { width: 18, height: 18, resizeMode: 'contain' },
  teamName: { flex: 1, fontSize: 14, color: colors.ink, fontWeight: '600' },
  score: { fontSize: 14, color: colors.ink, fontWeight: '700' },
  meta: { fontSize: 11, color: colors.ink3, marginTop: 2 },
});
