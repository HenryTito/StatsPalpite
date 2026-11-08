import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Stepper } from './palpites/Stepper';
import { ApiError } from '../../core/api/ApiError';
import type { MatchSummary, PredictionChoice } from '../../core/api/types';
import { useAsync } from '../../core/hooks/useAsync';
import { useI18n } from '../../core/i18n';
import { colors, radius, spacing } from '../../core/theme';
import { AsyncBoundary, BottomBar, Button, Card, Icon, Screen, TopBar } from '../../core/ui';
import {
  matchRepository,
  predictionRepository,
} from '../../infrastructure/repositories/apiRepositories';
import { janelaPalpite } from '../../modules/palpites/domain/janelaPalpite';
import {
  MAX_APOSTA,
  MAX_PARTIDAS_MULTIPLO,
  MIN_APOSTA,
  totalDoLote,
} from '../../modules/palpites/domain/regrasPalpite';
import type { RootStackParamList } from '../navigation/types';
import { BudgetBar } from './palpites/BudgetBar';
import { mensagemDeErro } from './palpites/erroPalpite';

type Props = NativeStackScreenProps<RootStackParamList, 'PalpiteMultiplo'>;

type Item = { choice: PredictionChoice; stake: number };

/** Aposta inicial de cada partida marcada: baixa, para caber várias no orçamento. */
const APOSTA_INICIAL = 2;

/**
 * Palpite múltiplo (RF35): até 10 partidas num único envio, tudo ou nada.
 * O total é conferido contra o orçamento do dia (RF47) antes de enviar.
 */
