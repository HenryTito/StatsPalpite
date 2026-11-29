import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { SecaoAuditoria } from './admin/SecaoAuditoria';
import { SecaoCadastros } from './admin/SecaoCadastros';
import { SecaoModeracao } from './admin/SecaoModeracao';
import { SecaoResultados } from './admin/SecaoResultados';
import { SecaoUso } from './admin/SecaoUso';
import { useI18n } from '../../core/i18n';
import { spacing } from '../../core/theme';
import { Badge, Chip, Screen, TopBar } from '../../core/ui';
import type { RootStackParamList } from '../navigation/types';

type Props = NativeStackScreenProps<RootStackParamList, 'PainelAdmin'>;

type Secao = 'records' | 'results' | 'moderation' | 'audit' | 'usage';
const SECOES: Secao[] = ['records', 'results', 'moderation', 'audit', 'usage'];

/**
 * Painel de administração (RF14, RF25, RF64, RF85). Só aparece para quem tem
 * papel admin (a entrada fica no Perfil), e cada chamada é conferida de novo
 * no servidor: esconder o botão não é a proteção, é só a interface.
 */
export function PainelAdminScreen({ navigation }: Props) {
  const { t } = useI18n();
  const [secao, setSecao] = useState<Secao>('records');

  return (
    <Screen
      header={
        <>
          <TopBar
            title={t('admin.title')}
            back="arrow"
            onBack={() => navigation.goBack()}
            right={<Badge label={t('admin.badge')} tone="admin" />}
          />
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            // O ScrollView cresce para ocupar o espaço livre por padrão; no
            // cabeçalho isso empurrava o conteúdo para o pé da tela.
            style={styles.chipsScroll}
            contentContainerStyle={styles.chips}
          >
            {SECOES.map((item) => (
              <Chip
                key={item}
                label={t(`admin.sections.${item}`)}
                selected={item === secao}
                onPress={() => setSecao(item)}
              />
            ))}
          </ScrollView>
        </>
      }
      contentStyle={styles.content}
    >
      <View style={styles.section}>
        {secao === 'records' ? (
          <SecaoCadastros
            onOpen={(resource, label) => navigation.navigate('AdminRecurso', { resource, label })}
          />
        ) : null}
        {secao === 'results' ? (
          <SecaoResultados
            onOpen={(matchId, title) => navigation.navigate('AdminCorrecao', { matchId, title })}
          />
        ) : null}
        {secao === 'moderation' ? <SecaoModeracao /> : null}
        {secao === 'audit' ? <SecaoAuditoria /> : null}
        {secao === 'usage' ? <SecaoUso /> : null}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  chipsScroll: { flexGrow: 0 },
  chips: { paddingHorizontal: spacing.xl, paddingVertical: spacing.sm, gap: spacing.sm },
  content: { paddingBottom: spacing.xxxl },
  section: { gap: spacing.md },
});
