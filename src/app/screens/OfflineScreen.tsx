import { useFocusEffect } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useI18n } from '../../core/i18n';
import { colors, radius, spacing } from '../../core/theme';
import { Badge, Button, Card, Icon, Screen, SectionTitle, TopBar } from '../../core/ui';
import { useSession } from '../../modules/auth/SessionContext';
import { PREDICTION_ACTION, useOffline } from '../../modules/offline/OfflineContext';
import {
  createBackup,
  listBackups,
  restoreLatest,
  type BackupInfo,
} from '../../modules/offline/backupService';
import { ageInHours } from '../../modules/offline/domain/sync';
import { forgetMatch, listViewed, type ViewedMatch } from '../../modules/offline/matchCache';
import { syncViewed, verifyIntegrity } from '../../modules/offline/syncEngine';
import type { RootStackParamList } from '../navigation/types';

type Props = NativeStackScreenProps<RootStackParamList, 'Offline'>;

type Feedback = { tone: 'ok' | 'warn'; text: string } | null;

/**
 * Offline e dados (RF05, RF21, RF32, RF52, RF67, RF73): conexão, fila de
 * pendências, histórico guardado no aparelho, sincronização, integridade e
 * backup. Na Sprint 1 era uma maquete com dados fixos; agora tudo é real.
 */
