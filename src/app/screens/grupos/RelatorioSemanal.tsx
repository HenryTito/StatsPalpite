import { useEffect, useState } from 'react';
import { Pressable, Share, StyleSheet, Text, View } from 'react-native';

import type { WeeklyReportPreference } from '../../../core/api/complementares';
import { useI18n } from '../../../core/i18n';
import { colors, radius, spacing } from '../../../core/theme';
import { Switch } from '../../../core/ui';
import { reportRepository } from '../../../infrastructure/repositories/complementaresRepositories';

/** Preferência do relatório semanal (RF40) e prévia do PDF, no Perfil. */
export function RelatorioSemanal() {
  const { t } = useI18n();
  const [preferencia, setPreferencia] = useState<WeeklyReportPreference | null>(null);
  const [baixando, setBaixando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    reportRepository
      .preference()
      .then(setPreferencia)
      .catch(() => undefined);
  }, []);

  const alternar = async (enabled: boolean) => {
    const anterior = preferencia;
    // Otimista: o toggle responde na hora e volta se a API recusar.
    if (anterior) setPreferencia({ ...anterior, enabled });
    try {
      setPreferencia(await reportRepository.setPreference(enabled));
    } catch {
      setPreferencia(anterior);
    }
  };

  const verPdf = async () => {
    setBaixando(true);
    setErro(null);
    try {
      const uri = await reportRepository.downloadPreview();
      await Share.share({ url: uri, title: t('weeklyReport.title') });
    } catch {
      setErro(t('weeklyReport.failed'));
    } finally {
      setBaixando(false);
    }
  };

  return (
    <View style={styles.box}>
      <View style={styles.row}>
        <View style={styles.texts}>
          <Text style={styles.title}>{t('weeklyReport.title')}</Text>
          <Text style={styles.hint}>{t('weeklyReport.hint')}</Text>
        </View>
        <Switch
          value={preferencia?.enabled ?? false}
          onValueChange={alternar}
          accessibilityLabel={t('weeklyReport.title')}
        />
      </View>
      {preferencia?.enabled && preferencia.delivery === 'outbox' ? (
        <Text style={styles.hint}>{t('weeklyReport.outbox')}</Text>
      ) : null}
      <Pressable onPress={baixando ? undefined : verPdf} accessibilityRole="button" hitSlop={6}>
        <Text style={styles.link}>
          {baixando ? t('common.loading') : t('weeklyReport.preview')}
        </Text>
      </Pressable>
      {erro ? <Text style={styles.erro}>{erro}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.bd,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  texts: { flex: 1, gap: 2 },
  title: { fontSize: 14, fontWeight: '600', color: colors.ink },
  hint: { fontSize: 12, color: colors.ink3 },
  link: { fontSize: 13, color: colors.acc, fontWeight: '600' },
  erro: { fontSize: 12, color: colors.dan },
});
