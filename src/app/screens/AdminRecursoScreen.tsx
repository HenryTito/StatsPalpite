import { useFocusEffect } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';

import { adminStyles } from './admin/estilos';
import { ApiError } from '../../core/api/ApiError';
import type { AdminRecord } from '../../core/api/types';
import { useI18n } from '../../core/i18n';
import { colors, spacing } from '../../core/theme';
import { AsyncBoundary, Button, Icon, Screen, TopBar } from '../../core/ui';
import { adminRepository } from '../../infrastructure/repositories/adminRepositories';
import type { RootStackParamList } from '../navigation/types';

type Props = NativeStackScreenProps<RootStackParamList, 'AdminRecurso'>;

const PAGE_SIZE = 20;

/** Lista genérica de um cadastro (B087), com busca e paginação. */
export function AdminRecursoScreen({ navigation, route }: Props) {
  const { t } = useI18n();
  const { resource, label } = route.params;
  const [busca, setBusca] = useState('');
  const [termo, setTermo] = useState('');
  const [itens, setItens] = useState<AdminRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [pagina, setPagina] = useState(1);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<ApiError | null>(null);
  const [pesquisavel, setPesquisavel] = useState(false);

  useEffect(() => {
    adminRepository
      .schema(resource)
      .then((schema) => setPesquisavel(schema.searchable))
      .catch(() => setPesquisavel(false));
  }, [resource]);

  useEffect(() => {
    const timer = setTimeout(() => setTermo(busca.trim()), 400);
    return () => clearTimeout(timer);
  }, [busca]);

  const carregar = useCallback(
    async (alvo: number) => {
      setCarregando(true);
      try {
        const resposta = await adminRepository.list(resource, {
          q: termo || undefined,
          page: alvo,
          pageSize: PAGE_SIZE,
        });
        setItens((atual) => (alvo === 1 ? resposta.items : [...atual, ...resposta.items]));
        setTotal(resposta.total);
        setPagina(alvo);
        setErro(null);
      } catch (caught) {
        setErro(caught instanceof ApiError ? caught : ApiError.offline());
      } finally {
        setCarregando(false);
      }
    },
    [resource, termo],
  );

  // Recarrega ao voltar do formulário, para mostrar o que acabou de mudar.
  useFocusEffect(
    useCallback(() => {
      carregar(1);
    }, [carregar]),
  );

  return (
    <Screen
      header={
        <TopBar
          title={label}
          back="arrow"
          onBack={() => navigation.goBack()}
          right={
            <Pressable
              onPress={() => navigation.navigate('AdminRegistro', { resource, label })}
              accessibilityRole="button"
              accessibilityLabel={t('admin.records.new')}
              hitSlop={8}
            >
              <Icon name="plus" size={24} color={colors.acc} />
            </Pressable>
          }
        />
      }
      contentStyle={{ gap: 10, paddingBottom: spacing.xxxl }}
    >
      {pesquisavel ? (
        <TextInput
          style={adminStyles.input}
          value={busca}
          onChangeText={setBusca}
          placeholder={t('admin.records.search')}
          placeholderTextColor={colors.ink3}
          autoCorrect={false}
        />
      ) : null}
      <Text style={adminStyles.muted}>{t('admin.records.total', { count: total })}</Text>
      <AsyncBoundary
        loading={carregando && itens.length === 0}
        error={erro}
        hasData={itens.length > 0 || !carregando}
        onRetry={() => carregar(1)}
        isEmpty={!carregando && itens.length === 0}
        emptyMessage={t('admin.records.empty')}
      >
        {itens.map((item) => (
          <Pressable
            key={item.id}
            onPress={() => navigation.navigate('AdminRegistro', { resource, label, id: item.id })}
            accessibilityRole="button"
            style={adminStyles.row}
          >
            <Text style={[adminStyles.rowTitle, { flex: 1 }]} numberOfLines={1}>
              {item._title}
            </Text>
            <Icon name="chevron-right" size={18} color={colors.ink3} />
          </Pressable>
        ))}
        {itens.length < total ? (
          <View style={{ marginTop: spacing.sm }}>
            <Button
              label={carregando ? t('common.loading') : t('admin.records.loadMore')}
              variant="secondary"
              height={40}
              disabled={carregando}
              onPress={() => carregar(pagina + 1)}
            />
          </View>
        ) : null}
      </AsyncBoundary>
    </Screen>
  );
}
