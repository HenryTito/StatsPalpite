import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, StyleSheet, Text, View } from 'react-native';

import { PalpiteAoVivo } from './aovivo/PalpiteAoVivo';
import { eventosParaTimeline } from './partida/eventos';
import { ApiError } from '../../core/api/ApiError';
import type { LivePickChoice, LivePickTally } from '../../core/api/complementares';
import type { MatchTimeline } from '../../core/api/types';
import { useAsync } from '../../core/hooks/useAsync';
import { useI18n } from '../../core/i18n';
import { colors, spacing } from '../../core/theme';
import {
  AsyncBoundary,
  BottomBar,
  Button,
  Screen,
  SectionTitle,
  Timeline,
  TopBar,
} from '../../core/ui';
import { matchRepository } from '../../infrastructure/repositories/apiRepositories';
import { livePickRepository } from '../../infrastructure/repositories/complementaresRepositories';
import { useCanalAoVivo } from '../../modules/aovivo/useCanalAoVivo';
import { proximaConsulta, rotuloMinuto } from '../../modules/partidas/domain/linhaDoTempo';
import type { RootStackParamList } from '../navigation/types';

type Props = NativeStackScreenProps<RootStackParamList, 'PartidaAoVivo'>;

/**
 * Linha do tempo ao vivo com polling adaptativo (RF22).
 *
 * O ritmo vem do servidor (`pollAfterSeconds`): aperta na reta final, afrouxa
 * antes do jogo e para quando ele acaba. Em segundo plano o app não consulta;
 * ao voltar, consulta na hora e retoma o ritmo.
 *
 * Sprint 3 (RF51): com o canal WebSocket aberto, o placar e os lances chegam
 * empurrados pelo servidor e o polling para. Se o canal cai, o polling volta.
 */
