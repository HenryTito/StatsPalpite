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
import type { RankingEntry, UserPosition } from '../../core/api/types';
import { useI18n } from '../../core/i18n';
import { colors, spacing } from '../../core/theme';
import { AsyncBoundary, Icon, Screen, TopBar, type IconName } from '../../core/ui';
import { rankingRepository } from '../../infrastructure/repositories/apiRepositories';
import { useSession } from '../../modules/auth/SessionContext';
import { juntarPaginas, temMais } from '../../modules/ranking/domain/ranking';
import type { RootStackParamList } from '../navigation/types';

type Navigation = NativeStackNavigationProp<RootStackParamList>;

/** Página do ranking; o backend aceita até 100. */
const PAGE = 50;
/** Altura fixa da linha, para a lista não oscilar ao virtualizar. */
const ROW_HEIGHT = 61;

/**
 * Ranking global virtualizado (RF10), com paginação e a distância para subir
 * e para o líder (RF80). A pontuação muda a cada apuração de partida, então o
 * pull-to-refresh recarrega do começo.
 */
export function RankingScreen() {
  const { t, formatNumber } = useI18n();
  const { user } = useSession();
  const navigation = useNavigation<Navigation>();

  const [entries, setEntries] = useState<RankingEntry[]>([]);
  const [total, setTotal] = useState(0);
  const [position, setPosition] = useState<UserPosition | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const mounted = useRef(true);

  useEffect(
    () => () => {
      mounted.current = false;
    },
    [],
  );

  const load = useCallback(
    async (mode: 'initial' | 'refresh') => {
      if (mode === 'refresh') setRefreshing(true);
      try {
        const [page, mine] = await Promise.all([
          rankingRepository.list({ limit: PAGE, offset: 0 }),
          // A posição própria só existe para quem está autenticado.
          user ? rankingRepository.myPosition().catch(() => null) : Promise.resolve(null),
        ]);
        if (!mounted.current) return;
        setEntries(page.entries);
        setTotal(page.total);
        setPosition(mine);
        setError(null);
      } catch (caught) {
        if (mounted.current) setError(caught instanceof ApiError ? caught : ApiError.offline());
      } finally {
        if (mounted.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [user],
  );

  useEffect(() => {
    load('initial');
  }, [load]);

  const loadMore = useCallback(async () => {
    if (loadingMore || !temMais(entries.length, total)) return;
    setLoadingMore(true);
    try {
      const page = await rankingRepository.list({ limit: PAGE, offset: entries.length });
      if (!mounted.current) return;
      setEntries((current) => juntarPaginas(current, page.entries));
      setTotal(page.total);
    } catch {
      // A lista carregada continua válida; o próximo onEndReached tenta de novo.
    } finally {
      if (mounted.current) setLoadingMore(false);
    }
  }, [entries.length, loadingMore, total]);

  const pointsToLeader = position?.pointsToLeader ?? 0;

  const header = (
    <View>
      {position ? (
        <View style={styles.highlight}>
          <View>
            <Text style={styles.highlightLabel}>{t('ranking.yourPosition')}</Text>
            <Text style={styles.highlightValue}>#{position.position}</Text>
          </View>
          <View style={styles.highlightRight}>
            <Text style={styles.highlightPoints}>
              {formatNumber(position.points)} {t('ranking.points')}
            </Text>
            {position.position === 1 ? (
              <Text style={styles.highlightHint}>{t('ranking.leader')}</Text>
            ) : (
              <>
                {position.pointsToClimb > 0 ? (
                  <Text style={styles.highlightHint}>
                    {t('ranking.toClimb', { points: position.pointsToClimb })}
                  </Text>
                ) : null}
                {pointsToLeader > 0 ? (
                  <Text style={styles.highlightHint}>
                    {t('ranking.toLeader', { points: pointsToLeader })}
                  </Text>
                ) : null}
              </>
            )}
          </View>
        </View>
      ) : null}
      <View style={styles.links}>
        <RankingLink
          icon="list"
          label={t('ranking.history')}
          onPress={() => navigation.navigate('HistoricoRanking')}
        />
        <RankingLink
          icon="chart"
          label={t('ranking.stats')}
          onPress={() => navigation.navigate('Estatisticas')}
        />
      </View>
    </View>
  );

  return (
    <Screen
      brand
      scroll={false}
      contentStyle={styles.content}
      header={<TopBar title={t('ranking.title')} variant="large" />}
    >
      <AsyncBoundary
        loading={loading}
        error={error}
        hasData={entries.length > 0}
        onRetry={() => load('refresh')}
      >
        <FlatList
          data={entries}
          keyExtractor={(entry) => entry.userId}
          ListHeaderComponent={header}
          renderItem={({ item }) => {
            const self = item.userId === user?.id;
            return (
              // Tocar em alguém do ranking abre o perfil; a própria linha não faz nada.
              <Pressable
                onPress={
                  self
                    ? undefined
                    : () => navigation.navigate('PerfilUsuario', { usuarioId: item.userId })
                }
                accessibilityRole={self ? undefined : 'button'}
                style={({ pressed }) => [
                  styles.row,
                  self && styles.rowSelf,
                  pressed && !self && styles.rowPressed,
                ]}
              >
                <Text style={[styles.position, item.position === 1 && styles.positionLeader]}>
                  {item.position}
                </Text>
                <View style={[styles.avatar, self && styles.avatarSelf]}>
                  <Text style={[styles.initials, self && styles.initialsSelf]}>
                    {item.username.slice(0, 2).toUpperCase()}
                  </Text>
                </View>
                <Text style={[styles.name, self && styles.nameSelf]} numberOfLines={1}>
                  {item.username}
                  {self ? ` · ${t('ranking.you')}` : ''}
                </Text>
                <Text style={styles.points}>{formatNumber(item.points)}</Text>
              </Pressable>
            );
          }}
          onEndReached={loadMore}
          onEndReachedThreshold={0.5}
          initialNumToRender={15}
          windowSize={7}
          ListFooterComponent={
            loadingMore ? <ActivityIndicator color={colors.acc} style={styles.more} /> : null
          }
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
    </Screen>
  );
}

function RankingLink({
  icon,
  label,
  onPress,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
}) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={styles.link}>
      <Icon name={icon} size={18} color={colors.acc} />
      <Text style={styles.linkLabel} numberOfLines={1}>
        {label}
      </Text>
      <Icon name="chevron-right" size={16} color={colors.ink3} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  rowPressed: { opacity: 0.7 },
  content: { padding: 0, gap: 0 },
  list: { paddingBottom: spacing.xxxl },
  highlight: {
    paddingVertical: spacing.lg,
    paddingHorizontal: spacing.xl,
    backgroundColor: colors.accBg,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  highlightLabel: { fontSize: 12, color: colors.acc, fontWeight: '600' },
  highlightValue: { fontSize: 26, fontWeight: '600', color: colors.acc, marginTop: 2 },
  highlightRight: { alignItems: 'flex-end', flexShrink: 1, marginLeft: spacing.md },
  highlightPoints: { fontSize: 14, fontWeight: '600', color: colors.acc },
  highlightHint: { fontSize: 12, color: colors.acc, marginTop: 4, textAlign: 'right' },
  links: {
    flexDirection: 'row',
    gap: spacing.sm,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.md,
  },
  link: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 40,
    paddingHorizontal: spacing.md,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.bd,
  },
  linkLabel: { flex: 1, fontSize: 13, fontWeight: '600', color: colors.ink },
  row: {
    height: ROW_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: spacing.xl,
    borderBottomWidth: 1,
    borderBottomColor: colors.bd,
  },
  rowSelf: { backgroundColor: colors.accBg },
  position: { width: 30, fontSize: 14, fontWeight: '600', color: colors.ink2 },
  positionLeader: { color: colors.warn },
  avatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.sur2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarSelf: { backgroundColor: colors.brand },
  initials: { fontSize: 12, fontWeight: '600', color: colors.ink2 },
  initialsSelf: { color: colors.onBrand },
  name: { flex: 1, fontSize: 14, fontWeight: '600', color: colors.ink },
  nameSelf: { color: colors.acc },
  points: { fontSize: 14, fontWeight: '600', color: colors.ink },
  more: { marginVertical: spacing.lg },
});
