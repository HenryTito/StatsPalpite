import { useState } from 'react';
import { Image, LayoutChangeEvent, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Line, Path, Rect } from 'react-native-svg';

import {
  escudoDesenhavel,
  iniciais,
  nomeCurto,
  posicionarNoCampo,
  totalDeLinhas,
  type VagaNaFormacao,
} from '../../modules/partidas/domain/escalacao';
import { useI18n } from '../i18n';
import { colors, spacing } from '../theme';

export type LineupPitchPlayer = VagaNaFormacao & {
  id: string;
  name: string;
  /** Nome da camisa; sem ele, usa o sobrenome. */
  shortName?: string | null;
  photoUrl?: string | null;
  crestUrl?: string | null;
  captain?: boolean;
};

export type LineupPitchCoach = { name: string; crestUrl?: string | null };

type Props = {
  /** "4-3-3", "4-2-3-1"… Define quantas faixas o campo tem. */
  formation?: string | null;
  /** Jogadores já posicionados (ver distribuirEmLinhas). */
  players: LineupPitchPlayer[];
  coach?: LineupPitchCoach | null;
  /** Texto pequeno sob o campo, como "Escalação provável". */
  caption?: string;
};

/** Proporção largura/altura do campo, a mesma do campo do Cartola. */
const PROPORCAO = 0.72;
const AVATAR = 44;
const ESCUDO = 18;
/** Teto da largura do nome, para o goleiro não ocupar a linha inteira. */
const NOME_MAX = 96;
const LISTRAS = 10;
const VAGA_GOLEIRO = { line: 0, slot: 0, slotsInLine: 1 };

/**
 * Campo da escalação no estilo do Cartola: gramado listrado, avatares brancos
 * com o escudo do time, chip de posição e técnico no canto.
 *
 * A geometria (onde cada vaga cai) é calculada em `escalacao.ts`; aqui só se
 * convertem as frações em pontos depois de medir a largura disponível.
 */
export function LineupPitch({ formation, players, coach, caption }: Props) {
  const { t } = useI18n();
  const [largura, setLargura] = useState(0);
  const altura = largura / PROPORCAO;

  const linhas = formation
    ? totalDeLinhas(formation)
    : Math.max(1, ...players.map((player) => player.line + 1));

  const onLayout = (event: LayoutChangeEvent) => {
    const medida = Math.round(event.nativeEvent.layout.width);
    if (medida !== largura) setLargura(medida);
  };

  return (
    <View>
      <View
        onLayout={onLayout}
        style={styles.pitch}
        accessibilityLabel={formation ? t('lineup.formation', { value: formation }) : undefined}
      >
        {largura > 0 ? (
          <>
            <Marcacoes largura={largura} altura={altura} />

            {players.map((player) => {
              const ponto = posicionarNoCampo(player, linhas);
              const coluna = Math.min(ponto.largura * largura, NOME_MAX);
              return (
                <Jogador
                  key={player.id}
                  player={player}
                  roleLabel={t(`lineup.roles.${player.role}`)}
                  captainLabel={t('lineup.captain')}
                  style={{
                    left: ponto.x * largura - coluna / 2,
                    top: ponto.y * altura - AVATAR / 2,
                    width: coluna,
                  }}
                />
              );
            })}

            {coach ? (
              <Tecnico
                coach={coach}
                label={t('lineup.coach')}
                accessibilityLabel={t('lineup.coachLabel', { name: coach.name })}
                style={{
                  left: spacing.sm,
                  // Na altura do goleiro, encostado à esquerda, como no Cartola.
                  top: posicionarNoCampo(VAGA_GOLEIRO, linhas).y * altura - AVATAR / 2,
                  width: NOME_MAX * 0.8,
                }}
              />
            ) : null}
          </>
        ) : null}
      </View>
      {caption ? <Text style={styles.caption}>{caption}</Text> : null}
    </View>
  );
}

