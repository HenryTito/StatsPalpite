import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';

import type { PredictionAudioInfo } from '../../../core/api/complementares';
import { useI18n } from '../../../core/i18n';
import { colors, radius, spacing } from '../../../core/theme';
import { Icon } from '../../../core/ui';
import { audioRepository } from '../../../infrastructure/repositories/complementaresRepositories';

/**
 * Botão de ouvir o áudio de um palpite (RF50). O arquivo vem da API com o
 * token no cabeçalho: a rota é autenticada, então o player recebe os headers.
 * Só carrega o áudio no primeiro toque, para uma lista de 50 palpites não
 * baixar 50 arquivos.
 */
export function AudioPlayerButton({ audio }: { audio: PredictionAudioInfo }) {
  const { t } = useI18n();
  const [source, setSource] = useState<{ uri: string; headers: Record<string, string> } | null>(
    null,
  );
  const player = useAudioPlayer(source);
  const status = useAudioPlayerStatus(player);
  const seconds = Math.max(1, Math.round(audio.durationMs / 1000));

  // Primeiro toque: assim que o arquivo carrega, toca. Só uma vez: ao chegar
  // ao fim o player recarrega a faixa (isLoaded volta a true com currentTime 0),
  // e sem esta trava o áudio recomeçava sozinho, em loop.
  const autoplayed = useRef(false);
  useEffect(() => {
    if (!source || !status.isLoaded || autoplayed.current) return;
    autoplayed.current = true;
    player.play();
  }, [player, source, status.isLoaded]);

  // No Android o player segue "tocando" depois do fim da faixa: sem pausar, o
  // botão ficava em "Pausar" para sempre. Pausa e volta ao início.
  useEffect(() => {
    if (!status.didJustFinish) return;
    player.pause();
    player.seekTo(0).catch(() => undefined);
  }, [player, status.didJustFinish]);

  const toggle = async () => {
    if (!source) {
      setSource({ uri: audioRepository.url(audio), headers: await audioRepository.headers() });
      return;
    }
    if (status.playing) player.pause();
    else player.play();
  };

  return (
    <Pressable
      onPress={toggle}
      accessibilityRole="button"
      accessibilityLabel={status.playing ? t('audio.pause') : t('audio.play', { seconds })}
      style={styles.button}
      hitSlop={6}
    >
      <Icon name={status.playing ? 'minus' : 'play'} size={14} color={colors.acc} />
      <Text style={styles.label}>
        {status.playing ? t('audio.pause') : t('audio.play', { seconds })}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.acc,
    marginTop: spacing.sm,
  },
  label: { fontSize: 12, color: colors.acc, fontWeight: '600' },
});
