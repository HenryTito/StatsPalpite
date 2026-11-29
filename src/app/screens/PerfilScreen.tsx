import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useAsync } from '../../core/hooks/useAsync';
import { SUPPORTED_LOCALES, useI18n, type Locale } from '../../core/i18n';
import { colors, radius, spacing } from '../../core/theme';
import {
  AsyncBoundary,
  Button,
  Icon,
  LineChart,
  Screen,
  SectionTitle,
  StatTile,
  type IconName,
} from '../../core/ui';
import { rankingRepository } from '../../infrastructure/repositories/apiRepositories';
import { useSession } from '../../modules/auth/SessionContext';
import { useUnreadNotifications } from '../../modules/notifications/useUnreadNotifications';
import type { RootStackParamList } from '../navigation/types';
import { RelatorioSemanal } from './grupos/RelatorioSemanal';

type ProfileLink = {
  icon: IconName;
  label: string;
  route:
    | 'Estatisticas'
    | 'BuscarUsuarios'
    | 'HistoricoRanking'
    | 'MapaEstadios'
    // Sprint 3 — notificações
    | 'Notificacoes'
    | 'Favoritos'
    // Sprint 3 — offline/gamificação
    | 'Conquistas'
    | 'Pratica'
    | 'Offline'
    // Sprint 3 — complementares
    | 'Grupos';
  badge?: number;
};

export function PerfilScreen() {
  const { t, locale, setLocale, formatNumber } = useI18n();
  const { user, signOut } = useSession();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const unreadNotifications = useUnreadNotifications();

  const links: ProfileLink[] = [
    { icon: 'chart', label: t('profileLinks.stats'), route: 'Estatisticas' },
    { icon: 'users', label: t('profileLinks.findPeople'), route: 'BuscarUsuarios' },
    { icon: 'list', label: t('profileLinks.history'), route: 'HistoricoRanking' },
    // RF49: na Sprint 1 o mapa só abria buscando um estádio.
    { icon: 'target', label: t('profileLinks.stadiums'), route: 'MapaEstadios' },
    // Sprint 3 — notificações
    {
      icon: 'bell',
      label: t('profileLinks.notifications'),
      route: 'Notificacoes',
      badge: unreadNotifications,
    },
    { icon: 'star', label: t('profileLinks.favorites'), route: 'Favoritos' },
    // Sprint 3 — offline/gamificação
    { icon: 'trophy', label: t('profileLinks.achievements'), route: 'Conquistas' },
    { icon: 'replay', label: t('profileLinks.practice'), route: 'Pratica' },
    { icon: 'lock', label: t('profileLinks.offline'), route: 'Offline' },
    // Sprint 3 — complementares (RF23)
    { icon: 'users', label: t('groups.entry'), route: 'Grupos' },
  ];

  const { data, loading, error, reload } = useAsync(
    async () =>
      user
        ? {
            position: await rankingRepository.myPosition(),
            // RF71: série dos últimos 30 dias.
            history: await rankingRepository.myHistory(30),
          }
        : null,
    [user?.id],
  );

  const chartPoints = (data?.history.points ?? []).map((point) => ({
    date: point.date,
    value: point.position,
  }));

  return (
    <Screen
      brand
      header={
        <View style={styles.header}>
          <View style={styles.identity}>
            <View style={styles.avatar}>
              <Text style={styles.initials}>
                {(user?.username ?? '??').slice(0, 2).toUpperCase()}
              </Text>
            </View>
            <View>
              <Text style={styles.username}>{user?.username ?? '—'}</Text>
              <Text style={styles.subtitle}>
                {data?.position
                  ? `#${data.position.position} · ${formatNumber(data.position.points)} ${t('ranking.points')}`
                  : '—'}
              </Text>
            </View>
          </View>
          <Icon name="settings" size={22} color={colors.onBrand} />
        </View>
      }
      contentStyle={styles.content}
    >
      <AsyncBoundary loading={loading} error={error} hasData={data !== null} onRetry={reload}>
        <View style={styles.tiles}>
          <StatTile
            label={t('ranking.yourPosition')}
            value={data?.position ? `#${data.position.position}` : '—'}
            size="lg"
          />
          <StatTile
            label={t('ranking.best')}
            value={
              data?.history.best !== null && data?.history.best !== undefined
                ? `#${data.history.best}`
                : '—'
            }
            size="lg"
          />
          <StatTile
            label={t('ranking.worst')}
            value={
              data?.history.worst !== null && data?.history.worst !== undefined
                ? `#${data.history.worst}`
                : '—'
            }
            size="lg"
          />
        </View>

        <SectionTitle style={styles.section}>{t('ranking.evolution')}</SectionTitle>
        <View style={styles.chartCard}>
          <LineChart
            points={chartPoints}
            height={140}
            // Posição menor é melhor: o eixo precisa subir quando o número cai.
            invertY
            emptyMessage={t('ranking.noHistory')}
          />
          {data?.history && data.history.change !== 0 ? (
            <Text
              style={[styles.change, { color: data.history.change > 0 ? colors.ok : colors.dan }]}
            >
              {data.history.change > 0 ? '▲' : '▼'}{' '}
              {t('ranking.changeInDays', {
                count: Math.abs(data.history.change),
                days: data.history.days,
              })}
            </Text>
          ) : null}
        </View>

        <View style={styles.links}>
          {links.map((link, index) => (
            <Pressable
              key={link.route}
              onPress={() => navigation.navigate(link.route)}
              accessibilityRole="button"
              style={[styles.link, index < links.length - 1 && styles.linkDivider]}
            >
              <Icon name={link.icon} size={20} color={colors.acc} />
              <Text style={styles.linkLabel}>{link.label}</Text>
              {link.badge ? (
                <View style={styles.badge}>
                  <Text style={styles.badgeText}>{link.badge > 99 ? '99+' : link.badge}</Text>
                </View>
              ) : null}
              <Icon name="chevron-right" size={18} color={colors.ink3} />
            </Pressable>
          ))}
        </View>

        {/* Sprint 3 — complementares (RF40) */}
        <RelatorioSemanal />

        <SectionTitle style={styles.section}>{t('settings.language')}</SectionTitle>
        <View style={styles.languages}>
          {SUPPORTED_LOCALES.map((item: Locale) => (
            <Pressable
              key={item}
              onPress={() => setLocale(item)}
              accessibilityRole="radio"
              accessibilityState={{ selected: item === locale }}
              style={[styles.language, item === locale && styles.languageActive]}
            >
              <Text style={[styles.languageLabel, item === locale && styles.languageLabelActive]}>
                {item === 'pt-BR' ? t('settings.portuguese') : t('settings.english')}
              </Text>
            </Pressable>
          ))}
        </View>

        <Button
          label={t('settings.logout')}
          variant="secondary"
          onPress={signOut}
          style={styles.logout}
        />
      </AsyncBoundary>
    </Screen>
  );
}

