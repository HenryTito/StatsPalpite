import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';

import { adminStyles } from './admin/estilos';
import { ApiError } from '../../core/api/ApiError';
import { useAsync } from '../../core/hooks/useAsync';
import { useI18n } from '../../core/i18n';
import { colors, radius, spacing } from '../../core/theme';
import {
  AsyncBoundary,
  BottomBar,
  Button,
  Card,
  Field,
  Screen,
  SectionTitle,
  TopBar,
} from '../../core/ui';
import { adminRepository } from '../../infrastructure/repositories/adminRepositories';
import { matchRepository } from '../../infrastructure/repositories/apiRepositories';
import type { RootStackParamList } from '../navigation/types';

type Props = NativeStackScreenProps<RootStackParamList, 'AdminCorrecao'>;

/**
 * Correção de resultado (RF14). O servidor reapura os palpites e move só a
 * diferença de pontos; a tela pede dois toques, um motivo, e mostra o que foi
 * recalculado e o histórico de correções da partida.
 */
export function AdminCorrecaoScreen({ navigation, route }: Props) {
  const { t, formatDate, formatTime } = useI18n();
  const { matchId, title } = route.params;

  const partida = useAsync(() => matchRepository.detail(matchId), [matchId]);
  const historico = useAsync(() => adminRepository.corrections(matchId), [matchId]);

  const [casa, setCasa] = useState('');
  const [fora, setFora] = useState('');
  const [motivo, setMotivo] = useState('');
  const [armado, setArmado] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [aviso, setAviso] = useState<{ texto: string; erro: boolean } | null>(null);

  // Preenche com o placar atual, que é o ponto de partida da correção.
  useEffect(() => {
    const score = partida.data?.score;
    if (score && score.home !== null && score.away !== null) {
      setCasa(String(score.home));
      setFora(String(score.away));
    }
  }, [partida.data]);

  useEffect(() => {
    if (!armado) return undefined;
    const timer = setTimeout(() => setArmado(false), 6000);
    return () => clearTimeout(timer);
  }, [armado]);

  const valido = /^\d{1,2}$/.test(casa) && /^\d{1,2}$/.test(fora) && motivo.trim().length >= 5;

  const enviar = async () => {
    if (!armado) {
      setArmado(true);
      return;
    }
    setEnviando(true);
    setAviso(null);
    try {
      const resultado = await adminRepository.correctResult(matchId, {
        homeGoals: Number(casa),
        awayGoals: Number(fora),
        reason: motivo.trim(),
      });
      setAviso({
        texto: resultado.changed
          ? t('admin.correction.done', {
              rescored: resultado.rescored,
              settled: resultado.newlySettled,
              points: resultado.pointsMoved,
            })
          : t('admin.correction.unchanged'),
        erro: false,
      });
      setMotivo('');
      partida.reload();
      historico.reload();
    } catch (caught) {
      setAviso({
        texto: caught instanceof ApiError ? caught.message : t('common.error'),
        erro: true,
      });
    } finally {
      setArmado(false);
      setEnviando(false);
    }
  };

  const atual = partida.data?.score;
  const placarAtual =
    atual && atual.home !== null && atual.away !== null ? `${atual.home} x ${atual.away}` : '—';

  return (
    <Screen
      header={
        <TopBar
          title={t('admin.correction.title')}
          back="arrow"
          onBack={() => navigation.goBack()}
        />
      }
      contentStyle={styles.content}
      footer={
        <BottomBar>
          <Button
            label={
              enviando
                ? t('common.loading')
                : armado
                  ? t('admin.correction.confirm')
                  : t('admin.correction.submit')
            }
            variant="danger"
            disabled={!valido || enviando}
            onPress={valido && !enviando ? enviar : undefined}
          />
        </BottomBar>
      }
    >
      <Card>
        <Text style={styles.match}>{title}</Text>
        <Text style={adminStyles.rowDetail}>
          {t('admin.correction.current')}: {placarAtual}
        </Text>
      </Card>

      <SectionTitle>{t('admin.correction.newScore')}</SectionTitle>
      <View style={styles.scoreRow}>
        <TextInput
          style={styles.scoreInput}
          value={casa}
          onChangeText={(texto) => {
            setCasa(texto.replace(/\D/g, ''));
            setArmado(false);
          }}
          keyboardType="numeric"
          maxLength={2}
          accessibilityLabel={`${title} — mandante`}
        />
        <Text style={styles.versus}>x</Text>
        <TextInput
          style={styles.scoreInput}
          value={fora}
          onChangeText={(texto) => {
            setFora(texto.replace(/\D/g, ''));
            setArmado(false);
          }}
          keyboardType="numeric"
          maxLength={2}
          accessibilityLabel={`${title} — visitante`}
        />
      </View>

      <Field
        label={t('admin.correction.reason')}
        value={motivo}
        onChangeText={(texto) => {
          setMotivo(texto);
          setArmado(false);
        }}
        placeholder={t('admin.correction.reasonPlaceholder')}
        autoCapitalize="sentences"
        multiline
      />

      {aviso ? (
        <View style={[styles.aviso, aviso.erro ? styles.avisoErro : styles.avisoOk]}>
          <Text style={aviso.erro ? adminStyles.error : adminStyles.success}>{aviso.texto}</Text>
        </View>
      ) : null}

      <SectionTitle>{t('admin.correction.history')}</SectionTitle>
      <AsyncBoundary
        loading={historico.loading}
        error={historico.error}
        hasData={historico.data !== null}
        onRetry={historico.reload}
        isEmpty={!historico.loading && (historico.data?.corrections.length ?? 0) === 0}
        emptyMessage={t('admin.correction.historyEmpty')}
      >
        {(historico.data?.corrections ?? []).map((item) => (
          <View key={item.id} style={adminStyles.row}>
            <View style={adminStyles.rowText}>
              <Text style={adminStyles.rowTitle}>
                {t('admin.correction.historyLine', {
                  from:
                    item.previous.home !== null && item.previous.away !== null
                      ? `${item.previous.home} x ${item.previous.away}`
                      : '—',
                  to: `${item.score.home} x ${item.score.away}`,
                  admin: item.admin ?? '—',
                })}
              </Text>
              <Text style={adminStyles.rowDetail}>“{item.reason}”</Text>
            </View>
            <Text style={adminStyles.rowDetail}>
              {formatDate(item.at, { day: '2-digit', month: 'short' })} {formatTime(item.at)}
            </Text>
          </View>
        ))}
      </AsyncBoundary>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { gap: spacing.md, paddingBottom: spacing.xxxl },
  match: { fontSize: 15, fontWeight: '700', color: colors.ink, marginBottom: 4 },
  scoreRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  scoreInput: {
    width: 64,
    height: 52,
    borderWidth: 1,
    borderColor: colors.bd,
    borderRadius: 10,
    textAlign: 'center',
    fontSize: 20,
    fontWeight: '700',
    color: colors.ink,
    backgroundColor: colors.sur2,
  },
  versus: { fontSize: 14, color: colors.ink3 },
  aviso: { borderRadius: radius.lg, padding: spacing.md },
  avisoOk: { backgroundColor: colors.okBg },
  avisoErro: { backgroundColor: colors.danBg },
});
