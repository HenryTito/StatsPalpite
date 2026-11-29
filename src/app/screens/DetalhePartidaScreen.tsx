import { useIsFocused } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { FavoriteStar } from './partida/FavoriteStar';
import { Placar } from './partida/Placar';
import type { MatchDetail } from '../../core/api/types';
import { useAsync } from '../../core/hooks/useAsync';
import { useCountdown } from '../../core/hooks/useCountdown';
import { useI18n } from '../../core/i18n';
import { colors, radius, spacing } from '../../core/theme';
import {
  AsyncBoundary,
  BottomBar,
  Button,
  Chip,
  ComparisonPanel,
  Icon,
  Screen,
  SectionTitle,
  StatTile,
  TopBar,
  type ComparisonMetric,
} from '../../core/ui';
import { predictionRepository } from '../../infrastructure/repositories/apiRepositories';
import { CachedNotice } from '../../modules/offline/CachedNotice';
import { useMatchDetail } from '../../modules/offline/useMatchDetail';
import { janelaPalpite } from '../../modules/palpites/domain/janelaPalpite';
import { sharePredictionCard } from '../../modules/share/sharePrediction';
import type { RootStackParamList } from '../navigation/types';
import {
  SecaoComunidade,
  SecaoForma,
  SecaoGolsIntervalo,
  SecaoSurpresa,
} from './partida/SecaoAnalise';
import { SecaoEscalacao } from './partida/SecaoEscalacao';
import { SecaoLances } from './partida/SecaoLances';
import { SecaoSeguidos } from './partida/SecaoSeguidos';

type Props = NativeStackScreenProps<RootStackParamList, 'DetalhePartida'>;

/**
 * Seções do detalhe. Com escalação, análise, lances e a galera, tudo numa
 * rolagem só viraria uma tela sem fim; as abas deixam cada assunto a um toque.
 */
const SECOES = ['overview', 'lineup', 'analysis', 'events', 'friends'] as const;
type Secao = (typeof SECOES)[number];

/** Cores do selo de forma recente por resultado. */
const formaTone = {
  W: { background: colors.okBg, color: colors.ok },
  D: { background: colors.sur2, color: colors.ink2 },
  L: { background: colors.danBg, color: colors.dan },
} as const;

/** Monta as métricas do RF04 na ordem do design. */
function buildMetrics(detail: MatchDetail, t: (key: string) => string): ComparisonMetric[] {
  const stats = detail.statistics;
  if (!stats) return [];

  return [
    { label: t('matchDetail.possession'), home: stats.homePossession, away: stats.awayPossession },
    { label: t('matchDetail.shots'), home: stats.homeShots, away: stats.awayShots },
    {
      label: t('matchDetail.shotsOnTarget'),
      home: stats.homeShotsOnTarget,
      away: stats.awayShotsOnTarget,
    },
    // Menos faltas é melhor, então a barra inverte o peso.
    {
      label: t('matchDetail.fouls'),
      home: stats.homeFouls,
      away: stats.awayFouls,
      lowerIsBetter: true,
    },
    { label: t('matchDetail.corners'), home: stats.homeCorners, away: stats.awayCorners },
    {
      label: t('matchDetail.offsides'),
      home: stats.homeOffsides,
      away: stats.awayOffsides,
      lowerIsBetter: true,
    },
    {
      label: t('matchDetail.passAccuracy'),
      home: stats.homePassAccuracy,
      away: stats.awayPassAccuracy,
    },
  ];
}

