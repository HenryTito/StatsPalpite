import { Image, StyleSheet, Text, View } from 'react-native';

import type { MatchDetail } from '../../../core/api/types';
import { colors, spacing } from '../../../core/theme';
import { escudoDesenhavel, iniciais } from '../../../modules/partidas/domain/escalacao';

/** Escudo do time; sem imagem desenhável, as iniciais num círculo. */
function Escudo({ url, nome }: { url?: string | null; nome: string }) {
  if (escudoDesenhavel(url)) {
    return <Image source={{ uri: url }} style={styles.crest} resizeMode="contain" />;
  }
  return (
    <View style={[styles.crest, styles.fallback]}>
      <Text style={styles.fallbackText}>{iniciais(nome)}</Text>
    </View>
  );
}

/**
 * Cabeçalho do detalhe: os dois escudos e o placar (ou "x" antes do jogo).
 * Fica acima das abas, visível em todas elas.
 */
export function Placar({ detail }: { detail: MatchDetail }) {
  const temPlacar = detail.score.home !== null && detail.score.away !== null;
  const mandante = detail.homeTeam?.name ?? '—';
  const visitante = detail.awayTeam?.name ?? '—';

  return (
    <View style={styles.row} accessibilityLabel={`${mandante} x ${visitante}`}>
      <View style={styles.team}>
        <Escudo url={detail.homeTeam?.crestUrl} nome={mandante} />
        <Text style={styles.name} numberOfLines={2}>
          {mandante}
        </Text>
      </View>
      <Text style={styles.score}>
        {temPlacar ? `${detail.score.home}  ×  ${detail.score.away}` : '×'}
      </Text>
      <View style={styles.team}>
        <Escudo url={detail.awayTeam?.crestUrl} nome={visitante} />
        <Text style={styles.name} numberOfLines={2}>
          {visitante}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.lg,
    paddingBottom: spacing.sm,
    gap: spacing.md,
  },
  team: { flex: 1, alignItems: 'center', gap: spacing.sm },
  crest: { width: 56, height: 56 },
  fallback: {
    borderRadius: 28,
    backgroundColor: colors.sur2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fallbackText: { fontSize: 18, fontWeight: '700', color: colors.ink2 },
  name: { fontSize: 13, fontWeight: '600', color: colors.ink, textAlign: 'center' },
  score: { fontSize: 28, fontWeight: '800', color: colors.ink, letterSpacing: 1 },
});