export function PartidaAoVivoScreen({ navigation, route }: Props) {
  const { t } = useI18n();
  const matchId = route.params?.partidaId ?? '';

  const detalhe = useAsync(
    () =>
      matchId
        ? matchRepository.detail(matchId)
        : Promise.reject(new ApiError('Partida não informada', 400, 'MISSING_MATCH_ID')),
    [matchId],
  );

  const [timeline, setTimeline] = useState<MatchTimeline | null>(null);
  const [erro, setErro] = useState<ApiError | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [proxima, setProxima] = useState<number | null>(null);

  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const ativo = useRef(AppState.currentState === 'active');
  const montado = useRef(true);
  /** Com o canal ao vivo aberto, nenhuma consulta agenda a próxima. */
  const tempoReal = useRef(false);
  /** Último intervalo sugerido, para retomar o ritmo ao voltar do segundo plano. */
  const ultimoIntervalo = useRef<number | null>(null);

  const limpar = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };

  const consultar = useCallback(async () => {
    if (!matchId) return;
    limpar();
    let intervalo: number | null = ultimoIntervalo.current;
    try {
      const resposta = await matchRepository.timeline(matchId);
      if (!montado.current) return;
      setTimeline(resposta);
      setErro(null);
      intervalo = resposta.pollAfterSeconds;
    } catch (caught) {
      if (!montado.current) return;
      // Falha de rede não encerra o acompanhamento: tenta de novo no ritmo anterior.
      setErro(caught instanceof ApiError ? caught : ApiError.offline());
    } finally {
      if (montado.current) setCarregando(false);
    }
    ultimoIntervalo.current = intervalo;
    if (tempoReal.current) return;
    const espera = proximaConsulta(intervalo, ativo.current);
    setProxima(espera);
    if (espera !== null) timer.current = setTimeout(consultar, espera);
  }, [matchId]);

  const canal = useCanalAoVivo(matchId);
  const emTempoReal = canal.status === 'conectado';
  const [picksRest, setPicksRest] = useState<LivePickTally | null>(null);
  const [erroPalpite, setErroPalpite] = useState<string | null>(null);

  // Canal aberto: o servidor empurra as mudanças e o polling para. Canal caiu: volta.
  useEffect(() => {
    tempoReal.current = emTempoReal;
    if (emTempoReal) {
      limpar();
      setProxima(null);
    } else if (canal.status === 'desconectado' && montado.current) {
      consultar();
      livePickRepository
        .tally(matchId)
        .then((tally) => montado.current && setPicksRest(tally))
        .catch(() => undefined);
    }
  }, [canal.status, consultar, emTempoReal, matchId]);

  const palpitarAoVivo = async (pick: LivePickChoice) => {
    setErroPalpite(null);
    if (canal.palpitar(pick)) return;
    try {
      setPicksRest(await livePickRepository.pick(matchId, pick));
    } catch (caught) {
      setErroPalpite(caught instanceof ApiError ? (caught.code ?? 'failed') : 'failed');
    }
  };

  useEffect(() => {
    montado.current = true;
    consultar();

    const assinatura = AppState.addEventListener('change', (estado) => {
      const agoraAtivo = estado === 'active';
      if (agoraAtivo === ativo.current) return;
      ativo.current = agoraAtivo;
      if (agoraAtivo) {
        // Voltou para a tela: atualiza já, sem esperar o resto do intervalo.
        // (Com o canal aberto, o efeito acima volta a parar o polling.)
        consultar();
      } else {
        limpar();
        setProxima(null);
      }
    });

    return () => {
      montado.current = false;
      limpar();
      assinatura.remove();
    };
  }, [consultar]);

  const data = detalhe.data;
  // O canal, quando aberto, tem o estado mais novo; o polling cobre o resto.
  const atual = (emTempoReal ? canal.timeline : null) ?? timeline;
  const placar = atual?.score ?? data?.score;
  const status = atual?.status ?? data?.status;
  const minuto = atual?.minute ?? data?.minute ?? null;
  const picks = emTempoReal ? canal.picks : picksRest;

  const faixa =
    status === 'live'
      ? minuto !== null
        ? t('timeline.live', { minute: rotuloMinuto(minuto) })
        : t('timeline.liveNoMinute')
      : status === 'finished'
        ? t('timeline.finished')
        : t('timeline.scheduled');

  return (
    <Screen
      header={
        <>
          <TopBar
            title={data ? `${data.homeTeam?.name} x ${data.awayTeam?.name}` : t('common.loading')}
            back="arrow"
            onBack={() => navigation.goBack()}
          />
          <View style={[styles.liveStrip, status !== 'live' && styles.stripIdle]}>
            {status === 'live' ? <View style={styles.liveDot} /> : null}
            <Text style={[styles.liveText, status !== 'live' && styles.textIdle]}>{faixa}</Text>
          </View>
          <View style={styles.scoreboard}>
            <View style={styles.scoreRow}>
              <Text style={styles.team} numberOfLines={2}>
                {data?.homeTeam?.name ?? ''}
              </Text>
              <Text style={styles.score}>
                {placar?.home ?? 0} — {placar?.away ?? 0}
              </Text>
              <Text style={[styles.team, styles.teamRight]} numberOfLines={2}>
                {data?.awayTeam?.name ?? ''}
              </Text>
            </View>
            {emTempoReal ? (
              <View style={styles.realtime}>
                <View style={styles.realtimeDot} />
                <Text style={styles.realtimeText}>{t('live.realtime')}</Text>
              </View>
            ) : (
              <Text style={styles.polling}>
                {proxima !== null
                  ? t('timeline.nextUpdate', { seconds: Math.round(proxima / 1000) })
                  : t('timeline.paused')}
              </Text>
            )}
            {canal.status === 'desconectado' && status === 'live' ? (
              <Text style={styles.polling} onPress={canal.reconectar}>
                {t('live.fallback')} · {t('live.reconnect')}
              </Text>
            ) : null}
          </View>
        </>
      }
      contentStyle={styles.content}
      footer={
        <BottomBar>
          <Button
            label={t('timeline.detail')}
            variant="secondary"
            onPress={() => navigation.navigate('DetalhePartida', { partidaId: matchId })}
          />
        </BottomBar>
      }
    >
      {status === 'live' || picks?.total ? (
        <PalpiteAoVivo
          homeTeam={data?.homeTeam?.name ?? ''}
          awayTeam={data?.awayTeam?.name ?? ''}
          picks={picks}
          enabled={status === 'live'}
          onPick={palpitarAoVivo}
          error={erroPalpite ?? canal.erro}
        />
      ) : null}
      <SectionTitle>{t('timeline.events_title')}</SectionTitle>
      <AsyncBoundary
        loading={carregando && !atual}
        error={atual ? null : erro}
        hasData={atual !== null}
        onRetry={consultar}
      >
        {atual ? (
          <Timeline
            // Mais recente no topo, como numa transmissão.
            items={eventosParaTimeline([...atual.events].reverse(), t)}
            emptyMessage={t('timeline.empty')}
          />
        ) : null}
      </AsyncBoundary>
    </Screen>
  );
}

const styles = StyleSheet.create({
  liveStrip: {
    height: 36,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.xl,
    backgroundColor: colors.danBg,
  },
  stripIdle: { backgroundColor: colors.sur2 },
  liveDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.dan },
  liveText: { color: colors.dan, fontSize: 13, fontWeight: '600' },
  textIdle: { color: colors.ink2 },
  scoreboard: {
    paddingVertical: spacing.xl,
    paddingHorizontal: spacing.xl,
    borderBottomWidth: 1,
    borderBottomColor: colors.bd,
    alignItems: 'center',
    gap: spacing.sm,
  },
  scoreRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  team: { flex: 1, fontSize: 14, fontWeight: '600', color: colors.ink2 },
  teamRight: { textAlign: 'right' },
  score: { fontSize: 40, fontWeight: '700', color: colors.ink, letterSpacing: -0.8 },
  polling: { fontSize: 11, color: colors.ink3, textAlign: 'center' },
  realtime: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  realtimeDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.ok },
  realtimeText: { fontSize: 11, color: colors.ok, fontWeight: '600' },
  content: { gap: spacing.lg, paddingBottom: spacing.xxxl },
});