export function DetalhePartidaScreen({ navigation, route }: Props) {
  const { t, formatTime, formatNumber } = useI18n();
  // Navegar sem id só acontece por engano de rota ou deep link quebrado;
  // sem a guarda, o app dispara GET /matches/ e mostra erro de validação.
  const matchId = route.params?.partidaId ?? '';
  const shareRef = useRef<View>(null);
  const [secao, setSecao] = useState<Secao>('overview');

  // Sprint 3 — offline: com rede, busca e guarda no SQLite; sem rede, usa a cópia (RF05).
  const { data, loading, error, reload, cachedAt } = useMatchDetail(matchId);
  const countdown = useCountdown(data?.kickoffAt ?? null);

  // Quem já palpitou não deve ver "Fazer palpite": a API recusaria com
  // ALREADY_PREDICTED. Recarrega ao voltar para a tela, depois de palpitar.
  const focused = useIsFocused();
  const pendentes = useAsync(
    () => (focused ? predictionRepository.mine('pending') : Promise.resolve(null)),
    [focused],
  );
  const jaPalpitou = Boolean(
    pendentes.data?.predictions.some((palpite) => palpite.match?.id === matchId),
  );

  const title = data ? `${data.homeTeam?.name} x ${data.awayTeam?.name}` : t('common.loading');

  // Enquanto carrega, o botão fica desativado: não dá para saber se a partida
  // ainda aceita palpite. O countdown força nova renderização no apito inicial.
  const janela = data ? janelaPalpite(data) : null;
  const rotuloPalpite =
    janela === 'encerrada'
      ? t('matchDetail.predictionsClosed')
      : janela === 'em-andamento'
        ? t('matchDetail.predictionsStarted')
        : jaPalpitou
          ? t('matchDetail.alreadyPredicted')
          : t('matchDetail.makePrediction');

  return (
    <Screen
      header={
        <TopBar
          title={title}
          back="arrow"
          onBack={() => navigation.goBack()}
          right={
            <View style={styles.headerActions}>
              {/* Sprint 3 — RF38: a estrela agora favorita; compartilhar ganhou ícone próprio. */}
              <FavoriteStar matchId={matchId} />
              <Pressable
                onPress={() => sharePredictionCard(shareRef, { fileName: 'partida' })}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel={t('share.button')}
              >
                <Icon name="share" size={22} color={colors.ink} />
              </Pressable>
            </View>
          }
        />
      }
      contentStyle={styles.content}
      footer={
        <BottomBar>
          <Button
            label={rotuloPalpite}
            variant={jaPalpitou && janela === 'aberta' ? 'secondary' : undefined}
            onPress={
              janela !== 'aberta'
                ? undefined
                : jaPalpitou
                  ? () => navigation.popTo('Tabs', { screen: 'MeusPalpites' })
                  : () => navigation.navigate('RegistrarPalpite', { partidaId: matchId })
            }
            disabled={janela !== 'aberta'}
          />
        </BottomBar>
      }
    >
      <AsyncBoundary loading={loading} error={error} hasData={data !== null} onRetry={reload}>
        {data ? <Placar detail={data} /> : null}
        <CachedNotice cachedAt={cachedAt} />

        {data ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.sections}
          >
            {SECOES.map((opcao) => (
              <Chip
                key={opcao}
                label={t(`matchDetail.sections.${opcao}`)}
                selected={secao === opcao}
                onPress={() => setSecao(opcao)}
              />
            ))}
          </ScrollView>
        ) : null}

        {data && secao === 'lineup' ? (
          <SecaoEscalacao matchId={data.id} homeTeam={data.homeTeam} awayTeam={data.awayTeam} />
        ) : null}

        {data && secao === 'analysis' ? (
          <View style={styles.sectionBody}>
            <SecaoSurpresa detail={data} />
            <SecaoForma detail={data} />
            <SecaoComunidade detail={data} />
            <SecaoGolsIntervalo detail={data} />
          </View>
        ) : null}

        {data && secao === 'events' ? (
          <SecaoLances
            detail={data}
            onLive={() => navigation.navigate('PartidaAoVivo', { partidaId: data.id })}
          />
        ) : null}

        {data && secao === 'friends' ? (
          <SecaoSeguidos detail={data} onFindPeople={() => navigation.navigate('BuscarUsuarios')} />
        ) : null}

        {data && secao === 'overview' ? (
          <View ref={shareRef} collapsable={false} style={styles.shareArea}>
            <SecaoSurpresa detail={data} />
            <View style={styles.tiles}>
              <StatTile
                label={t('matchDetail.weather')}
                value={data.weather ? `${Math.round(data.weather.temperatureC)}°C` : '—'}
              />
              <StatTile
                label={t('matchDetail.kickoff')}
                value={
                  data.status === 'scheduled' && countdown && !countdown.started
                    ? countdown.label
                    : formatTime(data.kickoffAt)
                }
              />
              <StatTile label={t('matchDetail.venue')} value={data.venue?.name ?? '—'} />
            </View>

            {data.weather ? (
              <Text style={styles.weatherLine}>
                {data.weather.condition}
                {data.weather.humidity !== null
                  ? ` · ${t('matchDetail.humidity', { value: data.weather.humidity })}`
                  : ''}
                {data.weather.windKph !== null ? ` · ${data.weather.windKph} km/h` : ''}
              </Text>
            ) : null}

            {data.injuries.length > 0 ? (
              <View style={styles.alert}>
                <Text style={styles.alertText}>
                  {data.injuries.length} {t('matchDetail.injuries').toLowerCase()}
                </Text>
                {data.injuries.slice(0, 3).map((injury) => (
                  <Text key={injury.id} style={styles.alertDetail}>
                    {injury.player?.name} — {injury.reason}
                  </Text>
                ))}
              </View>
            ) : null}

            <SectionTitle style={styles.section}>{t('matchDetail.averageStats')}</SectionTitle>
            {data.statistics ? (
              <ComparisonPanel
                metrics={buildMetrics(data, t)}
                homeLabel={data.homeTeam?.name}
                awayLabel={data.awayTeam?.name}
              />
            ) : (
              <Text style={styles.muted}>{t('matchDetail.statsUnavailable')}</Text>
            )}

            <SectionTitle style={styles.section}>{t('matchDetail.recentForm')}</SectionTitle>
            {(['home', 'away'] as const).map((side) => (
              <View key={side} style={styles.formRow}>
                <Text style={styles.formTeam} numberOfLines={1}>
                  {side === 'home' ? data.homeTeam?.name : data.awayTeam?.name}
                </Text>
                {data.form[side].map((resultado, index) => {
                  const tone = formaTone[resultado as keyof typeof formaTone] ?? formaTone.D;
                  return (
                    <View
                      key={`${side}-${index}`}
                      style={[styles.formChip, { backgroundColor: tone.background }]}
                    >
                      <Text style={[styles.formText, { color: tone.color }]}>{resultado}</Text>
                    </View>
                  );
                })}
              </View>
            ))}

            {data.referee ? (
              <>
                <SectionTitle style={styles.section}>{t('matchDetail.referee')}</SectionTitle>
                <View style={styles.referee}>
                  <Text style={styles.refereeName}>{data.referee.name}</Text>
                  <Text style={styles.refereeStats}>
                    {t('matchDetail.refereeLine', {
                      matches: formatNumber(data.referee.matchesOfficiated),
                      fouls: data.referee.averages.fouls ?? '—',
                      yellows: data.referee.averages.yellowCards ?? '—',
                    })}
                  </Text>
                </View>
              </>
            ) : null}

            <Button
              label={t('matchDetail.compareTeams')}
              variant="secondary"
              height={40}
              onPress={() =>
                navigation.navigate('CompararTimes', {
                  mandante: data.homeTeam?.id,
                  visitante: data.awayTeam?.id,
                })
              }
              style={styles.compare}
            />
          </View>
        ) : null}
      </AsyncBoundary>
    </Screen>
  );
}

