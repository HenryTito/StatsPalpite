import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { ApiError } from '../../core/api/ApiError';
import type { PublicPrediction } from '../../core/api/types';
import { useI18n } from '../../core/i18n';
import { colors, radius, spacing } from '../../core/theme';
import { AsyncBoundary, Button, Icon, Screen, SectionTitle, TopBar } from '../../core/ui';
import {
  predictionRepository,
  socialRepository,
} from '../../infrastructure/repositories/apiRepositories';
import { useSession } from '../../modules/auth/SessionContext';
import { juntarFeed, substituir } from '../../modules/social/domain/feed';
import type { RootStackParamList } from '../navigation/types';
import { PublicPredictionCard } from './social/PublicPredictionCard';
import { useSocialActions } from './social/useSocialActions';

type Navigation = NativeStackNavigationProp<RootStackParamList>;

/** Tamanho da página do feed, igual ao padrão do backend. */
const PAGE = 50;

/**
 * Aba Galera: destaque da rodada (RF46) e o feed de quem o usuário segue
 * (RF13), com curtidas e reações (RF46, RF65).
 */
export function FeedScreen() {
  const { t } = useI18n();
  const { user } = useSession();
  const navigation = useNavigation<Navigation>();

  const [items, setItems] = useState<PublicPrediction[]>([]);
  const [highlight, setHighlight] = useState<PublicPrediction | null>(null);
  const [following, setFollowing] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(true);
  const [error, setError] = useState<ApiError | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const mounted = useRef(true);

  useEffect(
    () => () => {
      mounted.current = false;
    },
    [],
  );

  const load = useCallback(async (mode: 'initial' | 'refresh') => {
    if (mode === 'refresh') setRefreshing(true);
    try {
      const [feed, top] = await Promise.all([
        socialRepository.feed(),
        predictionRepository.highlight().catch(() => ({ highlight: null })),
      ]);
      if (!mounted.current) return;
      setItems(feed.items);
      setFollowing(feed.following);
      setHighlight(top.highlight);
      setHasMore(feed.items.length >= PAGE);
      setError(null);
    } catch (caught) {
      if (mounted.current) setError(caught instanceof ApiError ? caught : ApiError.offline());
    } finally {
      if (mounted.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, []);

  useEffect(() => {
    load('initial');
    // Volta de outra tela (seguiu alguém na busca): o feed precisa refletir.
    const unsubscribe = navigation.addListener('focus', () => load('refresh'));
    return unsubscribe;
  }, [load, navigation]);

  const loadMore = useCallback(async () => {
    const last = items[items.length - 1];
    if (loadingMore || !hasMore || !last) return;
    setLoadingMore(true);
    try {
      const page = await socialRepository.feed(last.createdAt);
      if (!mounted.current) return;
      setItems((current) => juntarFeed(current, page.items));
      setHasMore(page.items.length >= PAGE);
    } catch {
      // A lista atual continua válida; o próximo onEndReached tenta de novo.
    } finally {
      if (mounted.current) setLoadingMore(false);
    }
  }, [hasMore, items, loadingMore]);

  const update = useCallback((next: PublicPrediction) => {
    setItems((current) => substituir(current, next));
    setHighlight((current) => (current?.id === next.id ? next : current));
  }, []);

  const onError = useCallback(
    (caught: ApiError) =>
      setNotice(caught.code === 'LIKE_SELF' ? t('social.ownPick') : t('social.actionFailed')),
    [t],
  );
  const { toggleLike, react } = useSocialActions(update, onError);

  useEffect(() => {
    if (!notice) return undefined;
    const timer = setTimeout(() => setNotice(null), 3000);
    return () => clearTimeout(timer);
  }, [notice]);

  const openUser = (userId: string) => navigation.navigate('PerfilUsuario', { usuarioId: userId });

  const header = (
    <View style={styles.headerBlock}>
      <SectionTitle>{t('social.highlight')}</SectionTitle>
      {highlight ? (
        <View style={styles.highlight}>
          <View style={styles.highlightBadge}>
            <Icon name="trophy" size={14} color={colors.onBrand} />
            <Text style={styles.highlightBadgeText}>{t('social.highlight')}</Text>
          </View>
          <PublicPredictionCard
            item={highlight}
            viewerId={user?.id}
            onPressUser={openUser}
            onToggleLike={toggleLike}
            onReact={react}
          />
        </View>
      ) : (
        <Text style={styles.muted}>{t('social.highlightEmpty')}</Text>
      )}
      {following ? <SectionTitle style={styles.feedTitle}>{t('social.feed')}</SectionTitle> : null}
    </View>
  );

  const empty =
    following === 0 ? (
      <View style={styles.empty}>
        <Icon name="users" size={36} color={colors.acc} />
        <Text style={styles.emptyTitle}>{t('social.emptyTitle')}</Text>
        <Text style={styles.muted}>{t('social.emptyBody')}</Text>
        <Button
          label={t('social.findPeople')}
          onPress={() => navigation.navigate('BuscarUsuarios')}
          style={styles.emptyButton}
        />
      </View>
    ) : (
      <Text style={styles.muted}>{t('social.emptyFollowing')}</Text>
    );

  return (
    <Screen
      brand
      scroll={false}
      contentStyle={styles.content}
      header={
        <TopBar
          title={t('social.title')}
          variant="large"
          right={
            <Pressable
              onPress={() => navigation.navigate('BuscarUsuarios')}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={t('social.findPeople')}
            >
              <Icon name="search" size={22} color={colors.onBrand} />
            </Pressable>
          }
        />
      }
    >
      <AsyncBoundary
        loading={loading}
        error={error}
        hasData={following !== null}
        onRetry={() => load('refresh')}
      >
        <FlatList
          data={items}
          keyExtractor={(item) => item.id}
          renderItem={({ item }) => (
            <PublicPredictionCard
              item={item}
              viewerId={user?.id}
              onPressUser={openUser}
              onToggleLike={toggleLike}
              onReact={react}
            />
          )}
          ListHeaderComponent={header}
          ListEmptyComponent={empty}
          ListFooterComponent={
            loadingMore ? <ActivityIndicator color={colors.acc} style={styles.more} /> : null
          }
          ItemSeparatorComponent={() => <View style={styles.separator} />}
          onEndReached={loadMore}
          onEndReachedThreshold={0.4}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => load('refresh')}
              tintColor={colors.acc}
              colors={[colors.acc]}
            />
          }
          contentContainerStyle={styles.list}
        />
      </AsyncBoundary>
      {notice ? (
        <View style={styles.toast} accessibilityLiveRegion="polite">
          <Text style={styles.toastText}>{notice}</Text>
        </View>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { padding: 0, gap: 0 },
  list: { padding: spacing.xl, paddingBottom: spacing.xxxl },
  headerBlock: { gap: spacing.md, marginBottom: spacing.md },
  highlight: {
    borderWidth: 1,
    borderColor: colors.accLine,
    borderRadius: 16,
    padding: spacing.sm,
    backgroundColor: colors.accBg,
    gap: spacing.sm,
  },
  highlightBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 4,
    backgroundColor: colors.brand,
    borderRadius: radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  highlightBadgeText: { fontSize: 11, fontWeight: '700', color: colors.onBrand },
  feedTitle: { marginTop: spacing.sm },
  muted: { fontSize: 13, color: colors.ink2, textAlign: 'center' },
  separator: { height: spacing.md },
  empty: { alignItems: 'center', gap: spacing.md, paddingVertical: spacing.xxl },
  emptyTitle: { fontSize: 16, fontWeight: '700', color: colors.ink },
  emptyButton: { alignSelf: 'stretch' },
  more: { marginVertical: spacing.lg },
  toast: {
    position: 'absolute',
    left: spacing.xl,
    right: spacing.xl,
    bottom: spacing.xl,
    backgroundColor: colors.sur2,
    borderRadius: radius.lg,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.bd2,
  },
  toastText: { fontSize: 13, color: colors.ink, textAlign: 'center' },
});
