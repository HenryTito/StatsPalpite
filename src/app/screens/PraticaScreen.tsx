import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';

import { Stepper } from './palpites/Stepper';
import { ApiError } from '../../core/api/ApiError';
import type { PredictionChoice } from '../../core/api/types';
import { useAsync } from '../../core/hooks/useAsync';
import { useI18n } from '../../core/i18n';
import { colors, radius, spacing } from '../../core/theme';
import {
  AsyncBoundary,
  BottomBar,
  Button,
  Card,
  FieldLabel,
  Screen,
  StatTile,
  TopBar,
} from '../../core/ui';
import { gamificationRepository } from '../../infrastructure/repositories/sprint3Repositories';
import type { PracticeMatch, PracticeResult } from '../../modules/gamificacao/types';
import type { RootStackParamList } from '../navigation/types';

type Props = NativeStackScreenProps<RootStackParamList, 'Pratica'>;

/** O placar precisa concordar com o vencedor, como no palpite de verdade. */
function vencedorDo(placar: { home: number; away: number }): PredictionChoice {
  if (placar.home > placar.away) return 'home';
  if (placar.home < placar.away) return 'away';
  return 'draw';
}

/**
 * Modo prática (RF79): palpite em jogos já encerrados, com o resultado na
 * hora. Os pontos são de treino e ficam num placar à parte; o ranking, o
 * orçamento e a pontuação real não mudam.
 */
