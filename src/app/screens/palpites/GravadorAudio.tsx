import {
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
  useAudioRecorderState,
} from 'expo-audio';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useI18n } from '../../../core/i18n';
import { colors, radius, spacing } from '../../../core/theme';
import { Icon } from '../../../core/ui';

/** Limite do RF50. O backend recusa acima disso. */
export const MAX_AUDIO_MS = 30000;

export type AudioGravado = { uri: string; durationMs: number };

type Props = {
  value: AudioGravado | null;
  onChange: (audio: AudioGravado | null) => void;
};

/**
 * Gravação do áudio do palpite (RF50), até 30 s. A gravação para sozinha no
 * limite; o envio acontece depois de o palpite ser salvo.
 */
export function GravadorAudio({ value, onChange }: Props) {
  const { t } = useI18n();
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const state = useAudioRecorderState(recorder, 250);
  const [aviso, setAviso] = useState<string | null>(null);

  const parar = async () => {
    const duracao = Math.min(state.durationMillis, MAX_AUDIO_MS);
    await recorder.stop();
    if (recorder.uri && duracao > 0) onChange({ uri: recorder.uri, durationMs: duracao });
  };

  // Para no limite, sem depender de a pessoa lembrar.
  useEffect(() => {
    if (state.isRecording && state.durationMillis >= MAX_AUDIO_MS) parar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.durationMillis, state.isRecording]);

  const gravar = async () => {
    setAviso(null);
    const permissao = await requestRecordingPermissionsAsync();
    if (!permissao.granted) {
      setAviso(t('audio.permission'));
      return;
    }
    await setAudioModeAsync({ playsInSilentMode: true, allowsRecording: true });
    await recorder.prepareToRecordAsync();
    recorder.record();
  };

  if (value && !state.isRecording) {
    return (
      <View style={styles.row}>
        <Icon name="check" size={16} color={colors.ok} />
        <Text style={styles.done}>
          {t('audio.recorded', { seconds: Math.round(value.durationMs / 1000) })}
        </Text>
        <Pressable onPress={() => onChange(null)} accessibilityRole="button" hitSlop={8}>
          <Text style={styles.discard}>{t('audio.discard')}</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={styles.box}>
      <Pressable
        onPress={state.isRecording ? parar : gravar}
        accessibilityRole="button"
        style={[styles.button, state.isRecording && styles.recording]}
      >
        <View style={[styles.dot, state.isRecording && styles.dotOn]} />
        <Text style={styles.label}>
          {state.isRecording
            ? t('audio.stop', { seconds: Math.floor(state.durationMillis / 1000) })
            : t('audio.record')}
        </Text>
      </Pressable>
      <Text style={styles.hint}>{aviso ?? t('audio.hint')}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: spacing.xs },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  button: {
    height: 44,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.bd,
    backgroundColor: colors.sur2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
  },
  recording: { borderColor: colors.dan },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.ink3 },
  dotOn: { backgroundColor: colors.dan },
  label: { fontSize: 14, color: colors.ink, fontWeight: '600' },
  hint: { fontSize: 12, color: colors.ink3 },
  done: { flex: 1, fontSize: 13, color: colors.ink },
  discard: { fontSize: 13, color: colors.dan, fontWeight: '600' },
});
