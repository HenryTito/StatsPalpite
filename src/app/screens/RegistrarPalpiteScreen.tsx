import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { AnalysisPanel } from './palpites/AnalysisPanel';
import { BudgetBar } from './palpites/BudgetBar';
import { GravadorAudio, type AudioGravado } from './palpites/GravadorAudio';
import { Stepper } from './palpites/Stepper';
import { mensagemDeErro } from './palpites/erroPalpite';
import { ApiError } from '../../core/api/ApiError';
import type { PredictionChoice, PredictionInput } from '../../core/api/types';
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
import { audioRepository } from '../../infrastructure/repositories/complementaresRepositories';
import { CachedNotice } from '../../modules/offline/CachedNotice';
import { useOffline } from '../../modules/offline/OfflineContext';
import { isStale } from '../../modules/offline/domain/sync';
import { useMatchDetail } from '../../modules/offline/useMatchDetail';
import { janelaPalpite } from '../../modules/palpites/domain/janelaPalpite';
import {
  ajustarPlacar,
  avaliarOrcamento,
  MAX_APOSTA,
  MAX_GOLS,
  MIN_APOSTA,
  placarCoerente,
  retornoPotencial,
  type Placar,
} from '../../modules/palpites/domain/regrasPalpite';
import type { RootStackParamList } from '../navigation/types';

type Props = NativeStackScreenProps<RootStackParamList, 'RegistrarPalpite'>;

/** A análise só é refeita quando a aposta para de mexer por este tempo. */
const DEBOUNCE_MS = 400;

const MAX_JUSTIFICATIVA = 500;

/** Placar inicial de cada escolha, quando o usuário liga o placar exato. */
const PLACAR_INICIAL: Record<PredictionChoice, Placar> = {
  home: { home: 1, away: 0 },
  draw: { home: 1, away: 1 },
  away: { home: 0, away: 1 },
};