/** Gramado listrado e as linhas de marcação, desenhados em SVG. */
function Marcacoes({ largura, altura }: { largura: number; altura: number }) {
  const m = 10;
  const w = largura - 2 * m;
  const h = altura - 2 * m;
  const meio = altura / 2;
  const areaW = w * 0.56;
  const areaH = h * 0.14;
  const pequenaW = w * 0.28;
  const pequenaH = h * 0.055;
  const raio = w * 0.16;
  const canto = 8;
  const traco = { stroke: colors.fieldLine, strokeWidth: 1.5, strokeOpacity: 0.55, fill: 'none' };
  const faixa = altura / LISTRAS;

  return (
    <Svg width={largura} height={altura} style={StyleSheet.absoluteFill}>
      {Array.from({ length: LISTRAS }, (_, i) => (
        <Rect
          key={i}
          x={0}
          y={i * faixa}
          width={largura}
          height={faixa + 0.5}
          fill={i % 2 === 0 ? colors.field : colors.fieldStripe}
        />
      ))}
      <Rect x={m} y={m} width={w} height={h} {...traco} />
      <Line x1={m} y1={meio} x2={m + w} y2={meio} {...traco} />
      <Circle cx={largura / 2} cy={meio} r={raio} {...traco} />
      {/* Áreas do ataque (topo) e da defesa (fundo). */}
      <Rect x={(largura - areaW) / 2} y={m} width={areaW} height={areaH} {...traco} />
      <Rect x={(largura - pequenaW) / 2} y={m} width={pequenaW} height={pequenaH} {...traco} />
      <Rect x={(largura - areaW) / 2} y={m + h - areaH} width={areaW} height={areaH} {...traco} />
      <Rect
        x={(largura - pequenaW) / 2}
        y={m + h - pequenaH}
        width={pequenaW}
        height={pequenaH}
        {...traco}
      />
      {/* Meias-luas das áreas. */}
      <Path
        d={`M ${largura / 2 - raio * 0.7} ${m + areaH} A ${raio} ${raio} 0 0 0 ${largura / 2 + raio * 0.7} ${m + areaH}`}
        {...traco}
      />
      <Path
        d={`M ${largura / 2 - raio * 0.7} ${m + h - areaH} A ${raio} ${raio} 0 0 1 ${largura / 2 + raio * 0.7} ${m + h - areaH}`}
        {...traco}
      />
      {/* Arcos de escanteio. */}
      <Path d={`M ${m} ${m + canto} A ${canto} ${canto} 0 0 0 ${m + canto} ${m}`} {...traco} />
      <Path
        d={`M ${m + w - canto} ${m} A ${canto} ${canto} 0 0 0 ${m + w} ${m + canto}`}
        {...traco}
      />
      <Path
        d={`M ${m} ${m + h - canto} A ${canto} ${canto} 0 0 1 ${m + canto} ${m + h}`}
        {...traco}
      />
      <Path
        d={`M ${m + w - canto} ${m + h} A ${canto} ${canto} 0 0 1 ${m + w} ${m + h - canto}`}
        {...traco}
      />
    </Svg>
  );
}

/** Círculo branco com foto ou iniciais, escudo no canto e, se houver, o "C". */
function Avatar({
  name,
  photoUrl,
  crestUrl,
  captain,
  captainLabel,
}: {
  name: string;
  photoUrl?: string | null;
  crestUrl?: string | null;
  captain?: boolean;
  captainLabel?: string;
}) {
  return (
    <View style={styles.avatarBox}>
      <View style={styles.avatar}>
        {photoUrl ? (
          <Image source={{ uri: photoUrl }} style={styles.photo} />
        ) : (
          <Text style={styles.initials} allowFontScaling={false}>
            {iniciais(name)}
          </Text>
        )}
      </View>
      {escudoDesenhavel(crestUrl) ? (
        <View style={styles.crest}>
          <Image source={{ uri: crestUrl }} style={styles.crestImage} resizeMode="contain" />
        </View>
      ) : null}
      {captain ? (
        <View style={styles.captain} accessibilityLabel={captainLabel}>
          <Text style={styles.captainText} allowFontScaling={false}>
            C
          </Text>
        </View>
      ) : null}
    </View>
  );
}

