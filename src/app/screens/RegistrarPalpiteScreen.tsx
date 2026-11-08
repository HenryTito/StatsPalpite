import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { ApiError } from '../../core/api/ApiError';
import type { PredictionChoice } from '../../core/api/types';
import { useAsync } from '../../core/hooks/useAsync';
import { useI18n } from '../../core/i18n';
import { colors, radius, spacing } from '../../core/theme';
import {
  AsyncBoundary,
  BottomBar,
  Button,
  Field,
  FieldLabel,
  Icon,
  Screen,
  Slider,
  Surface,
  TopBar,
} from '../../core/ui';
import {
  matchRepository,
  predictionRepository,
} from '../../infrastructure/repositories/apiRepositories';
import { janelaPalpite } from '../../modules/palpites/domain/janelaPalpite';
import type { RootStackParamList } from '../navigation/types';

type Props = NativeStackScreenProps<RootStackParamList, 'RegistrarPalpite'>;

/** Multiplicadores de pontuação do RF09. */
const MULTIPLICADOR_VENCEDOR = 2;
const MULTIPLICADOR_PLACAR = 5;

const MIN_STAKE = 1;
const MAX_STAKE = 10;

export function RegistrarPalpiteScreen({ navigation, route }: Props) {
  const { t } = useI18n();
  const matchId = route.params?.partidaId ?? '';

  const [escolha, setEscolha] = useState<PredictionChoice>('home');
  const [pontos, setPontos] = useState(5);
  const [justificativa, setJustificativa] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  // A tela precisa saber QUAL partida está sendo palpitada: os nomes dos
  // times vêm da API, não de uma lista fixa no código.
  const {
    data: partida,
    loading,
    error,
    reload,
  } = useAsync(
    () =>
      matchId
        ? matchRepository.detail(matchId)
        : Promise.reject(new ApiError('Partida não informada', 400, 'MISSING_MATCH_ID')),
    [matchId],
  );

  const opcoes: { valor: PredictionChoice; rotulo: string }[] = partida
    ? [
        { valor: 'home', rotulo: partida.homeTeam?.name ?? '—' },
        { valor: 'draw', rotulo: t('prediction.draw') },
        { valor: 'away', rotulo: partida.awayTeam?.name ?? '—' },
      ]
    : [];

  const confirmar = async () => {
    setEnviando(true);
    setErro(null);
    try {
      await predictionRepository.create({
        matchId,
        choice: escolha,
        stake: pontos,
        justification: justificativa.trim() || undefined,
      });
      navigation.navigate('Tabs', { screen: 'MeusPalpites' });
    } catch (caught) {
      if (caught instanceof ApiError) {
        // Códigos conhecidos ganham um texto que o usuário entende.
        if (caught.code === 'ALREADY_PREDICTED') setErro(t('prediction.alreadyPredicted'));
        else if (caught.code === 'MATCH_STARTED') setErro(t('prediction.matchStarted'));
        else if (caught.code === 'MATCH_CLOSED') setErro(t('prediction.matchClosed'));
        else setErro(caught.message);
      } else {
        setErro(t('common.error'));
      }
    } finally {
      setEnviando(false);
    }
  };

  // A API recusaria de qualquer jeito; avisar antes evita preencher à toa.
  const janela = partida ? janelaPalpite(partida) : null;
  const fechada = janela !== null && janela !== 'aberta';
  const avisoFechada =
    janela === 'encerrada'
      ? t('prediction.matchClosed')
      : janela === 'em-andamento'
        ? t('prediction.matchStarted')
        : null;
  const bloqueado = enviando || !partida || fechada;

  const titulo = partida
    ? `${partida.homeTeam?.name} x ${partida.awayTeam?.name}`
    : t('prediction.title');

  return (
    <Screen
      header={<TopBar title={titulo} back="close" onBack={() => navigation.goBack()} />}
      contentStyle={styles.content}
      footer={
        <BottomBar>
          <Button
            label={enviando ? t('prediction.sending') : t('prediction.confirm')}
            onPress={bloqueado ? undefined : confirmar}
            disabled={bloqueado}
          />
        </BottomBar>
      }
    >
      <AsyncBoundary loading={loading} error={error} hasData={partida !== null} onRetry={reload}>
        {partida ? (
          <>
            <FieldLabel>{t('prediction.whoWins')}</FieldLabel>
            {opcoes.map((opcao) => {
              const selecionada = opcao.valor === escolha;
              return (
                <Pressable
                  key={opcao.valor}
                  onPress={() => setEscolha(opcao.valor)}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: selecionada }}
                  style={[styles.option, selecionada ? styles.optionSelected : styles.optionIdle]}
                >
                  <Text
                    style={[styles.optionLabel, selecionada && styles.optionLabelSelected]}
                    numberOfLines={1}
                  >
                    {opcao.rotulo}
                  </Text>
                  {selecionada ? <Icon name="check-circle" size={22} color={colors.sur} /> : null}
                </Pressable>
              );
            })}

            <View style={styles.pointsHeader}>
              <FieldLabel>{t('prediction.stake')}</FieldLabel>
              <Text style={styles.pointsValue}>{pontos}</Text>
            </View>
            <Slider value={pontos} min={MIN_STAKE} max={MAX_STAKE} onChange={setPontos} />

            <Surface>
              <View style={styles.payoutRow}>
                <Text style={styles.payoutLabel}>{t('prediction.payoutWinner')}</Text>
                <Text style={styles.payoutValue}>{pontos * MULTIPLICADOR_VENCEDOR} pts</Text>
              </View>
              <View style={[styles.payoutRow, styles.payoutRowSpaced]}>
                <Text style={styles.payoutLabel}>{t('prediction.payoutExact')}</Text>
                <Text style={styles.payoutValue}>{pontos * MULTIPLICADOR_PLACAR} pts</Text>
              </View>
            </Surface>

            <Field
              label={t('prediction.justification')}
              value={justificativa}
              onChangeText={setJustificativa}
              placeholder={t('prediction.justificationHint')}
              multiline
              autoCapitalize="sentences"
            />

            {(erro ?? avisoFechada) ? (
              <Text style={styles.erro}>{erro ?? avisoFechada}</Text>
            ) : null}
          </>
        ) : null}
      </AsyncBoundary>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { paddingBottom: spacing.xxxl },
  option: {
    height: 52,
    borderRadius: radius.lg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    gap: spacing.sm,
  },
  optionIdle: { borderWidth: 1, borderColor: colors.bd, backgroundColor: colors.sur2 },
  optionSelected: { borderWidth: 2, borderColor: colors.acc, backgroundColor: colors.accBg },
  optionLabel: { flex: 1, fontSize: 14, color: colors.ink },
  optionLabelSelected: { fontWeight: '600' },
  pointsHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 10,
  },
  pointsValue: { fontSize: 16, fontWeight: '600', color: colors.ink },
  payoutRow: { flexDirection: 'row', justifyContent: 'space-between' },
  payoutRowSpaced: { marginTop: 6 },
  payoutLabel: { fontSize: 13, color: colors.ink2 },
  payoutValue: { fontSize: 13, fontWeight: '600', color: colors.ink },
  erro: { fontSize: 13, color: colors.dan },
});
