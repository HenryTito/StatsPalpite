import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { reloadAppAsync } from 'expo';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { RelatorioSemanal } from './grupos/RelatorioSemanal';
import { useAsync } from '../../core/hooks/useAsync';
import { SUPPORTED_LOCALES, useI18n, type Locale } from '../../core/i18n';
import { colors, radius, spacing } from '../../core/theme';
import {
  getThemePreference,
  saveThemePreference,
  THEME_PREFERENCES,
  type ThemePreference,
} from '../../core/theme/preference';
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
import { exportPredictionsCsv } from '../../modules/export/exportPredictions';
import { useUnreadNotifications } from '../../modules/notifications/useUnreadNotifications';
import { resetOnboarding } from '../../modules/onboarding/onboarding';
import type { RootStackParamList } from '../navigation/types';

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

/** Linha de preferência do Perfil (Sprint 3 — admin/personalização). */
type PreferenceLink = {
  key: string;
  icon: IconName;
  label: string;
  detail?: string;
  onPress: () => void;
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

  const [tema, setTema] = useState<ThemePreference>(getThemePreference());
  const [aviso, setAviso] = useState<{ texto: string; erro: boolean } | null>(null);
  const [exportando, setExportando] = useState(false);

  // RF26: os estilos nascem com a paleta da abertura; trocar recarrega o JS.
  const escolherTema = async (preferencia: ThemePreference) => {
    if (preferencia === tema) return;
    setTema(preferencia);
    await saveThemePreference(preferencia);
    setAviso({ texto: t('preferences.themeApplying'), erro: false });
    try {
      // Recarregar com uma atualização de tela ainda em montagem derruba o
      // processo (SIGSEGV em MountingCoordinator::pullTransaction, visto no
      // development build). O intervalo deixa o React terminar de montar o
      // aviso e a seleção antes de o JS ser descartado.
      await new Promise((resolve) => setTimeout(resolve, 600));
      await reloadAppAsync('tema');
    } catch {
      setAviso({ texto: t('preferences.themeReopen'), erro: false });
    }
  };

  // RF17: CSV gerado no servidor e compartilhado pelo seletor do Android.
  const exportar = async () => {
    setExportando(true);
    setAviso({ texto: t('preferences.exporting'), erro: false });
    const resultado = await exportPredictionsCsv();
    setExportando(false);
    if (resultado.ok) setAviso(null);
    else
      setAviso({
        texto:
          resultado.reason === 'unavailable'
            ? t('preferences.exportUnavailable')
            : t('preferences.exportFailed'),
        erro: true,
      });
  };

  const ligasAcompanhadas = user?.followedLeagueIds?.length ?? 0;
  const preferencias: PreferenceLink[] = [
    {
      key: 'leagues',
      icon: 'trophy-cup',
      label: t('preferences.leagues'),
      detail: ligasAcompanhadas
        ? t('preferences.leaguesSome', { count: ligasAcompanhadas })
        : t('preferences.leaguesAll'),
      onPress: () => navigation.navigate('LigasAcompanhadas'),
    },
    {
      key: 'export',
      icon: 'list',
      label: exportando ? t('preferences.exporting') : t('preferences.export'),
      onPress: exportando ? () => undefined : exportar,
    },
    {
      key: 'tutorial',
      icon: 'play',
      label: t('preferences.tutorial'),
      onPress: () => {
        resetOnboarding().then(() => navigation.navigate('Onboarding'));
      },
    },
    // RF14: o painel só aparece para admin; o servidor confere de novo.
    ...(user?.role === 'admin'
      ? [
          {
            key: 'admin',
            icon: 'lock' as IconName,
            label: t('preferences.admin'),
            onPress: () => navigation.navigate('PainelAdmin'),
          },
        ]
      : []),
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
        <SectionTitle style={styles.section}>{t('preferences.title')}</SectionTitle>
        <View style={styles.links}>
          {preferencias.map((item, index) => (
            <Pressable
              key={item.key}
              onPress={item.onPress}
              accessibilityRole="button"
              style={[styles.link, index < preferencias.length - 1 && styles.linkDivider]}
            >
              <Icon name={item.icon} size={20} color={colors.acc} />
              <Text style={styles.linkLabel}>{item.label}</Text>
              {item.detail ? <Text style={styles.linkDetail}>{item.detail}</Text> : null}
              <Icon name="chevron-right" size={18} color={colors.ink3} />
            </Pressable>
          ))}
        </View>
        {aviso ? (
          <Text style={[styles.aviso, aviso.erro && styles.avisoErro]}>{aviso.texto}</Text>
        ) : null}

        <SectionTitle style={styles.section}>{t('preferences.theme')}</SectionTitle>
        <View style={styles.languages}>
          {THEME_PREFERENCES.map((item) => (
            <Pressable
              key={item}
              onPress={() => escolherTema(item)}
              accessibilityRole="radio"
              accessibilityState={{ selected: item === tema }}
              style={[styles.language, item === tema && styles.languageActive]}
            >
              <Text style={[styles.languageLabel, item === tema && styles.languageLabelActive]}>
                {t(`preferences.themes.${item}`)}
              </Text>
            </Pressable>
          ))}
        </View>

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
  linkDetail: { fontSize: 12, color: colors.ink3 },
  aviso: { fontSize: 13, color: colors.ok },
  avisoErro: { color: colors.dan },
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
