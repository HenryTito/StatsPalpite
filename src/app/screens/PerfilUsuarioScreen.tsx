import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import type { UserProfile } from '../../core/api/types';
import { useAsync } from '../../core/hooks/useAsync';
import { useI18n } from '../../core/i18n';
import { colors, spacing } from '../../core/theme';
import { AsyncBoundary, Screen, StatTile, TopBar } from '../../core/ui';
import { socialRepository } from '../../infrastructure/repositories/apiRepositories';
import type { RootStackParamList } from '../navigation/types';
import { FollowButton } from './social/FollowButton';

type Props = NativeStackScreenProps<RootStackParamList, 'PerfilUsuario'>;

/** Perfil público de outro palpiteiro, com o botão de seguir (RF13). */
export function PerfilUsuarioScreen({ navigation, route }: Props) {
  const { t, formatNumber } = useI18n();
  const userId = route.params.usuarioId;
  const { data, loading, error, reload } = useAsync(
    () => socialRepository.profile(userId),
    [userId],
  );
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (data) setProfile(data);
  }, [data]);

  const toggle = async () => {
    if (!profile) return;
    setBusy(true);
    try {
      const { following } = profile.isFollowing
        ? await socialRepository.unfollow(profile.id)
        : await socialRepository.follow(profile.id);
      // O contador de seguidores acompanha sem precisar recarregar o perfil.
      setProfile({
        ...profile,
        isFollowing: following,
        followers: profile.followers + (following === profile.isFollowing ? 0 : following ? 1 : -1),
      });
    } catch {
      reload();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen
      header={
        <TopBar
          title={profile?.username ?? t('social.profile.title')}
          back="arrow"
          onBack={() => navigation.goBack()}
        />
      }
    >
      <AsyncBoundary loading={loading} error={error} hasData={profile !== null} onRetry={reload}>
        {profile ? (
          <View style={styles.body}>
            <View style={styles.identity}>
              <View style={styles.avatar}>
                <Text style={styles.initials}>{profile.username.slice(0, 2).toUpperCase()}</Text>
              </View>
              <Text style={styles.username}>{profile.username}</Text>
              {profile.isMe ? <Text style={styles.me}>{t('social.profile.me')}</Text> : null}
            </View>

            <View style={styles.tiles}>
              <StatTile
                label={t('social.profile.points')}
                value={formatNumber(profile.points)}
                size="lg"
              />
              <StatTile
                label={t('social.profile.followers')}
                value={formatNumber(profile.followers)}
                size="lg"
              />
              <StatTile
                label={t('social.profile.followingCount')}
                value={formatNumber(profile.following)}
                size="lg"
              />
            </View>
            <View style={styles.tiles}>
              <StatTile label={t('social.profile.settled')} value={formatNumber(profile.settled)} />
              <StatTile
                label={t('social.profile.hitRate')}
                value={profile.hitRate === null ? '—' : `${formatNumber(profile.hitRate)}%`}
              />
            </View>

            {profile.isMe ? null : (
              <FollowButton following={profile.isFollowing} busy={busy} onPress={toggle} />
            )}
          </View>
        ) : null}
      </AsyncBoundary>
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: { gap: spacing.lg },
  identity: { alignItems: 'center', gap: spacing.sm, marginVertical: spacing.md },
  avatar: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: colors.brand,
    alignItems: 'center',
    justifyContent: 'center',
  },
  initials: { fontSize: 24, fontWeight: '700', color: colors.onBrand },
  username: { fontSize: 20, fontWeight: '700', color: colors.ink },
  me: { fontSize: 12, color: colors.acc },
  tiles: { flexDirection: 'row', gap: 10 },
});