export function PraticaScreen({ navigation }: Props) {
  const { t, formatDate } = useI18n();
  const partidas = useAsync(() => gamificationRepository.practiceMatches(10), []);
  const resumo = useAsync(() => gamificationRepository.practiceSummary(), []);
  const [indice, setIndice] = useState(0);
  const [escolha, setEscolha] = useState<PredictionChoice | null>(null);
  const [placar, setPlacar] = useState<{ home: number; away: number } | null>(null);
  const [resultado, setResultado] = useState<PracticeResult | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const lista = partidas.data?.matches ?? [];
  const atual: PracticeMatch | undefined = lista[indice];

  const escolher = (valor: PredictionChoice) => {
    setEscolha(valor);
    // Placar que contradiz o vencedor escolhido é descartado.
    if (placar && vencedorDo(placar) !== valor) setPlacar(null);
  };

  const mudarPlacar = (lado: 'home' | 'away', gols: number) => {
    const proximo = { ...(placar ?? { home: 0, away: 0 }), [lado]: gols };
    setPlacar(proximo);
    setEscolha(vencedorDo(proximo));
  };

  const enviar = async () => {
    if (!atual || !escolha) return;
    setEnviando(true);
    setErro(null);
    try {
      setResultado(
        await gamificationRepository.practice({
          matchId: atual.id,
          choice: escolha,
          predictedScore: placar,
        }),
      );
      resumo.reload();
    } catch (caught) {
      setErro(caught instanceof ApiError ? caught.message : t('common.error'));
    } finally {
      setEnviando(false);
    }
  };

  const proxima = () => {
    setResultado(null);
    setEscolha(null);
    setPlacar(null);
    setErro(null);
    if (indice + 1 < lista.length) setIndice(indice + 1);
    else {
      setIndice(0);
      partidas.reload();
    }
  };

  const nomes: Record<PredictionChoice, string> = {
    home: atual?.homeTeam ?? '—',
    draw: t('practice.draw'),
    away: atual?.awayTeam ?? '—',
  };

  return (
    <Screen
      header={
        <TopBar title={t('practice.title')} back="arrow" onBack={() => navigation.goBack()} />
      }
      contentStyle={styles.content}
      footer={
        atual ? (
          <BottomBar>
            {resultado ? (
              <Button label={t('practice.next')} onPress={proxima} />
            ) : (
              <Button
                label={t('practice.submit')}
                onPress={escolha && !enviando ? enviar : undefined}
                disabled={!escolha || enviando}
              />
            )}
          </BottomBar>
        ) : undefined
      }
    >
      <Text style={styles.intro}>{t('practice.intro')}</Text>

      {resumo.data ? (
        <View style={styles.tiles}>
          <StatTile
            label={t('practice.scoreboard')}
            value={t('practice.points', { value: resumo.data.points })}
          />
          <StatTile
            label={t('practice.record', { wins: resumo.data.wins, total: resumo.data.total })}
            value={resumo.data.hitRate === null ? '—' : `${resumo.data.hitRate}%`}
          />
        </View>
      ) : null}

      <AsyncBoundary
        loading={partidas.loading}
        error={partidas.error}
        hasData={partidas.data !== null}
        onRetry={partidas.reload}
        isEmpty={partidas.data !== null && lista.length === 0}
        emptyMessage={t('practice.empty')}
      >
        {atual ? (
          <>
            <Card>
              <Text style={styles.meta}>
                {[atual.league, formatDate(atual.kickoffAt)].filter(Boolean).join(' · ')}
              </Text>
              <View style={styles.teams}>
                {[
                  { nome: atual.homeTeam, escudo: atual.homeCrest },
                  { nome: atual.awayTeam, escudo: atual.awayCrest },
                ].map((time, i) => (
                  <View key={i} style={styles.team}>
                    {time.escudo ? (
                      <Image
                        source={{ uri: time.escudo }}
                        style={styles.crest}
                        resizeMode="contain"
                      />
                    ) : null}
                    <Text style={styles.teamName} numberOfLines={2}>
                      {time.nome}
                    </Text>
                  </View>
                ))}
              </View>
            </Card>

            <FieldLabel>{t('practice.pick')}</FieldLabel>
            {(['home', 'draw', 'away'] as const).map((valor) => (
              <Pressable
                key={valor}
                onPress={resultado ? undefined : () => escolher(valor)}
                accessibilityRole="radio"
                accessibilityState={{ selected: escolha === valor }}
                style={[styles.option, escolha === valor && styles.optionOn]}
              >
                <Text style={[styles.optionText, escolha === valor && styles.optionTextOn]}>
                  {nomes[valor]}
                </Text>
              </Pressable>
            ))}

            <FieldLabel>{t('practice.exactScore')}</FieldLabel>
            <View style={styles.score}>
              <Stepper
                value={placar?.home ?? 0}
                onChange={(gols: number) => mudarPlacar('home', gols)}
                label={nomes.home}
                min={0}
                max={15}
              />
              <Text style={styles.x}>x</Text>
              <Stepper
                value={placar?.away ?? 0}
                onChange={(gols: number) => mudarPlacar('away', gols)}
                label={nomes.away}
                min={0}
                max={15}
              />
            </View>
            <Text style={styles.meta}>
              {t('practice.stakeNote', { stake: resumo.data?.stake ?? 10 })}
            </Text>

            {erro ? <Text style={styles.erro}>{erro}</Text> : null}

            {resultado ? (
              <View
                style={[styles.result, resultado.status === 'won' ? styles.won : styles.lost]}
                accessibilityRole="alert"
              >
                <Text
                  style={[
                    styles.resultTitle,
                    { color: resultado.status === 'won' ? colors.ok : colors.dan },
                  ]}
                >
                  {resultado.status === 'lost'
                    ? t('practice.result.lost', resultado.finalScore)
                    : resultado.exact
                      ? t('practice.result.exact', { points: resultado.pointsAwarded })
                      : t('practice.result.won', { points: resultado.pointsAwarded })}
                </Text>
                {resultado.status === 'won' ? (
                  <Text style={styles.meta}>
                    {t('practice.result.final', resultado.finalScore)}
                  </Text>
                ) : null}
              </View>
            ) : null}
          </>
        ) : null}
      </AsyncBoundary>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { paddingBottom: spacing.xxxl },
  intro: { fontSize: 13, color: colors.ink2, lineHeight: 19 },
  tiles: { flexDirection: 'row', gap: 10 },
  meta: { fontSize: 12, color: colors.ink3 },
  teams: { flexDirection: 'row', justifyContent: 'space-around', marginTop: spacing.md },
  team: { alignItems: 'center', gap: spacing.sm, flex: 1 },
  crest: { width: 48, height: 48 },
  teamName: { fontSize: 14, fontWeight: '600', color: colors.ink, textAlign: 'center' },
  option: {
    borderWidth: 1,
    borderColor: colors.bd,
    borderRadius: radius.lg,
    paddingVertical: 14,
    paddingHorizontal: spacing.lg,
  },
  optionOn: { borderColor: colors.acc, backgroundColor: colors.sur2 },
  optionText: { fontSize: 15, color: colors.ink },
  optionTextOn: { color: colors.acc, fontWeight: '600' },
  score: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.lg },
  x: { fontSize: 18, color: colors.ink3 },
  erro: { fontSize: 13, color: colors.dan },
  result: { borderRadius: radius.lg, padding: 14, gap: 4 },
  won: { backgroundColor: colors.okBg },
  lost: { backgroundColor: colors.danBg },
  resultTitle: { fontSize: 15, fontWeight: '700' },
});
