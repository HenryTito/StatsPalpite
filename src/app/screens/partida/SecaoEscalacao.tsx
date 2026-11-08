import { useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import type { TeamRef, TeamLineup } from '../../../core/api/types';
import { useAsync } from '../../../core/hooks/useAsync';
import { useI18n } from '../../../core/i18n';
import { colors, radius, spacing } from '../../../core/theme';
import { AsyncBoundary, Chip, LineupPitch, type LineupPitchPlayer } from '../../../core/ui';
import { matchRepository } from '../../../infrastructure/repositories/apiRepositories';
import { distribuirEmLinhas, escudoDesenhavel } from '../../../modules/partidas/domain/escalacao';

/** As mesmas formações que o backend aceita em GET /matches/:id/lineups. */
export const FORMACOES = ['4-3-3', '4-4-2', '3-5-2', '4-2-3-1', '3-4-3', '5-3-2', '4-5-1'] as const;
type Formacao = (typeof FORMACOES)[number];

type Props = {
  matchId: string;
  homeTeam: TeamRef | null;
  awayTeam: TeamRef | null;
};

/** Monta as vagas do campo a partir da escalação devolvida pela API. */
function jogadoresNoCampo(time: TeamLineup, formacao: string): LineupPitchPlayer[] {
  return distribuirEmLinhas(
    formacao,
    time.players.map((jogador) => ({
      id: jogador.id,
      name: jogador.name,
      crestUrl: time.crestUrl,
    })),
  );
}

/**
 * Escalação no campo, no estilo do Cartola.
 *
 * É a escalação PROVÁVEL: a fonte gratuita não publica a oficial, então o
 * backend a monta a partir do elenco, sem lesionados e suspensos. A tela diz
 * isso com todas as letras.
 */
export function SecaoEscalacao({ matchId, homeTeam, awayTeam }: Props) {
  const { t } = useI18n();
  const [lado, setLado] = useState<'home' | 'away'>('home');
  const [formacao, setFormacao] = useState<Formacao>('4-3-3');

  const { data, loading, error, reload } = useAsync(
    () => matchRepository.lineups(matchId, formacao),
    [matchId, formacao],
  );

  const time = data ? data[lado] : null;

  return (
    <View style={styles.wrapper}>
      <View style={styles.toggle} accessibilityRole="tablist">
        {(['home', 'away'] as const).map((opcao) => {
          const ref = opcao === 'home' ? homeTeam : awayTeam;
          const ativo = lado === opcao;
          const crest = ref?.crestUrl;
          return (
            <Pressable
              key={opcao}
              onPress={() => setLado(opcao)}
              accessibilityRole="tab"
              accessibilityState={{ selected: ativo }}
              style={[styles.toggleItem, ativo && styles.toggleActive]}
            >
              {escudoDesenhavel(crest) ? (
                <Image source={{ uri: crest }} style={styles.crest} />
              ) : null}
              <Text style={[styles.toggleText, ativo && styles.toggleTextActive]} numberOfLines={1}>
                {ref?.shortName ?? ref?.name ?? '—'}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <Text style={styles.label}>{t('lineup.formationPicker')}</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        <View style={styles.formations}>
          {FORMACOES.map((opcao) => (
            <Chip
              key={opcao}
              label={opcao}
              selected={formacao === opcao}
              onPress={() => setFormacao(opcao)}
            />
          ))}
        </View>
      </ScrollView>

      <AsyncBoundary loading={loading} error={error} hasData={data !== null} onRetry={reload}>
        {time ? (
          time.players.length === 0 ? (
            <Text style={styles.muted}>{t('lineup.emptySquad')}</Text>
          ) : (
            <View style={styles.pitchArea}>
              <LineupPitch
                formation={time.formation}
                players={jogadoresNoCampo(time, time.formation)}
                coach={time.coach ? { name: time.coach.name, crestUrl: time.crestUrl } : null}
                caption={
                  time.source === 'confirmed'
                    ? t('lineup.confirmed')
                    : `${t('lineup.probable')} · ${t('lineup.probableHint')}`
                }
              />
              {time.incomplete ? <Text style={styles.warn}>{t('lineup.incomplete')}</Text> : null}
              {time.unavailable.length > 0 ? (
                <View style={styles.out}>
                  <Text style={styles.outTitle}>{t('lineup.unavailableTitle')}</Text>
                  <Text style={styles.outNames}>
                    {time.unavailable.map((jogador) => jogador.name).join(' · ')}
                  </Text>
                </View>
              ) : null}
            </View>
          )
        ) : null}
      </AsyncBoundary>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { gap: spacing.md },
  toggle: {
    flexDirection: 'row',
    backgroundColor: colors.sur2,
    borderRadius: radius.lg,
    padding: 4,
    gap: 4,
  },
  toggleItem: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
  },
  toggleActive: { backgroundColor: colors.accStrong },
  toggleText: { fontSize: 14, fontWeight: '600', color: colors.ink2, flexShrink: 1 },
  toggleTextActive: { color: colors.onAcc },
  crest: { width: 20, height: 20, resizeMode: 'contain' },
  label: { fontSize: 12, color: colors.ink3 },
  formations: { flexDirection: 'row', gap: spacing.sm },
  pitchArea: { gap: spacing.md },
  muted: { fontSize: 13, color: colors.ink3 },
  warn: { fontSize: 12, color: colors.warn },
  out: { backgroundColor: colors.danBg, borderRadius: radius.lg, padding: spacing.md, gap: 4 },
  outTitle: { fontSize: 13, fontWeight: '600', color: colors.dan },
  outNames: { fontSize: 12, color: colors.dan },
});
