import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';

import { DesafioDoDia } from './home/DesafioDoDia';
import { DicaDoDia } from './home/DicaDoDia';
import { PartidaCard } from './home/PartidaCard';
import { toPartida } from './home/toPartida';
import { ApiError } from '../../core/api/ApiError';
import type { MatchSummary } from '../../core/api/types';
import { useI18n } from '../../core/i18n';
import { colors, spacing } from '../../core/theme';
import { AsyncBoundary, Chip, Icon, Screen, TopBar } from '../../core/ui';
import { matchRepository } from '../../infrastructure/repositories/apiRepositories';
import { useSession } from '../../modules/auth/SessionContext';
import {
  configureNotifications,
  scheduleKickoffReminder,
} from '../../modules/notifications/matchNotifications';
import { useMatchFilter } from '../../modules/partidas/FilterContext';
import { toMatchQuery } from '../../modules/partidas/domain/filtroPartidas';
import { loadFavoriteMatchIds } from '../../modules/partidas/favoriteIds';
import { useForegroundSync } from '../../modules/sync/useForegroundSync';
import type { RootStackParamList } from '../navigation/types';

export function HomeScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { t, formatTime, formatDate } = useI18n();

  const { filter, clearFilter, activeCount } = useMatchFilter();
  const { user } = useSession();

  const [matches, setMatches] = useState<MatchSummary[]>([]);
  /** Próximos jogos, buscados só quando hoje não tem nenhum (Data FIFA, fim de rodada). */
  const [upcoming, setUpcoming] = useState<MatchSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<ApiError | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  /**
   * A filtragem acontece no servidor. O backend já indexa por data, liga,
   * time e situação; filtrar no app esconderia partidas que sequer chegaram
   * a ser buscadas, e a lista mudaria conforme a página carregada.
   */
  const carregar = useCallback(async () => {
    try {
      // RF16 (filtro avançado) e RF58 (ligas acompanhadas) viram uma consulta só.
      const followedLeagueIds = user?.followedLeagueIds ?? null;
      const query = toMatchQuery(filter, {
        followedLeagueIds,
        favoriteIds: filter.onlyFavorites ? await loadFavoriteMatchIds(user?.id) : [],
      });
      const response = query
        ? await matchRepository.list(query)
        : { matches: [] as MatchSummary[] };
      setMatches(response.matches);
      setError(null);

      // Sem filtro e sem jogo de hoje que ainda aceite palpite, mostra o que vem
      // pela frente. Antes só valia para dia vazio: num dia em que todos os
      // jogos já tinham acabado, a Home não tinha onde palpitar.
      const algumAberto = response.matches.some((match) => match.status === 'scheduled');
      if (!algumAberto && activeCount === 0) {
        const next = await matchRepository.list({
          status: 'scheduled',
          limit: 10,
          leagueIds: followedLeagueIds?.length ? followedLeagueIds.join(',') : undefined,
        });
        setUpcoming(next.matches);
      } else {
        setUpcoming([]);
      }
    } catch (caught) {
      setError(caught instanceof ApiError ? caught : ApiError.offline());
    } finally {
      setLoading(false);
    }
  }, [filter, activeCount, user?.followedLeagueIds]);

  useEffect(() => {
    carregar();
  }, [carregar]);

  // RF48: sincroniza a cada 5 min enquanto o app está em primeiro plano.
  const { lastSyncedAt } = useForegroundSync(carregar);

  /**
   * RF43: agenda o aviso de 5 minutos para as partidas que ainda vão começar.
   * Pedimos a permissão uma vez; negada, o app segue sem notificar.
   */
  useEffect(() => {
    if (matches.length === 0) return;

    let cancelled = false;
    (async () => {
      const allowed = await configureNotifications().catch(() => false);
      if (!allowed || cancelled) return;

      await Promise.all(
        matches
          .filter((match) => match.status === 'scheduled')
          .map((match) =>
            scheduleKickoffReminder({
              id: match.id,
              kickoffAt: match.kickoffAt,
              homeTeam: match.homeTeam?.name ?? '',
              awayTeam: match.awayTeam?.name ?? '',
            }).catch(() => null),
          ),
      );
    })();

    return () => {
      cancelled = true;
    };
  }, [matches]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await carregar();
    setRefreshing(false);
  }, [carregar]);

  const abrir = (match: MatchSummary) =>
    match.status === 'live'
      ? navigation.navigate('PartidaAoVivo', { partidaId: match.id })
      : navigation.navigate('DetalhePartida', { partidaId: match.id });

  return (
    <Screen
      brand
      header={
        <TopBar
          title={t('home.title')}
          variant="large"
          right={
            <View style={styles.actions}>
              <Pressable
                onPress={() => navigation.navigate('Busca')}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel={t('search.title')}
              >
                <Icon name="search" size={22} color={colors.onBrand} />
              </Pressable>
              <Pressable
                onPress={() => navigation.navigate('ResumoDiario')}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel={t('digest.title')}
              >
                <Icon name="bell" size={22} color={colors.onBrand} />
              </Pressable>
            </View>
          }
        />
      }
      scroll={false}
      contentStyle={styles.content}
    >
      <View style={styles.filters}>
        <Chip label={t('home.all')} selected={activeCount === 0} onPress={clearFilter} />
        {filter.leagueName ? (
          <Chip label={filter.leagueName} selected onPress={clearFilter} />
        ) : null}
        {filter.teamName ? <Chip label={filter.teamName} selected onPress={clearFilter} /> : null}
        {filter.date ? <Chip label={filter.date} selected onPress={clearFilter} /> : null}
        <Chip
          label={activeCount > 0 ? t('filters.active', { count: activeCount }) : t('home.filters')}
          selected={activeCount > 0}
          onPress={() => navigation.navigate('Filtros')}
        />
      </View>

      {/*
        O AsyncBoundary só cobre a carga inicial e o erro sem dados. A lista
        vazia é tratada dentro da rolagem: a dica do dia, o palpite múltiplo
        e o puxar-para-atualizar continuam disponíveis num dia sem jogos.
      */}
      <AsyncBoundary
        loading={loading}
        error={error}
        hasData={matches.length > 0 || upcoming.length > 0 || !loading}
        onRetry={carregar}
      >
        <ScrollView
          contentContainerStyle={styles.list}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.acc} />
          }
        >
          {/* Sprint 3 — gamificação: desafio do dia (RF61). */}
          <DesafioDoDia onOpen={(id) => navigation.navigate('DetalhePartida', { partidaId: id })} />
          <DicaDoDia onOpen={(id) => navigation.navigate('DetalhePartida', { partidaId: id })} />

          <Pressable
            onPress={() => navigation.navigate('PalpiteMultiplo')}
            accessibilityRole="button"
            style={({ pressed }) => [styles.multiple, pressed && styles.pressed]}
          >
            <Icon name="layers" size={20} color={colors.acc} />
            <View style={styles.multipleText}>
              <Text style={styles.multipleTitle}>{t('home.multiple')}</Text>
              <Text style={styles.multipleHint}>{t('home.multipleHint')}</Text>
            </View>
            <Icon name="chevron-right" size={18} color={colors.ink3} />
          </Pressable>

          {matches.some((match) => match.stale) ? (
            <Text style={styles.stale}>{t('home.staleWarning')}</Text>
          ) : null}

          {matches.map((match) => (
            <PartidaCard
              key={match.id}
              partida={toPartida(match, { t, formatTime, formatDate })}
              onPress={() => abrir(match)}
            />
          ))}

          {!loading && matches.length === 0 ? (
            <View style={styles.empty}>
              <Text style={styles.emptyTitle}>
                {activeCount > 0 ? t('filters.noResults') : t('home.noMatchesToday')}
              </Text>
            </View>
          ) : null}

          {upcoming.length > 0 ? (
            <View style={styles.empty}>
              <Text style={styles.emptyTitle}>{t('home.upcomingTitle')}</Text>
              <Text style={styles.emptyHint}>{t('home.upcomingHint')}</Text>
            </View>
          ) : null}

          {upcoming.map((match) => (
            <PartidaCard
              key={match.id}
              partida={toPartida(match, { t, formatTime, formatDate })}
              onPress={() => abrir(match)}
            />
          ))}

          {lastSyncedAt ? (
            <Text style={styles.synced}>
              {t('home.updatedAt', { time: formatTime(lastSyncedAt) })}
            </Text>
          ) : null}
        </ScrollView>
      </AsyncBoundary>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { padding: 0, gap: 0, flex: 1 },
  actions: { flexDirection: 'row', gap: spacing.lg, alignItems: 'center' },
  list: {
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.sm,
    gap: spacing.md,
    paddingBottom: spacing.xxxl,
  },
  filters: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.lg,
    paddingBottom: spacing.sm,
  },
  stale: { fontSize: 12, color: colors.warn, fontWeight: '600' },
  multiple: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    borderWidth: 1,
    borderColor: colors.bd,
    borderRadius: 14,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
  },
  pressed: { opacity: 0.8 },
  multipleText: { flex: 1 },
  multipleTitle: { fontSize: 14, fontWeight: '600', color: colors.ink },
  multipleHint: { fontSize: 12, color: colors.ink3 },
  empty: { paddingVertical: spacing.md, gap: spacing.xs },
  emptyTitle: { fontSize: 15, fontWeight: '600', color: colors.ink },
  emptyHint: { fontSize: 13, color: colors.ink2 },
  synced: { fontSize: 11, color: colors.ink3, textAlign: 'center', marginTop: spacing.sm },
});
