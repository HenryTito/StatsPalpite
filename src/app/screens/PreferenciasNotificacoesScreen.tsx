import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, View } from 'react-native';

import {
  CONFIGURABLE_NOTIFICATION_TYPES,
  type ConfigurableNotificationType,
  type DndDuration,
  type NotificationPreferences,
  type WatchedTeam,
} from '../../core/api/notificationTypes';
import type { SearchResult } from '../../core/api/types';
import { useAsync } from '../../core/hooks/useAsync';
import { useI18n } from '../../core/i18n';
import { colors, radius, spacing } from '../../core/theme';
import {
  AsyncBoundary,
  Button,
  Chip,
  Field,
  Icon,
  Screen,
  SectionTitle,
  Switch,
  TopBar,
} from '../../core/ui';
import { searchRepository } from '../../infrastructure/repositories/apiRepositories';
import { notificationRepository } from '../../infrastructure/repositories/notificationRepository';
import { registerForPush, type PushStatus } from '../../modules/notifications/pushRegistration';
import type { RootStackParamList } from '../navigation/types';

type Props = NativeStackScreenProps<RootStackParamList, 'PreferenciasNotificacoes'>;

const DND_OPTIONS: DndDuration[] = ['off', '1h', '1d', '1w'];
const MIN_CHARS = 2;

