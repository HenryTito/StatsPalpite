import { Pressable, Text, View } from 'react-native';

import { adminStyles } from './estilos';
import { useAsync } from '../../../core/hooks/useAsync';
import { useI18n } from '../../../core/i18n';
import { colors } from '../../../core/theme';
import { AsyncBoundary, Badge, Icon } from '../../../core/ui';
import { matchRepository } from '../../../infrastructure/repositories/apiRepositories';

function isoDay(offsetDays: number): string {
  const date = new Date();
  date.setDate(date.getDate() + offsetDays);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Partidas que já começaram nos últimos 7 dias, candidatas a correção (RF14). */
export function SecaoResultados({ onOpen }: { onOpen: (matchId: string, title: string) => void }) {
  const { t, formatDate, formatTime } = useI18n();
  const { data, loading, error, reload } = useAsync(
    () =>
      matchRepository.list({
        from: isoDay(-7),
        to: isoDay(0),
        order: 'kickoff_desc',
        limit: 100,
      }),
    [],
  );

  const agora = Date.now();
  const partidas = (data?.matches ?? []).filter(
    (match) => new Date(match.kickoffAt).getTime() <= agora && match.status !== 'cancelled',
  );

  return (
    <View style={{ gap: 10 }}>
      <Text style={adminStyles.hint}>{t('admin.results.hint')}</Text>
      <AsyncBoundary
        loading={loading}
        error={error}
        hasData={data !== null}
        onRetry={reload}
        isEmpty={!loading && partidas.length === 0}
        emptyMessage={t('admin.results.empty')}
      >
        {partidas.map((match) => {
          const titulo = `${match.homeTeam?.name ?? '—'} x ${match.awayTeam?.name ?? '—'}`;
          const placar =
            match.score.home !== null && match.score.away !== null
              ? `${match.score.home} x ${match.score.away}`
              : t('admin.results.noScore');
          return (
            <Pressable
              key={match.id}
              onPress={() => onOpen(match.id, titulo)}
              accessibilityRole="button"
              style={adminStyles.row}
            >
              <View style={adminStyles.rowText}>
                <Text style={adminStyles.rowTitle} numberOfLines={1}>
                  {titulo}
                </Text>
                <Text style={adminStyles.rowDetail}>
                  {formatDate(match.kickoffAt)} · {formatTime(match.kickoffAt)} ·{' '}
                  {match.league?.name ?? ''}
                </Text>
              </View>
              <Badge label={placar} tone={match.status === 'finished' ? 'neutral' : 'warn'} />
              <Icon name="chevron-right" size={18} color={colors.ink3} />
            </Pressable>
          );
        })}
      </AsyncBoundary>
    </View>
  );
}
