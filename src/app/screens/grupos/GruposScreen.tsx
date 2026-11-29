import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { ApiError } from '../../../core/api/ApiError';
import { useAsync } from '../../../core/hooks/useAsync';
import { useI18n } from '../../../core/i18n';
import { colors, spacing } from '../../../core/theme';
import {
  AsyncBoundary,
  Badge,
  Button,
  Card,
  Field,
  Icon,
  Screen,
  SectionTitle,
  TopBar,
} from '../../../core/ui';
import { groupRepository } from '../../../infrastructure/repositories/complementaresRepositories';
import { normalizarCodigo } from '../../../modules/grupos/codigo';
import type { RootStackParamList } from '../../navigation/types';

type Props = NativeStackScreenProps<RootStackParamList, 'Grupos'>;

/** Grupos privados (RF23): meus grupos, criar um e entrar com código. */
export function GruposScreen({ navigation }: Props) {
  const { t } = useI18n();
  const lista = useAsync(() => groupRepository.list(), []);
  const [nome, setNome] = useState('');
  const [codigo, setCodigo] = useState('');
  const [enviando, setEnviando] = useState<'criar' | 'entrar' | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  // Voltar do detalhe (saiu do grupo, trocou o código) precisa refletir aqui.
  useEffect(() => navigation.addListener('focus', lista.reload), [navigation, lista.reload]);

  const executar = async (acao: 'criar' | 'entrar') => {
    setEnviando(acao);
    setErro(null);
    try {
      const grupo =
        acao === 'criar'
          ? await groupRepository.create(nome.trim())
          : await groupRepository.join(normalizarCodigo(codigo));
      setNome('');
      setCodigo('');
      navigation.navigate('Grupo', { grupoId: grupo.id });
    } catch (caught) {
      setErro(caught instanceof ApiError ? caught.message : t('common.error'));
    } finally {
      setEnviando(null);
    }
  };

  const grupos = lista.data?.groups ?? [];

  return (
    <Screen
      header={<TopBar title={t('groups.title')} back="arrow" onBack={() => navigation.goBack()} />}
      contentStyle={styles.content}
    >
      <AsyncBoundary
        loading={lista.loading && !lista.data}
        error={lista.data ? null : lista.error}
        hasData={lista.data !== null}
        onRetry={lista.reload}
      >
        {grupos.length === 0 ? (
          <Text style={styles.muted}>{t('groups.empty')}</Text>
        ) : (
          grupos.map((grupo) => (
            <Card
              key={grupo.id}
              onPress={() => navigation.navigate('Grupo', { grupoId: grupo.id })}
            >
              <View style={styles.row}>
                <Icon name="users" size={20} color={colors.acc} />
                <View style={styles.texts}>
                  <Text style={styles.name}>{grupo.name}</Text>
                  <Text style={styles.muted}>
                    {t('groups.members', { count: grupo.memberCount })}
                  </Text>
                </View>
                {grupo.role === 'owner' ? <Badge label={t('groups.owner')} /> : null}
                <Icon name="chevron-right" size={18} color={colors.ink3} />
              </View>
            </Card>
          ))
        )}
      </AsyncBoundary>

      <SectionTitle style={styles.section}>{t('groups.createTitle')}</SectionTitle>
      <Field
        value={nome}
        onChangeText={(texto) => setNome(texto.slice(0, 40))}
        placeholder={t('groups.namePlaceholder')}
        autoCapitalize="sentences"
      />
      <Button
        label={enviando === 'criar' ? t('common.loading') : t('groups.create')}
        onPress={nome.trim().length >= 3 && !enviando ? () => executar('criar') : undefined}
      />

      <SectionTitle style={styles.section}>{t('groups.joinTitle')}</SectionTitle>
      <Field
        value={codigo}
        onChangeText={(texto) => setCodigo(texto.toUpperCase().slice(0, 9))}
        placeholder={t('groups.codePlaceholder')}
        autoCapitalize="none"
      />
      <Button
        label={enviando === 'entrar' ? t('common.loading') : t('groups.join')}
        variant="secondary"
        onPress={
          normalizarCodigo(codigo).length === 8 && !enviando ? () => executar('entrar') : undefined
        }
      />

      {erro ? <Text style={styles.erro}>{erro}</Text> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { gap: spacing.md, paddingBottom: spacing.xxxl },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  texts: { flex: 1, gap: 2 },
  name: { fontSize: 15, fontWeight: '600', color: colors.ink },
  muted: { fontSize: 13, color: colors.ink3 },
  section: { marginTop: spacing.lg },
  erro: { fontSize: 13, color: colors.dan },
});