/** Preferências por tipo e som (RF20, RF78), não perturbe (RF82) e times (RF69). */
export function PreferenciasNotificacoesScreen({ navigation }: Props) {
  const { t, formatDate, formatTime } = useI18n();
  const { data, loading, error, reload } = useAsync(
    async () => ({
      preferences: await notificationRepository.preferences(),
      teams: (await notificationRepository.watchedTeams()).teams,
    }),
    [],
  );
  const [prefs, setPrefs] = useState<NotificationPreferences | null>(null);
  const [teams, setTeams] = useState<WatchedTeam[]>([]);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchResult[]>([]);
  const [pushStatus, setPushStatus] = useState<PushStatus | 'checking'>('checking');
  const [testMessage, setTestMessage] = useState<string | null>(null);

  useEffect(() => {
    if (data) {
      setPrefs(data.preferences);
      setTeams(data.teams);
    }
  }, [data]);

  useEffect(() => {
    registerForPush()
      .then(setPushStatus)
      .catch(() => setPushStatus('error'));
  }, []);

  useEffect(() => {
    const term = query.trim();
    if (term.length < MIN_CHARS) {
      setResults([]);
      return undefined;
    }
    let cancelled = false;
    const timer = setTimeout(() => {
      searchRepository
        .global(term, 'team')
        .then((response) => !cancelled && setResults(response.results.slice(0, 6)))
        .catch(() => !cancelled && setResults([]));
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query]);

  const toggle = async (kind: 'types' | 'sounds', type: ConfigurableNotificationType) => {
    if (!prefs) return;
    const value = !prefs[kind][type];
    setPrefs({ ...prefs, [kind]: { ...prefs[kind], [type]: value } });
    try {
      setPrefs(await notificationRepository.updatePreferences({ [kind]: { [type]: value } }));
    } catch {
      reload();
    }
  };

  const setDnd = async (duration: DndDuration) => {
    try {
      setPrefs(await notificationRepository.setDoNotDisturb(duration));
    } catch {
      reload();
    }
  };

  const watch = async (result: SearchResult) => {
    setQuery('');
    setResults([]);
    await notificationRepository.watchTeam(result.id).catch(() => undefined);
    const fresh = await notificationRepository.watchedTeams().catch(() => null);
    if (fresh) setTeams(fresh.teams);
  };

  const unwatch = async (team: WatchedTeam) => {
    setTeams((list) => list.filter((item) => item.id !== team.id));
    await notificationRepository.unwatchTeam(team.id).catch(() => reload());
  };

  const sendTest = async () => {
    setTestMessage(null);
    try {
      await notificationRepository.sendTest();
      setTestMessage(t('notifications.prefs.testSent'));
    } catch {
      setTestMessage(t('common.error'));
    }
  };

  return (
    <Screen
      header={
        <TopBar
          title={t('notifications.prefs.title')}
          back="arrow"
          onBack={() => navigation.goBack()}
        />
      }
    >
      <AsyncBoundary
        loading={loading && !prefs}
        error={error}
        hasData={prefs !== null}
        onRetry={reload}
      >
        {prefs ? (
          <View style={styles.body}>
            <View style={styles.pushBox}>
              <Icon
                name={pushStatus === 'registered' ? 'check-circle' : 'bell'}
                size={18}
                color={pushStatus === 'registered' ? colors.ok : colors.ink3}
              />
              <Text style={styles.pushText}>{t(`notifications.prefs.push.${pushStatus}`)}</Text>
            </View>

            <SectionTitle>{t('notifications.prefs.dndTitle')}</SectionTitle>
            <View style={styles.chips}>
              {DND_OPTIONS.map((option) => (
                <Chip
                  key={option}
                  label={t(`notifications.prefs.dndOptions.${option}`)}
                  selected={option === 'off' ? !prefs.dndActive : false}
                  onPress={() => setDnd(option)}
                />
              ))}
            </View>
            <Text style={[styles.hint, prefs.dndActive && styles.dndActive]}>
              {prefs.dndActive && prefs.dndUntil
                ? t('notifications.prefs.dndUntil', {
                    when: `${formatDate(prefs.dndUntil)} ${formatTime(prefs.dndUntil)}`,
                  })
                : t('notifications.prefs.dndHint')}
            </Text>

            <SectionTitle>{t('notifications.prefs.typesTitle')}</SectionTitle>
            <View style={styles.card}>
              {CONFIGURABLE_NOTIFICATION_TYPES.map((type, index) => (
                <View
                  key={type}
                  style={[
                    styles.typeRow,
                    index < CONFIGURABLE_NOTIFICATION_TYPES.length - 1 && styles.divider,
                  ]}
                >
                  <View style={styles.typeText}>
                    <Text style={styles.typeLabel}>{t(`notifications.types.${type}`)}</Text>
                    <Text style={styles.hint}>{t(`notifications.hints.${type}`)}</Text>
                    {prefs.types[type] ? (
                      <Pressable
                        onPress={() => toggle('sounds', type)}
                        accessibilityRole="switch"
                        accessibilityState={{ checked: prefs.sounds[type] }}
                        hitSlop={6}
                        style={styles.soundToggle}
                      >
                        <Icon
                          name={prefs.sounds[type] ? 'bell' : 'minus'}
                          size={14}
                          color={prefs.sounds[type] ? colors.acc : colors.ink3}
                        />
                        <Text style={[styles.soundLabel, !prefs.sounds[type] && styles.soundOff]}>
                          {t('notifications.prefs.sound')}
                        </Text>
                      </Pressable>
                    ) : null}
                  </View>
                  <Switch
                    value={prefs.types[type]}
                    onValueChange={() => toggle('types', type)}
                    accessibilityLabel={t(`notifications.types.${type}`)}
                  />
                </View>
              ))}
            </View>

            <SectionTitle>{t('notifications.prefs.teamsTitle')}</SectionTitle>
            <Text style={styles.hint}>{t('notifications.prefs.teamsHint')}</Text>
            <Field
              value={query}
              onChangeText={setQuery}
              placeholder={t('notifications.prefs.searchTeam')}
              right={<Icon name="search" size={18} color={colors.ink3} />}
            />
            {results.map((result) => (
              <Pressable
                key={result.id}
                onPress={() => watch(result)}
                accessibilityRole="button"
                style={styles.result}
              >
                <Icon name="plus" size={16} color={colors.acc} />
                <Text style={styles.resultLabel}>{result.name}</Text>
              </Pressable>
            ))}
            {teams.length === 0 ? (
              <Text style={styles.hint}>{t('notifications.prefs.teamsEmpty')}</Text>
            ) : (
              <View style={styles.card}>
                {teams.map((team, index) => (
                  <View
                    key={team.id}
                    style={[styles.teamRow, index < teams.length - 1 && styles.divider]}
                  >
                    {team.crestUrl ? (
                      <Image source={{ uri: team.crestUrl }} style={styles.crest} />
                    ) : (
                      <Icon name="shield" size={20} color={colors.ink3} />
                    )}
                    <Text style={styles.teamName}>{team.name}</Text>
                    <Pressable onPress={() => unwatch(team)} hitSlop={8} accessibilityRole="button">
                      <Text style={styles.remove}>{t('notifications.prefs.remove')}</Text>
                    </Pressable>
                  </View>
                ))}
              </View>
            )}

            <Button label={t('notifications.prefs.test')} variant="secondary" onPress={sendTest} />
            {testMessage ? <Text style={styles.hint}>{testMessage}</Text> : null}
          </View>
        ) : (
          <ActivityIndicator color={colors.acc} />
        )}
      </AsyncBoundary>
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: { gap: spacing.md, paddingBottom: spacing.xxxl },
  pushBox: {
    flexDirection: 'row',
    gap: spacing.sm,
    alignItems: 'flex-start',
    padding: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.sur2,
  },
  pushText: { flex: 1, fontSize: 12, color: colors.ink2 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  hint: { fontSize: 12, color: colors.ink3 },
  dndActive: { color: colors.warn },
  card: { borderWidth: 1, borderColor: colors.bd, borderRadius: radius.md },
  divider: { borderBottomWidth: 1, borderBottomColor: colors.bd },
  typeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
  },
  typeText: { flex: 1, gap: 2 },
  typeLabel: { fontSize: 14, fontWeight: '600', color: colors.ink },
  soundToggle: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 4 },
  soundLabel: { fontSize: 12, color: colors.acc },
  soundOff: { color: colors.ink3, textDecorationLine: 'line-through' },
  result: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.sm,
  },
  resultLabel: { fontSize: 14, color: colors.ink },
  teamRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.md },
  crest: { width: 22, height: 22, resizeMode: 'contain' },
  teamName: { flex: 1, fontSize: 14, color: colors.ink },
  remove: { fontSize: 13, color: colors.dan },
});
