import { useFocusEffect } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useCallback, useState } from 'react';
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';

import type { AppNotification, NotificationType } from '../../core/api/notificationTypes';
import { useAsync } from '../../core/hooks/useAsync';
import { useI18n } from '../../core/i18n';
import { colors, radius, spacing } from '../../core/theme';
import { AsyncBoundary, Icon, Screen, TopBar, type IconName } from '../../core/ui';
import { notificationRepository } from '../../infrastructure/repositories/notificationRepository';
import type { RootStackParamList } from '../navigation/types';

type Props = NativeStackScreenProps<RootStackParamList, 'Notificacoes'>;

const ICONS: Record<NotificationType, IconName> = {
  kickoff: 'play',
  reminder: 'calendar',
  score: 'ball',
  schedule: 'alert',
  probability: 'chart',
  team_match: 'shield',
  test: 'bell',
};

/** Caixa de notificações (B067): tudo o que o motor mandou, lido ou não. */
export function NotificacoesScreen({ navigation }: Props) {
  const { t, formatDate, formatTime } = useI18n();
  const { data, loading, error, reload } = useAsync(() => notificationRepository.list(), []);
  const [local, setLocal] = useState<Record<string, boolean>>({});
  const [refreshing, setRefreshing] = useState(false);

  // Volta das preferências ou de uma partida com a lista atualizada.
  useFocusEffect(
    useCallback(() => {
      reload();
    }, [reload]),
  );

  const items = (data?.notifications ?? []).map((item) =>
    local[item.id] ? { ...item, read: true } : item,
  );
  const unread = items.filter((item) => !item.read).length;

  const open = (item: AppNotification) => {
    if (!item.read) {
      setLocal((state) => ({ ...state, [item.id]: true }));
      notificationRepository.markRead(item.id).catch(() => undefined);
    }
    if (item.matchId) navigation.navigate('DetalhePartida', { partidaId: item.matchId });
  };

  const markAll = async () => {
    setLocal(Object.fromEntries(items.map((item) => [item.id, true])));
    await notificationRepository.markAllRead().catch(() => undefined);
  };

  return (
    <Screen
      scroll={false}
      contentStyle={styles.content}
      header={
        <TopBar
          title={t('notifications.title')}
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
      <AsyncBoundary
        loading={loading && !data}
        error={error}
        hasData={data !== null}
        onRetry={reload}
        isEmpty={data !== null && items.length === 0}
        emptyMessage={t('notifications.empty')}
      >
        <View style={styles.summary}>
          <Text style={styles.count}>{t('notifications.unread', { count: unread })}</Text>
          {unread > 0 ? (
            <Pressable onPress={markAll} hitSlop={8} accessibilityRole="button">
              <Text style={styles.markAll}>{t('notifications.markAll')}</Text>
            </Pressable>
          ) : null}
        </View>
        <FlatList
          data={items}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.list}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              tintColor={colors.acc}
              onRefresh={async () => {
                setRefreshing(true);
                reload();
                setRefreshing(false);
              }}
            />
          }
          renderItem={({ item }) => (
            <Pressable
              onPress={() => open(item)}
              accessibilityRole="button"
              style={[styles.row, !item.read && styles.rowUnread]}
            >
              <View style={styles.icon}>
                <Icon name={ICONS[item.type] ?? 'bell'} size={18} color={colors.acc} />
              </View>
              <View style={styles.body}>
                <View style={styles.titleLine}>
                  <Text style={styles.title} numberOfLines={1}>
                    {item.title}
                  </Text>
                  {!item.read ? <View style={styles.dot} /> : null}
                </View>
                <Text style={styles.text}>{item.body}</Text>
                <Text style={styles.meta}>
                  {t(`notifications.types.${item.type}`)} · {formatDate(item.createdAt)}{' '}
                  {formatTime(item.createdAt)}
                </Text>
                {item.delivery === 'suppressed' ? (
                  <Text style={styles.suppressed}>{t('notifications.suppressed')}</Text>
                ) : null}
              </View>
            </Pressable>
          )}
        />
      </AsyncBoundary>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { padding: 0, gap: 0, flex: 1 },
  summary: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.md,
  },
  count: { fontSize: 13, color: colors.ink2 },
  markAll: { fontSize: 13, color: colors.acc, fontWeight: '600' },
  list: { paddingHorizontal: spacing.xl, paddingBottom: spacing.xxxl, gap: spacing.sm },
  row: {
    flexDirection: 'row',
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.bd,
  },
  rowUnread: { backgroundColor: colors.sur2, borderColor: colors.accStrong },
  icon: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: colors.sur,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: { flex: 1, gap: 2 },
  titleLine: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  title: { flex: 1, fontSize: 14, fontWeight: '700', color: colors.ink },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.acc },
  text: { fontSize: 13, color: colors.ink2 },
  meta: { fontSize: 11, color: colors.ink3, marginTop: 2 },
  suppressed: { fontSize: 11, color: colors.warn },
});
