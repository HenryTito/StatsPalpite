import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';

import type { UserSearchResult } from '../../core/api/types';
import { useI18n } from '../../core/i18n';
import { colors, spacing } from '../../core/theme';
import { Field, Icon, Screen, TopBar } from '../../core/ui';
import { socialRepository } from '../../infrastructure/repositories/apiRepositories';
import type { RootStackParamList } from '../navigation/types';
import { FollowButton } from './social/FollowButton';

type Props = NativeStackScreenProps<RootStackParamList, 'BuscarUsuarios'>;

/** Mínimo de letras que o backend aceita na busca. */
const MIN_CHARS = 2;
const DEBOUNCE_MS = 300;

/** Busca de pessoas para seguir (RF13). */
export function BuscarUsuariosScreen({ navigation }: Props) {
  const { t, formatNumber } = useI18n();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<UserSearchResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    const term = query.trim();
    if (term.length < MIN_CHARS) {
      setResults([]);
      setLoading(false);
      return undefined;
    }
    let cancelled = false;
    setLoading(true);
    // Espera a digitação parar: uma requisição por letra castigaria a API.
    const timer = setTimeout(() => {
      socialRepository
        .search(term)
        .then((response) => !cancelled && setResults(response.users))
        .catch(() => !cancelled && setResults([]))
        .finally(() => !cancelled && setLoading(false));
    }, DEBOUNCE_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query]);

  const toggle = async (user: UserSearchResult) => {
    setBusy(user.id);
    try {
      const { following } = user.isFollowing
        ? await socialRepository.unfollow(user.id)
        : await socialRepository.follow(user.id);
      setResults((list) =>
        list.map((item) => (item.id === user.id ? { ...item, isFollowing: following } : item)),
      );
    } catch {
      // Sem mudança: o botão continua refletindo o estado real.
    } finally {
      setBusy(null);
    }
  };

  const term = query.trim();

  return (
    <Screen
      scroll={false}
      contentStyle={styles.content}
      header={
        <TopBar title={t('social.search.title')} back="arrow" onBack={() => navigation.goBack()} />
      }
    >
      <Field
        autoFocus
        value={query}
        onChangeText={setQuery}
        placeholder={t('social.search.placeholder')}
        right={<Icon name="search" size={18} color={colors.ink3} />}
      />
      {loading ? <ActivityIndicator color={colors.acc} style={styles.loader} /> : null}
      <FlatList
        data={results}
        keyExtractor={(item) => item.id}
        keyboardShouldPersistTaps="handled"
        ListEmptyComponent={
          loading ? null : (
            <Text style={styles.muted}>
              {term.length < MIN_CHARS ? t('social.search.hint') : t('social.search.empty')}
            </Text>
          )
        }
        renderItem={({ item }) => (
          <View style={styles.row}>
            <Pressable
              style={styles.user}
              onPress={() => navigation.navigate('PerfilUsuario', { usuarioId: item.id })}
              accessibilityRole="link"
            >
              <View style={styles.avatar}>
                <Text style={styles.initials}>{item.username.slice(0, 2).toUpperCase()}</Text>
              </View>
              <View style={styles.userText}>
                <Text style={styles.username} numberOfLines={1}>
                  {item.username}
                  {item.isMe ? <Text style={styles.me}> · {t('social.search.you')}</Text> : null}
                </Text>
                <Text style={styles.points}>
                  {formatNumber(item.points)} {t('ranking.points')}
                </Text>
              </View>
            </Pressable>
            {item.isMe ? null : (
              <FollowButton
                compact
                following={item.isFollowing}
                busy={busy === item.id}
                onPress={() => toggle(item)}
              />
            )}
          </View>
        )}
        ItemSeparatorComponent={() => <View style={styles.separator} />}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { gap: spacing.md },
  loader: { marginVertical: spacing.sm },
  muted: { fontSize: 13, color: colors.ink2, textAlign: 'center', marginTop: spacing.xl },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: spacing.md,
    gap: spacing.md,
  },
  user: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, flex: 1 },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.accBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  initials: { fontSize: 13, fontWeight: '700', color: colors.acc },
  userText: { flex: 1 },
  username: { fontSize: 15, fontWeight: '600', color: colors.ink },
  me: { color: colors.acc, fontWeight: '400' },
  points: { fontSize: 12, color: colors.ink3, marginTop: 2 },
  separator: { height: 1, backgroundColor: colors.bd },
});
