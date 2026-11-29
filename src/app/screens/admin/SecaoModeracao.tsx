import { useState } from 'react';
import { Text, View } from 'react-native';

import { adminStyles } from './estilos';
import { ApiError } from '../../../core/api/ApiError';
import { useAsync } from '../../../core/hooks/useAsync';
import { useI18n } from '../../../core/i18n';
import { spacing } from '../../../core/theme';
import { AsyncBoundary, Badge, Button } from '../../../core/ui';
import { adminRepository } from '../../../infrastructure/repositories/adminRepositories';

/** Fila de revisão da moderação colaborativa (RF85). */
export function SecaoModeracao() {
  const { t } = useI18n();
  const { data, loading, error, reload } = useAsync(() => adminRepository.moderationQueue(), []);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  const decidir = async (predictionId: string, decision: 'approve' | 'remove') => {
    setOcupado(predictionId);
    setErro(null);
    try {
      await adminRepository.moderate(predictionId, decision);
      reload();
    } catch (caught) {
      setErro(caught instanceof ApiError ? caught.message : t('common.error'));
    } finally {
      setOcupado(null);
    }
  };

  const itens = data?.items ?? [];

  return (
    <View style={{ gap: 10 }}>
      <Text style={adminStyles.hint}>
        {t('admin.moderation.hint', { threshold: data?.threshold ?? 3 })}
      </Text>
      {erro ? <Text style={adminStyles.error}>{erro}</Text> : null}
      <AsyncBoundary
        loading={loading}
        error={error}
        hasData={data !== null}
        onRetry={reload}
        isEmpty={!loading && itens.length === 0}
        emptyMessage={t('admin.moderation.empty')}
      >
        {itens.map((item) => (
          <View
            key={item.predictionId}
            style={[adminStyles.row, { flexDirection: 'column', alignItems: 'stretch' }]}
          >
            <View
              style={{ flexDirection: 'row', justifyContent: 'space-between', gap: spacing.sm }}
            >
              <Text style={adminStyles.rowTitle}>@{item.author ?? '—'}</Text>
              <View style={{ flexDirection: 'row', gap: 6 }}>
                {item.moderationStatus === 'hidden' ? (
                  <Badge label={t('admin.moderation.hidden')} tone="warn" />
                ) : null}
                <Badge label={t('admin.moderation.flags', { count: item.flags })} tone="danger" />
              </View>
            </View>
            {item.match ? <Text style={adminStyles.rowDetail}>{item.match}</Text> : null}
            <Text style={[adminStyles.hint, { fontStyle: 'italic' }]}>“{item.justification}”</Text>
            <Text style={adminStyles.rowDetail}>
              {(['spam', 'offensive', 'other'] as const)
                .filter((reason) => item.reasons[reason] > 0)
                .map((reason) => `${t(`moderation.reasons.${reason}`)}: ${item.reasons[reason]}`)
                .join(' · ')}
            </Text>
            <View style={{ flexDirection: 'row', gap: spacing.sm, marginTop: spacing.xs }}>
              <Button
                label={t('admin.moderation.approve')}
                variant="secondary"
                height={40}
                style={{ flex: 1 }}
                disabled={ocupado === item.predictionId}
                onPress={() => decidir(item.predictionId, 'approve')}
              />
              <Button
                label={t('admin.moderation.remove')}
                variant="danger"
                height={40}
                style={{ flex: 1 }}
                disabled={ocupado === item.predictionId}
                onPress={() => decidir(item.predictionId, 'remove')}
              />
            </View>
          </View>
        ))}
      </AsyncBoundary>
    </View>
  );
}
