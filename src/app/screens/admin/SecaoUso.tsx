import { Text, View } from 'react-native';

import { adminStyles } from './estilos';
import { useAsync } from '../../../core/hooks/useAsync';
import { useI18n } from '../../../core/i18n';
import { AsyncBoundary } from '../../../core/ui';
import { adminRepository } from '../../../infrastructure/repositories/adminRepositories';
import { BarRow } from '../stats/BarRow';

const DIAS = 7;

/** Relatório anônimo de tempo por tela (RF64). */
export function SecaoUso() {
  const { t, formatNumber } = useI18n();
  const { data, loading, error, reload } = useAsync(() => adminRepository.screenTime(DIAS), []);
  const telas = data?.screens ?? [];

  return (
    <View style={{ gap: 10 }}>
      <Text style={adminStyles.hint}>{t('admin.usage.hint', { days: DIAS })}</Text>
      <AsyncBoundary
        loading={loading}
        error={error}
        hasData={data !== null}
        onRetry={reload}
        isEmpty={!loading && telas.length === 0}
        emptyMessage={t('admin.usage.empty')}
      >
        {data ? (
          <Text style={adminStyles.rowTitle}>
            {t('admin.usage.total', { minutes: formatNumber(Math.round(data.totalSeconds / 60)) })}
          </Text>
        ) : null}
        {telas.map((tela) => (
          <BarRow
            key={tela.screen}
            label={tela.screen}
            value={tela.share}
            detail={t('admin.usage.line', { visits: tela.visits, avg: tela.averageSeconds })}
          />
        ))}
      </AsyncBoundary>
    </View>
  );
}