export function OfflineScreen({ navigation }: Props) {
  const { t, formatDate, formatTime, formatNumber } = useI18n();
  const { user } = useSession();
  const offline = useOffline();
  const [viewed, setViewed] = useState<ViewedMatch[]>([]);
  const [backups, setBackups] = useState<BackupInfo[]>([]);
  const [busy, setBusy] = useState<'sync' | 'integrity' | 'backup' | 'restore' | null>(null);
  const [feedback, setFeedback] = useState<Feedback>(null);

  const when = (iso: string) => `${formatDate(iso)} ${formatTime(iso)}`;

  const load = useCallback(async () => {
    if (!user) return;
    setViewed(await listViewed(user.id).catch(() => []));
    try {
      setBackups(listBackups());
    } catch {
      setBackups([]);
    }
    await offline.refresh().catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const run = async (kind: NonNullable<typeof busy>, task: () => Promise<Feedback>) => {
    setBusy(kind);
    setFeedback(null);
    try {
      setFeedback(await task());
    } catch (caught) {
      const reason = caught instanceof Error ? caught.message : String(caught);
      setFeedback({
        tone: 'warn',
        text:
          kind === 'sync'
            ? t('offline.sync.failed')
            : kind === 'integrity'
              ? t('offline.integrity.failed')
              : t('offline.backup.failed', { reason }),
      });
    } finally {
      setBusy(null);
      await load();
    }
  };

  const syncNow = () =>
    run('sync', async () => {
      if (!user) return null;
      const result = await syncViewed(user.id);
      await offline.refresh();
      return { tone: 'ok', text: t('offline.sync.done', result) };
    });

  const checkIntegrity = () =>
    run('integrity', async () => {
      if (!user) return null;
      const report = await verifyIntegrity(user.id);
      if (report.ok && !report.repaired) {
        return { tone: 'ok', text: t('offline.integrity.ok', { count: report.count }) };
      }
      return report.ok
        ? { tone: 'ok', text: t('offline.integrity.repaired') }
        : { tone: 'warn', text: t('offline.integrity.mismatch') };
    });

  const backupNow = () =>
    run('backup', async () => {
      if (!user) return null;
      const info = await createBackup(user.id);
      await offline.refresh();
      return {
        tone: 'ok',
        text: t('offline.backup.done', {
          size: formatNumber(info.size / 1024, { maximumFractionDigits: 1 }),
        }),
      };
    });

  const restore = () =>
    run('restore', async () => {
      if (!user) return null;
      const result = await restoreLatest(user.id);
      if (!result) return { tone: 'warn', text: t('offline.backup.nothingToRestore') };
      return { tone: 'ok', text: t('offline.backup.restored', { count: result.restored }) };
    });

  const label = (type: string, text: string | null) =>
    type === PREDICTION_ACTION ? t('offline.queue.predictionLabel', { label: text ?? '—' }) : type;

  return (
    <Screen
      header={<TopBar title={t('offline.title')} back="arrow" onBack={() => navigation.goBack()} />}
      contentStyle={styles.content}
    >
      <View style={styles.statusRow}>
        <View
          style={[styles.dot, { backgroundColor: offline.isOnline ? colors.ok : colors.warn }]}
        />
        <Text style={styles.statusText}>
          {offline.isOnline ? t('offline.status.online') : t('offline.status.offline')}
        </Text>
        <Text style={styles.statusMeta} numberOfLines={1}>
          {offline.lastSyncAt
            ? t('offline.status.lastSync', { when: when(offline.lastSyncAt) })
            : t('offline.status.neverSynced')}
        </Text>
      </View>

      {feedback ? (
        <View style={[styles.feedback, feedback.tone === 'warn' && styles.feedbackWarn]}>
          <Text style={[styles.feedbackText, feedback.tone === 'warn' && styles.feedbackWarnText]}>
            {feedback.text}
          </Text>
        </View>
      ) : null}

      <SectionTitle>{t('offline.queue.title')}</SectionTitle>
      <Text style={styles.hint}>{t('offline.queue.hint')}</Text>
      {offline.pending.length === 0 ? (
        <Text style={styles.empty}>{t('offline.queue.empty')}</Text>
      ) : (
        <>
          {offline.pending.map((action) => (
            <Card key={action.id}>
              <Text style={styles.itemTitle}>{label(action.type, action.label)}</Text>
              <View style={styles.itemFooter}>
                <Text style={styles.meta}>
                  {when(action.createdAt)}
                  {action.attempts > 0
                    ? ` · ${t('offline.queue.attempts', { count: action.attempts })}`
                    : ''}
                </Text>
                <Pressable onPress={() => offline.discard(action.id)} hitSlop={8}>
                  <Text style={styles.danger}>{t('offline.queue.discard')}</Text>
                </Pressable>
              </View>
            </Card>
          ))}
          <Button
            label={offline.flushing ? t('offline.banner.sending') : t('offline.queue.sendNow')}
            onPress={offline.flushing || !offline.isOnline ? undefined : () => offline.flush()}
            disabled={offline.flushing || !offline.isOnline}
          />
        </>
      )}

      {offline.failed.length > 0 ? (
        <>
          <SectionTitle style={styles.section}>{t('offline.queue.failedTitle')}</SectionTitle>
          <Text style={styles.hint}>{t('offline.queue.failedHint')}</Text>
          {offline.failed.map((action) => (
            <Card key={action.id}>
              <Text style={styles.itemTitle}>{label(action.type, action.label)}</Text>
              {action.lastError ? <Badge label={action.lastError} tone="danger" /> : null}
              <View style={styles.itemFooter}>
                <Pressable onPress={() => offline.retry(action.id)} hitSlop={8}>
                  <Text style={styles.link}>{t('offline.queue.retry')}</Text>
                </Pressable>
                <Pressable onPress={() => offline.discard(action.id)} hitSlop={8}>
                  <Text style={styles.danger}>{t('offline.queue.discard')}</Text>
                </Pressable>
              </View>
            </Card>
          ))}
        </>
      ) : null}

      <SectionTitle style={styles.section}>{t('offline.history.title')}</SectionTitle>
      <Text style={styles.hint}>{t('offline.history.hint')}</Text>
      {viewed.length === 0 ? (
        <Text style={styles.empty}>{t('offline.history.empty')}</Text>
      ) : (
        viewed.map((match) => (
          <Card
            key={match.matchId}
            onPress={() => navigation.navigate('DetalhePartida', { partidaId: match.matchId })}
          >
            <View style={styles.itemFooter}>
              <Text style={styles.meta}>
                {[match.league, match.kickoffAt ? when(match.kickoffAt) : null]
                  .filter(Boolean)
                  .join(' · ')}
              </Text>
              <Pressable
                onPress={async () => {
                  if (!user) return;
                  await forgetMatch(user.id, match.matchId);
                  await load();
                }}
                hitSlop={8}
              >
                <Text style={styles.danger}>{t('offline.history.forget')}</Text>
              </Pressable>
            </View>
            <Text style={styles.itemTitle}>{match.title}</Text>
            <Text style={styles.meta}>
              {!match.hasDetail || !match.fetchedAt
                ? t('offline.history.fromOtherDevice')
                : ageInHours(match.fetchedAt) === 0
                  ? t('offline.history.savedNow')
                  : t('offline.history.savedAgo', { hours: ageInHours(match.fetchedAt) })}
            </Text>
          </Card>
        ))
      )}

      <SectionTitle style={styles.section}>{t('offline.sync.title')}</SectionTitle>
      <Text style={styles.hint}>{t('offline.sync.hint')}</Text>
      <Button
        label={busy === 'sync' ? t('offline.sync.running') : t('offline.sync.now')}
        variant="secondary"
        onPress={busy || !offline.isOnline ? undefined : syncNow}
        disabled={Boolean(busy) || !offline.isOnline}
      />

      <SectionTitle style={styles.section}>{t('offline.integrity.title')}</SectionTitle>
      <Text style={styles.hint}>{t('offline.integrity.hint')}</Text>
      <Button
        label={busy === 'integrity' ? t('offline.integrity.running') : t('offline.integrity.check')}
        variant="secondary"
        onPress={busy || !offline.isOnline ? undefined : checkIntegrity}
        disabled={Boolean(busy) || !offline.isOnline}
      />

      <SectionTitle style={styles.section}>{t('offline.backup.title')}</SectionTitle>
      <Text style={styles.hint}>{t('offline.backup.hint')}</Text>
      <View style={styles.backupInfo}>
        <Icon name="lock" size={18} color={colors.acc} />
        <View style={styles.flex}>
          <Text style={styles.itemTitle}>
            {offline.lastBackupAt
              ? t('offline.backup.last', { when: when(offline.lastBackupAt) })
              : t('offline.backup.never')}
          </Text>
          <Text style={styles.meta}>{t('offline.backup.files', { count: backups.length })}</Text>
        </View>
      </View>
      <Button
        label={t('offline.backup.now')}
        variant="secondary"
        onPress={busy ? undefined : backupNow}
        disabled={Boolean(busy)}
      />
      <Button
        label={t('offline.backup.restore')}
        variant="secondary"
        onPress={busy || backups.length === 0 ? undefined : restore}
        disabled={Boolean(busy) || backups.length === 0}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { paddingBottom: spacing.xxxl },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  dot: { width: 10, height: 10, borderRadius: 5 },
  statusText: { fontSize: 15, fontWeight: '700', color: colors.ink },
  statusMeta: { flex: 1, fontSize: 12, color: colors.ink3, textAlign: 'right' },
  feedback: { backgroundColor: colors.okBg, borderRadius: radius.lg, padding: 12 },
  feedbackWarn: { backgroundColor: colors.warnBg },
  feedbackText: { fontSize: 13, color: colors.ok, lineHeight: 19 },
  feedbackWarnText: { color: colors.warn },
  section: { marginTop: spacing.md },
  hint: { fontSize: 12, color: colors.ink3, lineHeight: 18 },
  empty: { fontSize: 13, color: colors.ink2 },
  itemTitle: { fontSize: 14, fontWeight: '600', color: colors.ink },
  itemFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.md,
  },
  meta: { flex: 1, fontSize: 12, color: colors.ink3, marginTop: 4 },
  link: { fontSize: 13, fontWeight: '600', color: colors.acc },
  danger: { fontSize: 13, fontWeight: '600', color: colors.dan },
  backupInfo: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  flex: { flex: 1 },
});
