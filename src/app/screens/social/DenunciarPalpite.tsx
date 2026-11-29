import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { ApiError } from '../../../core/api/ApiError';
import type { FlagReason } from '../../../core/api/types';
import { useI18n } from '../../../core/i18n';
import { colors, spacing } from '../../../core/theme';
import { Chip } from '../../../core/ui';
import { personalizationRepository } from '../../../infrastructure/repositories/adminRepositories';

const MOTIVOS: FlagReason[] = ['spam', 'offensive', 'other'];

/**
 * Denúncia do comentário de um palpite (RF85). Dois passos: tocar em
 * "Denunciar" mostra os motivos; escolher um envia. Quem denuncia não vê o
 * texto sumir na hora — ele só sai do ar com o limite de denúncias.
 */
export function DenunciarPalpite({ predictionId }: { predictionId: string }) {
  const { t } = useI18n();
  const [aberto, setAberto] = useState(false);
  const [estado, setEstado] = useState<{ texto: string; erro: boolean } | null>(null);
  const [enviando, setEnviando] = useState(false);

  const enviar = async (motivo: FlagReason) => {
    setEnviando(true);
    try {
      await personalizationRepository.flagPrediction(predictionId, motivo);
      setEstado({ texto: t('moderation.flagged'), erro: false });
    } catch (caught) {
      setEstado({
        texto:
          caught instanceof ApiError && caught.code === 'ALREADY_FLAGGED'
            ? t('moderation.alreadyFlagged')
            : caught instanceof ApiError
              ? caught.message
              : t('common.error'),
        erro: true,
      });
    } finally {
      setEnviando(false);
      setAberto(false);
    }
  };

  if (estado) {
    return <Text style={[styles.feedback, estado.erro && styles.erro]}>{estado.texto}</Text>;
  }

  if (!aberto) {
    return (
      <Pressable
        onPress={() => setAberto(true)}
        hitSlop={8}
        accessibilityRole="button"
        style={styles.trigger}
      >
        <Text style={styles.link}>{t('moderation.flag')}</Text>
      </Pressable>
    );
  }

  return (
    <View style={styles.panel}>
      <Text style={styles.title}>{t('moderation.flagTitle')}</Text>
      <View style={styles.chips}>
        {MOTIVOS.map((motivo) => (
          <Chip
            key={motivo}
            label={t(`moderation.reasons.${motivo}`)}
            onPress={enviando ? undefined : () => enviar(motivo)}
          />
        ))}
        <Chip label={t('moderation.cancel')} onPress={() => setAberto(false)} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  trigger: { alignSelf: 'flex-start' },
  link: { fontSize: 12, color: colors.ink3, textDecorationLine: 'underline' },
  panel: { gap: spacing.sm },
  title: { fontSize: 12, fontWeight: '600', color: colors.ink2 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  feedback: { fontSize: 12, color: colors.ok },
  erro: { color: colors.dan },
});
