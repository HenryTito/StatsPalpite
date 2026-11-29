import { Pressable, Text, View } from 'react-native';

import { adminStyles } from './estilos';
import { useAsync } from '../../../core/hooks/useAsync';
import { useI18n } from '../../../core/i18n';
import { colors } from '../../../core/theme';
import { AsyncBoundary, Icon, type IconName } from '../../../core/ui';
import { adminRepository } from '../../../infrastructure/repositories/adminRepositories';

const ICONES: Record<string, IconName> = {
  leagues: 'trophy-cup',
  teams: 'shield',
  matches: 'calendar',
  venues: 'target',
  referees: 'card',
  players: 'shirt',
};

/** Lista dos cadastros administráveis, vinda do servidor (B087). */
export function SecaoCadastros({ onOpen }: { onOpen: (resource: string, label: string) => void }) {
  const { t } = useI18n();
  const { data, loading, error, reload } = useAsync(() => adminRepository.resources(), []);

  return (
    <View style={{ gap: 10 }}>
      <Text style={adminStyles.hint}>{t('admin.records.hint')}</Text>
      <AsyncBoundary loading={loading} error={error} hasData={data !== null} onRetry={reload}>
        {(data?.resources ?? []).map((resource) => (
          <Pressable
            key={resource.name}
            onPress={() => onOpen(resource.name, resource.label)}
            accessibilityRole="button"
            style={adminStyles.row}
          >
            <Icon name={ICONES[resource.name] ?? 'list'} size={20} color={colors.acc} />
            <Text style={[adminStyles.rowTitle, { flex: 1 }]}>{resource.label}</Text>
            <Icon name="chevron-right" size={18} color={colors.ink3} />
          </Pressable>
        ))}
      </AsyncBoundary>
    </View>
  );
}
