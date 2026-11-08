import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { FlatList, StyleSheet, Text, View } from 'react-native';

import { useAsync } from '../../core/hooks/useAsync';
import { useI18n } from '../../core/i18n';
import { colors, spacing } from '../../core/theme';
import { AsyncBoundary, Icon, Screen, TopBar } from '../../core/ui';
import { rankingRepository } from '../../infrastructure/repositories/apiRepositories';
import { formatarVariacao } from '../../modules/ranking/domain/ranking';
import type { RootStackParamList } from '../navigation/types';

type Props = NativeStackScreenProps<RootStackParamList, 'HistoricoRanking'>;

const tone = {
  subiu: { color: colors.ok, background: colors.okBg, icon: 'arrow-up' },
  caiu: { color: colors.dan, background: colors.danBg, icon: 'arrow-down' },
  manteve: { color: colors.ink2, background: colors.sur2, icon: 'minus' },
} as const;

/** Cada mudança de posição causada por uma apuração (RF84). */
export function HistoricoRankingScreen({ navigation }: Props) {
  const { t, formatDate, formatTime } = useI18n();
  const { data, loading, error, reload } = useAsync(() => rankingRepository.myChanges(), []);
  const changes = data?.changes ?? [];

  return (
    <Screen
      scroll={false}
      contentStyle={styles.content}
      header={
        <TopBar
          title={t('ranking.changes.title')}
          back="arrow"
          onBack={() => navigation.goBack()}
        />
      }
    >
      <AsyncBoundary
        loading={loading}
        error={error}
        hasData={data !== null}
        onRetry={reload}
        isEmpty={data !== null && changes.length === 0}
        emptyMessage={t('ranking.changes.empty')}
      >
        <FlatList
          data={changes}
          keyExtractor={(change) => change.id}
          contentContainerStyle={styles.list}
          ItemSeparatorComponent={() => <View style={styles.separator} />}
          renderItem={({ item }) => {
            const variacao = formatarVariacao(item.delta);
            const style = tone[variacao.direcao];
            const label =
              variacao.direcao === 'subiu'
                ? t('ranking.changes.up', { count: item.delta })
                : variacao.direcao === 'caiu'
                  ? t('ranking.changes.down', { count: Math.abs(item.delta) })
                  : t('ranking.changes.same');
            return (
              <View style={styles.row}>
                <View style={[styles.badge, { backgroundColor: style.background }]}>
                  <Icon name={style.icon} size={16} color={style.color} strokeWidth={2} />
                  <Text style={[styles.delta, { color: style.color }]}>{variacao.rotulo}</Text>
                </View>
                <View style={styles.body}>
                  <Text style={[styles.label, { color: style.color }]}>{label}</Text>
                  <Text style={styles.positions}>
                    {t('ranking.changes.positions', {
                      from: item.previousPosition,
                      to: item.newPosition,
                    })}
                    {'  ·  '}
                    {t('ranking.changes.points', { from: item.pointsBefore, to: item.pointsAfter })}
                  </Text>
                  {item.match ? (
                    <Text style={styles.match} numberOfLines={1}>
                      {item.match.label}
                    </Text>
                  ) : null}
                  <Text style={styles.date}>
                    {formatDate(item.at, { day: '2-digit', month: 'short' })} ·{' '}
                    {formatTime(item.at)}
                  </Text>
                </View>
              </View>
            );
          }}
        />
      </AsyncBoundary>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { padding: 0, gap: 0 },
  list: { padding: spacing.xl },
  separator: { height: 1, backgroundColor: colors.bd, marginVertical: spacing.md },
  row: { flexDirection: 'row', gap: spacing.md, alignItems: 'flex-start' },
  badge: {
    width: 56,
    paddingVertical: spacing.sm,
    borderRadius: 12,
    alignItems: 'center',
    gap: 2,
  },
  delta: { fontSize: 15, fontWeight: '700' },
  body: { flex: 1, gap: 3 },
  label: { fontSize: 14, fontWeight: '700' },
  positions: { fontSize: 13, color: colors.ink },
  match: { fontSize: 12, color: colors.ink2 },
  date: { fontSize: 11, color: colors.ink3 },
});
