import { Image, StyleSheet, Text, View } from 'react-native';

import { useI18n } from '../../../core/i18n';
import { colors, spacing } from '../../../core/theme';
import { Badge, type BadgeTone, Card, SplitBar } from '../../../core/ui';
import type { JanelaPalpite } from '../../../modules/palpites/domain/janelaPalpite';
import type { Partida } from '../../../modules/partidas/domain/Partida';
import { escudoDesenhavel } from '../../../modules/partidas/domain/escalacao';

/** Cor do selo que diz se a partida ainda aceita palpite. */
const janelaTone: Record<JanelaPalpite, BadgeTone> = {
  aberta: 'ok',
  'em-andamento': 'warn',
  encerrada: 'neutral',
};

/** Escudo pequeno ao lado do nome; some quando a fonte não tem ou manda SVG. */
function Escudo({ url }: { url?: string | null }) {
  if (!escudoDesenhavel(url)) return <View style={styles.crestSpace} />;
  return <Image source={{ uri: url }} style={styles.crest} resizeMode="contain" />;
}

/** Card de partida da Home e da tela offline. */
export function PartidaCard({ partida, onPress }: { partida: Partida; onPress?: () => void }) {
  const { t } = useI18n();
  const aoVivo = partida.status === 'ao-vivo';
  // Depois do jogo, o placar interessa mais que a probabilidade de antes dele.
  const encerrada = partida.status === 'encerrada';
  const mostraPlacar = aoVivo || encerrada;
  const golsMandante = partida.placar?.mandante ?? '—';
  const golsVisitante = partida.placar?.visitante ?? '—';

  return (
    <Card onPress={onPress}>
      <View style={styles.header}>
        <Text style={styles.meta}>{partida.liga}</Text>
        {aoVivo ? (
          <Badge label={`${t('home.live')} ${partida.horario}`} tone="danger" />
        ) : (
          <Text style={styles.meta}>{partida.horario}</Text>
        )}
      </View>

      <View style={styles.teamRow}>
        <View style={styles.teamName}>
          <Escudo url={partida.escudoMandante} />
          <Text style={styles.team}>{partida.mandante}</Text>
        </View>
        <Text style={mostraPlacar ? styles.score : styles.probability}>
          {mostraPlacar ? golsMandante : `${partida.probabilidade?.mandante}%`}
        </Text>
      </View>
      <View style={styles.teamRowTight}>
        <View style={styles.teamName}>
          <Escudo url={partida.escudoVisitante} />
          <Text style={styles.team}>{partida.visitante}</Text>
        </View>
        <Text style={mostraPlacar ? styles.score : styles.probability}>
          {mostraPlacar ? golsVisitante : `${partida.probabilidade?.visitante}%`}
        </Text>
      </View>

      {!encerrada && partida.confianca !== undefined && partida.probabilidade ? (
        <View style={styles.bar}>
          <SplitBar
            left={partida.probabilidade.mandante}
            right={100 - partida.probabilidade.mandante - partida.probabilidade.visitante}
          />
        </View>
      ) : null}

      <View style={styles.badges}>
        {partida.janela ? (
          <Badge label={t(`home.window.${partida.janela}`)} tone={janelaTone[partida.janela]} />
        ) : null}
        {!encerrada && partida.confianca !== undefined && partida.probabilidade ? (
          <Badge label={t('home.confidence', { value: partida.confianca })} tone="neutral" />
        ) : null}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  meta: { fontSize: 12, color: colors.ink3 },
  teamRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 10,
  },
  teamRowTight: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 6,
  },
  teamName: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexShrink: 1 },
  crest: { width: 22, height: 22 },
  crestSpace: { width: 0, height: 22 },
  team: { fontSize: 14, fontWeight: '600', color: colors.ink },
  probability: { fontSize: 14, fontWeight: '600', color: colors.ink2 },
  score: { fontSize: 14, fontWeight: '600', color: colors.ink },
  bar: { marginTop: spacing.md },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: 10 },
});