function Jogador({
  player,
  roleLabel,
  captainLabel,
  style,
}: {
  player: LineupPitchPlayer;
  roleLabel: string;
  captainLabel: string;
  style: { left: number; top: number; width: number };
}) {
  const nome = player.shortName || nomeCurto(player.name);
  return (
    <View
      style={[styles.slot, style]}
      accessible
      accessibilityLabel={`${roleLabel} · ${player.name}${player.captain ? ` · ${captainLabel}` : ''}`}
    >
      <Avatar
        name={player.name}
        photoUrl={player.photoUrl}
        crestUrl={player.crestUrl}
        captain={player.captain}
        captainLabel={captainLabel}
      />
      <RoleChip label={roleLabel} />
      <Text style={styles.name} numberOfLines={1} allowFontScaling={false}>
        {nome}
      </Text>
    </View>
  );
}

function Tecnico({
  coach,
  label,
  accessibilityLabel,
  style,
}: {
  coach: LineupPitchCoach;
  label: string;
  accessibilityLabel: string;
  style: { left: number; top: number; width: number };
}) {
  return (
    <View style={[styles.slot, style]} accessible accessibilityLabel={accessibilityLabel}>
      <Avatar name={coach.name} crestUrl={coach.crestUrl} />
      <RoleChip label={label} />
      <Text style={styles.name} numberOfLines={1} allowFontScaling={false}>
        {nomeCurto(coach.name)}
      </Text>
    </View>
  );
}

function RoleChip({ label }: { label: string }) {
  return (
    <View style={styles.chip}>
      <Text style={styles.chipText} allowFontScaling={false}>
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  pitch: {
    width: '100%',
    aspectRatio: PROPORCAO,
    borderRadius: 14,
    overflow: 'hidden',
    backgroundColor: colors.field,
  },
  slot: { position: 'absolute', alignItems: 'center' },
  avatarBox: { width: AVATAR, height: AVATAR },
  avatar: {
    width: AVATAR,
    height: AVATAR,
    borderRadius: AVATAR / 2,
    backgroundColor: colors.onAcc,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    // Sombra leve para o círculo se descolar do gramado.
    elevation: 3,
    shadowColor: colors.bg,
    shadowOpacity: 0.35,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
  },
  photo: { width: AVATAR, height: AVATAR },
  initials: { fontSize: 15, fontWeight: '700', color: colors.field },
  crest: {
    position: 'absolute',
    right: -5,
    bottom: -3,
    width: ESCUDO + 4,
    height: ESCUDO + 4,
    borderRadius: (ESCUDO + 4) / 2,
    backgroundColor: colors.onAcc,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 4,
  },
  crestImage: { width: ESCUDO, height: ESCUDO },
  captain: {
    position: 'absolute',
    left: -6,
    top: -4,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: colors.acc,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 4,
  },
  captainText: { color: colors.onAcc, fontSize: 11, fontWeight: '800' },
  chip: {
    marginTop: 3,
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 4,
    backgroundColor: colors.fieldChip,
  },
  chipText: { color: colors.onAcc, fontSize: 10, fontWeight: '800', letterSpacing: 0.4 },
  name: {
    marginTop: 1,
    maxWidth: '100%',
    color: colors.onAcc,
    fontSize: 10,
    fontWeight: '600',
    textShadowColor: colors.bg,
    textShadowRadius: 2,
    textShadowOffset: { width: 0, height: 1 },
  },
  caption: { fontSize: 11, color: colors.ink3, marginTop: spacing.sm, textAlign: 'center' },
});