const styles = StyleSheet.create({
  badge: {
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    paddingHorizontal: 6,
    backgroundColor: colors.accStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { fontSize: 11, fontWeight: '700', color: colors.onAcc },
  header: {
    height: 76,
    backgroundColor: colors.brand,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.xl,
  },
  identity: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.onBrand,
    alignItems: 'center',
    justifyContent: 'center',
  },
  initials: { color: colors.brand, fontWeight: '700', fontSize: 14 },
  username: { fontSize: 16, fontWeight: '700', color: colors.onBrand },
  subtitle: { fontSize: 12, color: colors.onBrand, opacity: 0.85, marginTop: 2 },
  content: { gap: 14, paddingBottom: spacing.xxxl },
  tiles: { flexDirection: 'row', gap: 10 },
  section: { marginTop: 6 },
  chartCard: { backgroundColor: colors.sur2, borderRadius: radius.lg, padding: spacing.md },
  change: { fontSize: 12, fontWeight: '600', marginTop: spacing.sm },
  links: { backgroundColor: colors.sur2, borderRadius: radius.lg, paddingHorizontal: spacing.md },
  link: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, height: 50 },
  linkDivider: { borderBottomWidth: 1, borderBottomColor: colors.bd },
  linkLabel: { flex: 1, fontSize: 14, fontWeight: '600', color: colors.ink },
  languages: { flexDirection: 'row', gap: spacing.sm },
  language: {
    flex: 1,
    height: 44,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.bd,
    alignItems: 'center',
    justifyContent: 'center',
  },
  languageActive: { backgroundColor: colors.accBg, borderColor: colors.accLine },
  languageLabel: { fontSize: 14, color: colors.ink2 },
  languageLabelActive: { color: colors.acc, fontWeight: '600' },
  logout: { marginTop: spacing.sm },
});