export function RegistrarPalpiteScreen({ navigation, route }: Props) {
  const { t } = useI18n();
  const matchId = route.params?.partidaId ?? '';

  const [escolha, setEscolha] = useState<PredictionChoice>('home');
  const [pontos, setPontos] = useState(5);
  const [placar, setPlacar] = useState<Placar | null>(null);
  const [avisoPlacar, setAvisoPlacar] = useState<string | null>(null);
  const [justificativa, setJustificativa] = useState('');
  // RF50 (Sprint 3): áudio opcional, enviado depois que o palpite é salvo.
  const [audio, setAudio] = useState<AudioGravado | null>(null);
  /** Palpite já salvo cujo áudio falhou: confirmar de novo só reenvia o áudio. */
  const [palpiteSalvo, setPalpiteSalvo] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [pontosAnalise, setPontosAnalise] = useState(pontos);

  useEffect(() => {
    const timer = setTimeout(() => setPontosAnalise(pontos), DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [pontos]);

  // A tela precisa saber QUAL partida está sendo palpitada: os nomes dos
  // times vêm da API, não de uma lista fixa no código.
  // Sprint 3 — offline: sem rede, a partida vem da cópia local (RF05).
  const { data: partida, loading, error, reload, cachedAt } = useMatchDetail(matchId);
  const offline = useOffline();
  const semRede = !offline.isOnline || cachedAt !== null;

  const orcamento = useAsync(() => predictionRepository.budget(), []);
  // A análise falhar não impede palpitar: a seção apenas some com um aviso.
  const analise = useAsync(
    () =>
      matchId
        ? matchRepository.analysis(matchId, pontosAnalise)
        : Promise.reject(new Error('sem partida')),
    [matchId, pontosAnalise],
  );

  const nomes: Record<PredictionChoice, string> = {
    home: partida?.homeTeam?.name ?? '—',
    draw: t('prediction.draw'),
    away: partida?.awayTeam?.name ?? '—',
  };

  const escolher = (valor: PredictionChoice) => {
    setEscolha(valor);
    setErro(null);
    // Trocar o vencedor não apaga o placar: ele é ajustado e o usuário é avisado.
    if (placar && !placarCoerente(valor, placar)) {
      setPlacar(ajustarPlacar(valor, placar));
      setAvisoPlacar(t('prediction.scoreAdjusted', { team: nomes[valor] }));
    } else {
      setAvisoPlacar(null);
    }
  };

  /** Mexer num lado do placar pode mudar o vencedor; a escolha acompanha. */
  const mudarPlacar = (lado: 'home' | 'away', gols: number) => {
    if (!placar) return;
    const proximo = { ...placar, [lado]: gols };
    setPlacar(proximo);
    setAvisoPlacar(null);
    const vencedor: PredictionChoice =
      proximo.home > proximo.away ? 'home' : proximo.home < proximo.away ? 'away' : 'draw';
    if (vencedor !== escolha) setEscolha(vencedor);
  };

  const usarPlacar = (sugerido: Placar) => {
    setPlacar(sugerido);
    setAvisoPlacar(null);
  };

  const situacao = orcamento.data ? avaliarOrcamento(orcamento.data, pontos) : null;

  /** RF52: sem rede, o palpite vai para a fila e sai sozinho quando a conexão voltar. */
  const guardarParaDepois = async (input: PredictionInput) => {
    const rotulo = `${partida?.homeTeam?.name ?? '—'} x ${partida?.awayTeam?.name ?? '—'} · ${nomes[escolha]} · ${pontos} pts`;
    await offline.enqueuePrediction(input, rotulo);
    navigation.replace('Offline');
  };

  const confirmar = async () => {
    setEnviando(true);
    setErro(null);
    const input: PredictionInput = {
      matchId,
      choice: escolha,
      stake: pontos,
      predictedScore: placar ?? undefined,
      justification: justificativa.trim() || undefined,
    };
    let salvoId = palpiteSalvo;
    try {
      // Sem rede, o palpite vai para a fila. O áudio não entra na fila: ele
      // depende do palpite já existir no servidor (limitação documentada).
      if (semRede && !salvoId) {
        await guardarParaDepois(input);
        return;
      }
      if (!salvoId) {
        const criado = await predictionRepository.create(input);
        salvoId = criado.id;
      }
      if (audio) {
        try {
          await audioRepository.upload(salvoId, audio.uri, audio.durationMs);
        } catch (falha) {
          setPalpiteSalvo(salvoId);
          setErro(
            t('audio.uploadFailed', {
              reason: falha instanceof ApiError ? falha.message : t('common.error'),
            }),
          );
          return;
        }
      }
      navigation.popTo('Tabs', { screen: 'MeusPalpites' });
    } catch (caught) {
      // O NetInfo pode dizer "conectado" com o servidor fora do alcance.
      if (caught instanceof ApiError && caught.isNetworkError) {
        await guardarParaDepois(input);
        return;
      }
      setErro(mensagemDeErro(caught, t));
      // O orçamento pode ter mudado em outra tela; a mensagem precisa do número atual.
      if (caught instanceof ApiError && caught.code === 'DAILY_BUDGET_EXCEEDED') orcamento.reload();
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
  const estouraOrcamento = situacao !== null && !situacao.cabe;
  const placarInvalido = placar !== null && !placarCoerente(escolha, placar);
  // RF68: com a cópia local passada de 48 h, não dá para palpitar com segurança.
  const dadoVelho = cachedAt !== null && isStale(cachedAt);
  const bloqueado =
    enviando || !partida || fechada || estouraOrcamento || placarInvalido || dadoVelho;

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
            label={
              enviando
                ? t('prediction.sending')
                : semRede
                  ? t('offline.prediction.saveOffline')
                  : t('prediction.confirm')
            }
            onPress={bloqueado ? undefined : confirmar}
            disabled={bloqueado}
          />
        </BottomBar>
      }
    >
      <AsyncBoundary loading={loading} error={error} hasData={partida !== null} onRetry={reload}>
        {partida ? (
          <>
            <CachedNotice cachedAt={cachedAt} />
            {semRede ? (
              <Text style={styles.offlineHint}>{t('offline.prediction.queued')}</Text>
            ) : null}
            {orcamento.data ? <BudgetBar budget={orcamento.data} stake={pontos} /> : null}

            <FieldLabel>{t('prediction.whoWins')}</FieldLabel>
            {(['home', 'draw', 'away'] as const).map((valor) => {
              const selecionada = valor === escolha;
              return (
                <Pressable
                  key={valor}
                  onPress={() => escolher(valor)}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: selecionada }}
                  style={[styles.option, selecionada ? styles.optionSelected : styles.optionIdle]}
                >
                  <Text
                    style={[styles.optionLabel, selecionada && styles.optionLabelSelected]}
                    numberOfLines={1}
                  >
                    {nomes[valor]}
                  </Text>
                  {selecionada ? <Icon name="check-circle" size={22} color={colors.acc} /> : null}
                </Pressable>
              );
            })}

            <View style={styles.pointsHeader}>
              <FieldLabel>{t('prediction.stake')}</FieldLabel>
              <Text style={styles.pointsValue}>{pontos}</Text>
            </View>
            <Slider value={pontos} min={MIN_APOSTA} max={MAX_APOSTA} onChange={setPontos} />

            <Surface style={styles.scoreBox}>
              <View style={styles.scoreHeader}>
                <View style={styles.scoreTitle}>
                  <Text style={styles.scoreLabel}>{t('prediction.exactScore')}</Text>
                  <Text style={styles.caption}>{t('prediction.exactScoreHint')}</Text>
                </View>
                <Pressable
                  onPress={() => {
                    setPlacar(placar ? null : PLACAR_INICIAL[escolha]);
                    setAvisoPlacar(null);
                  }}
                  accessibilityRole="switch"
                  accessibilityState={{ checked: placar !== null }}
                  hitSlop={8}
                >
                  <Text style={styles.link}>
                    {placar ? t('prediction.removeScore') : t('prediction.addScore')}
                  </Text>
                </Pressable>
              </View>

              {placar ? (
                <View style={styles.scoreRow}>
                  <View style={styles.scoreSide}>
                    <Text style={styles.scoreTeam} numberOfLines={1}>
                      {nomes.home}
                    </Text>
                    <Stepper
                      value={placar.home}
                      min={0}
                      max={MAX_GOLS}
                      label={nomes.home}
                      onChange={(gols) => mudarPlacar('home', gols)}
                    />
                  </View>
                  <Text style={styles.scoreX}>x</Text>
                  <View style={styles.scoreSide}>
                    <Text style={styles.scoreTeam} numberOfLines={1}>
                      {nomes.away}
                    </Text>
                    <Stepper
                      value={placar.away}
                      min={0}
                      max={MAX_GOLS}
                      label={nomes.away}
                      onChange={(gols) => mudarPlacar('away', gols)}
                    />
                  </View>
                </View>
              ) : null}
              {avisoPlacar ? <Text style={styles.notice}>{avisoPlacar}</Text> : null}
              {placarInvalido ? (
                <Text style={styles.erro}>{t('prediction.scoreMustMatch')}</Text>
              ) : null}

              <View style={styles.payoutRow}>
                <Text style={styles.payoutLabel}>{t('prediction.payoutIfHit')}</Text>
                <Text style={styles.payoutValue}>
                  {t('prediction.points', { value: retornoPotencial(pontos, placar !== null) })}
                </Text>
              </View>
              <View style={styles.payoutRow}>
                <Text style={styles.caption}>
                  {t('prediction.payoutWinner')} {retornoPotencial(pontos, false)} ·{' '}
                  {t('prediction.payoutExact')} {retornoPotencial(pontos, true)}
                </Text>
              </View>
            </Surface>

            <Field
              label={t('prediction.justification')}
              value={justificativa}
              onChangeText={(texto) => setJustificativa(texto.slice(0, MAX_JUSTIFICATIVA))}
              placeholder={t('prediction.justificationHint')}
              multiline
              autoCapitalize="sentences"
            />
            <Text style={styles.counter}>
              {justificativa.length}/{MAX_JUSTIFICATIVA}
            </Text>
            <GravadorAudio value={audio} onChange={setAudio} />

            {(erro ?? avisoFechada) ? (
              <Text style={styles.erro}>{erro ?? avisoFechada}</Text>
            ) : null}

            {analise.data ? (
              <AnalysisPanel
                analysis={analise.data}
                choice={escolha}
                labels={nomes}
                onPickScore={usarPlacar}
              />
            ) : analise.loading ? (
              <View style={styles.analysisLoading}>
                <ActivityIndicator color={colors.acc} />
                <Text style={styles.caption}>{t('analysis.loading')}</Text>
              </View>
            ) : (
              <Text style={styles.caption}>{t('analysis.unavailable')}</Text>
            )}

            <Pressable
              onPress={() => navigation.navigate('PalpiteMultiplo')}
              accessibilityRole="link"
              style={styles.multiLink}
            >
              <Icon name="layers" size={18} color={colors.acc} />
              <Text style={styles.link}>{t('prediction.multiLink')}</Text>
            </Pressable>
          </>
        ) : null}
      </AsyncBoundary>
    </Screen>
  );
}

const styles = StyleSheet.create({
  offlineHint: { fontSize: 13, color: colors.warn, lineHeight: 19 },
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
  scoreBox: { gap: spacing.sm },
  scoreHeader: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  scoreTitle: { flex: 1, gap: 2 },
  scoreLabel: { fontSize: 13, fontWeight: '600', color: colors.ink },
  scoreRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  scoreSide: { flex: 1, alignItems: 'center', gap: 6 },
  scoreTeam: { fontSize: 12, color: colors.ink2, maxWidth: '100%' },
  scoreX: { fontSize: 16, color: colors.ink3, paddingBottom: 8 },
  payoutRow: { flexDirection: 'row', justifyContent: 'space-between' },
  payoutLabel: { fontSize: 13, color: colors.ink2 },
  payoutValue: { fontSize: 15, fontWeight: '700', color: colors.ok },
  caption: { fontSize: 11, color: colors.ink3 },
  notice: { fontSize: 12, color: colors.warn },
  link: { fontSize: 13, fontWeight: '600', color: colors.acc },
  counter: { fontSize: 11, color: colors.ink3, textAlign: 'right', marginTop: -6 },
  erro: { fontSize: 13, color: colors.dan },
  analysisLoading: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  multiLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.sm,
  },
});
