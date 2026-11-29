import { useEffect, useState } from 'react';
import { ScrollView, Text, TextInput, View } from 'react-native';

import { adminStyles } from './estilos';
import { useAsync } from '../../../core/hooks/useAsync';
import { useI18n } from '../../../core/i18n';
import { colors, spacing } from '../../../core/theme';
import { AsyncBoundary, Chip } from '../../../core/ui';
import { adminRepository } from '../../../infrastructure/repositories/adminRepositories';

type Filtro = 'all' | 'auth' | 'prediction' | 'social' | 'admin';
const FILTROS: Filtro[] = ['all', 'auth', 'prediction', 'social', 'admin'];

/** Consulta do log de auditoria (RF25). */
export function SecaoAuditoria() {
  const { t, formatDate, formatTime } = useI18n();
  const [filtro, setFiltro] = useState<Filtro>('all');
  const [usuario, setUsuario] = useState('');
  const [usuarioAplicado, setUsuarioAplicado] = useState('');

  // Espera parar de digitar para não consultar a cada tecla.
  useEffect(() => {
    const timer = setTimeout(() => setUsuarioAplicado(usuario.trim()), 400);
    return () => clearTimeout(timer);
  }, [usuario]);

  const { data, loading, error, reload } = useAsync(
    () =>
      adminRepository.audit({
        action: filtro === 'all' ? undefined : filtro,
        username: usuarioAplicado || undefined,
        limit: 100,
      }),
    [filtro, usuarioAplicado],
  );

  const itens = data?.items ?? [];

  return (
    <View style={{ gap: 10 }}>
      <Text style={adminStyles.hint}>{t('admin.audit.hint')}</Text>
      <TextInput
        style={adminStyles.input}
        value={usuario}
        onChangeText={setUsuario}
        placeholder={t('admin.audit.username')}
        placeholderTextColor={colors.ink3}
        autoCapitalize="none"
        autoCorrect={false}
      />
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: spacing.sm }}
      >
        {FILTROS.map((item) => (
          <Chip
            key={item}
            label={t(`admin.audit.filters.${item}`)}
            selected={item === filtro}
            onPress={() => setFiltro(item)}
          />
        ))}
      </ScrollView>
      <AsyncBoundary
        loading={loading}
        error={error}
        hasData={data !== null}
        onRetry={reload}
        isEmpty={!loading && itens.length === 0}
        emptyMessage={t('admin.audit.empty')}
      >
        {itens.map((item) => (
          <View key={item.id} style={adminStyles.row}>
            <View style={adminStyles.rowText}>
              <Text style={adminStyles.rowTitle}>{item.action}</Text>
              <Text style={adminStyles.rowDetail} numberOfLines={1}>
                {item.user?.username ? `@${item.user.username}` : t('admin.audit.anonymous')}
                {item.resource ? ` · ${item.resource}` : ''}
              </Text>
            </View>
            <Text style={adminStyles.rowDetail}>
              {formatDate(item.at, { day: '2-digit', month: 'short' })} {formatTime(item.at)}
            </Text>
          </View>
        ))}
      </AsyncBoundary>
    </View>
  );
}