const styles = StyleSheet.create({
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg },
  content: { paddingBottom: spacing.xxxl },
  shareArea: { gap: spacing.md, backgroundColor: colors.sur },
  tiles: { flexDirection: 'row', gap: 10 },
  weatherLine: { fontSize: 12, color: colors.ink3 },
  alert: { backgroundColor: colors.warnBg, borderRadius: radius.lg, padding: spacing.md, gap: 4 },
  alertText: { fontSize: 13, color: colors.warn, fontWeight: '600' },
  alertDetail: { fontSize: 12, color: colors.warn },
  section: { marginTop: 4 },
  muted: { fontSize: 13, color: colors.ink3 },
  formRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  formTeam: { width: 90, fontSize: 13, color: colors.ink2 },
  formChip: {
    width: 26,
    borderRadius: radius.md,
    paddingVertical: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  formText: { fontSize: 12, fontWeight: '600' },
  referee: { backgroundColor: colors.sur2, borderRadius: radius.lg, padding: spacing.md },
  refereeName: { fontSize: 14, fontWeight: '600', color: colors.ink },
  refereeStats: { fontSize: 12, color: colors.ink3, marginTop: 4 },
  compare: { marginTop: 4 },
  sections: { gap: spacing.sm, paddingBottom: spacing.xs },
  sectionBody: { gap: spacing.xl },
});