export function PalpiteMultiploScreen({ navigation }: Props) {
  const { t, formatDate, formatTime } = useI18n();
  const [itens, setItens] = useState<Map<string, Item>>(new Map());
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [partidaComErro, setPartidaComErro] = useState<string | null>(null);

  const partidas = useAsync(() => matchRepository.list({ status: 'scheduled' }), []);
  const orcamento = useAsync(() => predictionRepository.budget(), []);

  // Só partidas que ainda aceitam palpite: a API recusaria o lote inteiro por uma só.
  const abertas = useMemo(
    () => (partidas.data?.matches ?? []).filter((match) => janelaPalpite(match) === 'aberta'),
    [partidas.data],
  );
  const porId = useMemo(() => new Map(abertas.map((match) => [match.id, match])), [abertas]);

  const lote = [...itens.entries()].map(([matchId, item]) => ({ matchId, ...item }));
  const total = totalDoLote(lote);
  const restante = orcamento.data?.remaining ?? null;
  const estoura = restante !== null && total > restante;
  const cheio = itens.size >= MAX_PARTIDAS_MULTIPLO;

  const alternar = (match: MatchSummary) => {
    setErro(null);
    setPartidaComErro(null);
    setItens((atual) => {
      const proximo = new Map(atual);
      if (proximo.has(match.id)) proximo.delete(match.id);
      else if (proximo.size < MAX_PARTIDAS_MULTIPLO) {
        proximo.set(match.id, { choice: 'home', stake: APOSTA_INICIAL });
      }
      return proximo;
    });
  };

  const atualizar = (matchId: string, patch: Partial<Item>) =>
    setItens((atual) => {
      const item = atual.get(matchId);
      if (!item) return atual;
      return new Map(atual).set(matchId, { ...item, ...patch });
    });

  const enviar = async () => {
    setEnviando(true);
    setErro(null);
    setPartidaComErro(null);
    try {
      await predictionRepository.createBatch(lote);
      navigation.navigate('Tabs', { screen: 'MeusPalpites' });
    } catch (caught) {
      const matchId =
        caught instanceof ApiError
          ? ((caught.details ?? {}) as { matchId?: string }).matchId
          : undefined;
      const match = matchId ? porId.get(matchId) : undefined;
      const motivo = mensagemDeErro(caught, t);
      setPartidaComErro(matchId ?? null);
      setErro(
        match
          ? t('multi.failedOn', {
              match: `${match.homeTeam?.name} x ${match.awayTeam?.name}`,
              reason: motivo,
            })
          : motivo,
      );
      if (caught instanceof ApiError && caught.code === 'DAILY_BUDGET_EXCEEDED') orcamento.reload();
    } finally {
      setEnviando(false);
    }
  };

  const bloqueado = enviando || itens.size === 0 || estoura;

  return (
    <Screen
      header={<TopBar title={t('multi.title')} back="close" onBack={() => navigation.goBack()} />}
      contentStyle={styles.content}
      footer={
        <BottomBar>
          <View style={styles.footerInfo}>
            <Text style={styles.footerText}>
              {t('multi.selected', { count: itens.size, max: MAX_PARTIDAS_MULTIPLO })}
            </Text>
            <Text style={[styles.footerTotal, estoura && styles.danger]}>
              {t('multi.total', { value: total })}
            </Text>
          </View>
          <Button
            label={
              itens.size
                ? enviando
                  ? t('prediction.sending')
                  : t('multi.submit', { count: itens.size })
                : t('multi.submitEmpty')
            }
            onPress={bloqueado ? undefined : enviar}
            disabled={bloqueado}
          />
        </BottomBar>
      }
    >
      <Text style={styles.subtitle}>{t('multi.subtitle', { max: MAX_PARTIDAS_MULTIPLO })}</Text>
      {orcamento.data ? <BudgetBar budget={orcamento.data} stake={total} /> : null}
      {cheio ? (
        <Text style={styles.notice}>{t('multi.limitReached', { max: MAX_PARTIDAS_MULTIPLO })}</Text>
      ) : null}
      {erro ? <Text style={styles.erro}>{erro}</Text> : null}

      <AsyncBoundary
        loading={partidas.loading}
        error={partidas.error}
        hasData={partidas.data !== null}
        onRetry={partidas.reload}
        isEmpty={!partidas.loading && abertas.length === 0}
        emptyMessage={t('multi.empty')}
      >
        {abertas.map((match) => {
          const item = itens.get(match.id);
          const marcada = Boolean(item);
          const desabilitada = !marcada && cheio;
          const nomes: Record<PredictionChoice, string> = {
            home: match.homeTeam?.shortName ?? match.homeTeam?.name ?? '—',
            draw: t('prediction.draw'),
            away: match.awayTeam?.shortName ?? match.awayTeam?.name ?? '—',
          };

          return (
            <Card
              key={match.id}
              style={StyleSheet.flatten([
                marcada && styles.cardSelected,
                partidaComErro === match.id && styles.cardError,
              ])}
            >
              <Pressable
                onPress={desabilitada ? undefined : () => alternar(match)}
                disabled={desabilitada}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: marcada, disabled: desabilitada }}
                style={[styles.matchRow, desabilitada && styles.dim]}
              >
                <View style={[styles.check, marcada && styles.checkOn]}>
                  {marcada ? (
                    <Icon name="check" size={16} color={colors.onAcc} strokeWidth={2.4} />
                  ) : null}
                </View>
                <View style={styles.matchText}>
                  <Text style={styles.match} numberOfLines={1}>
                    {match.homeTeam?.name} x {match.awayTeam?.name}
                  </Text>
                  <Text style={styles.caption}>
                    {match.league?.name ? `${match.league.name} · ` : ''}
                    {formatDate(match.kickoffAt)} · {formatTime(match.kickoffAt)}
                  </Text>
                </View>
              </Pressable>

              {item ? (
                <View style={styles.editor}>
                  <View style={styles.choices}>
                    {(['home', 'draw', 'away'] as const).map((valor) => {
                      const ativa = item.choice === valor;
                      return (
                        <Pressable
                          key={valor}
                          onPress={() => atualizar(match.id, { choice: valor })}
                          accessibilityRole="radio"
                          accessibilityState={{ selected: ativa }}
                          style={[styles.choice, ativa ? styles.choiceOn : styles.choiceOff]}
                        >
                          <Text
                            style={[styles.choiceLabel, ativa && styles.choiceLabelOn]}
                            numberOfLines={1}
                          >
                            {nomes[valor]}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                  <View style={styles.stakeRow}>
                    <Text style={styles.caption}>{t('prediction.stake')}</Text>
                    <Stepper
                      compact
                      value={item.stake}
                      min={MIN_APOSTA}
                      max={MAX_APOSTA}
                      label={t('prediction.stake')}
                      onChange={(stake) => atualizar(match.id, { stake })}
                    />
                  </View>
                </View>
              ) : null}
            </Card>
          );
        })}
      </AsyncBoundary>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { paddingBottom: spacing.xxxl },
  subtitle: { fontSize: 13, color: colors.ink2 },
  notice: { fontSize: 12, color: colors.warn, fontWeight: '600' },
  erro: { fontSize: 13, color: colors.dan },
  danger: { color: colors.dan },
  cardSelected: { borderColor: colors.acc },
  cardError: { borderColor: colors.dan },
  matchRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  dim: { opacity: 0.5 },
  check: {
    width: 24,
    height: 24,
    borderRadius: radius.sm,
    borderWidth: 2,
    borderColor: colors.bd2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkOn: { backgroundColor: colors.accStrong, borderColor: colors.accStrong },
  matchText: { flex: 1, gap: 2 },
  match: { fontSize: 14, fontWeight: '600', color: colors.ink },
  caption: { fontSize: 12, color: colors.ink3 },
  editor: { marginTop: spacing.md, gap: spacing.md },
  choices: { flexDirection: 'row', gap: spacing.sm },
  choice: {
    flex: 1,
    height: 36,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  choiceOff: { borderWidth: 1, borderColor: colors.bd, backgroundColor: colors.sur2 },
  choiceOn: { borderWidth: 2, borderColor: colors.acc, backgroundColor: colors.accBg },
  choiceLabel: { fontSize: 13, color: colors.ink2 },
  choiceLabelOn: { color: colors.acc, fontWeight: '700' },
  stakeRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  footerInfo: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: spacing.sm },
  footerText: { fontSize: 12, color: colors.ink2 },
  footerTotal: { fontSize: 13, fontWeight: '700', color: colors.ink },
});
