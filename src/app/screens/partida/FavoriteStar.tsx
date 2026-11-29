import { useEffect, useState } from 'react';
import { Pressable } from 'react-native';

import { useI18n } from '../../../core/i18n';
import { colors } from '../../../core/theme';
import { Icon } from '../../../core/ui';
import { notificationRepository } from '../../../infrastructure/repositories/notificationRepository';
import { useSession } from '../../../modules/auth/SessionContext';
import {
  isFavoriteCached,
  setFavorite,
  subscribeFavorites,
} from '../../../modules/notifications/favoritesStore';

/**
 * Estrela de favorito do detalhe da partida (RF38). Mostra a cópia local na
 * hora, confirma com o servidor e muda otimista ao toque.
 */
export function FavoriteStar({ matchId }: { matchId: string }) {
  const { t } = useI18n();
  const { user } = useSession();
  const [favorite, setFav] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!user || !matchId) return undefined;
    let cancelled = false;
    isFavoriteCached(user.id, matchId).then((value) => !cancelled && setFav(value));
    notificationRepository
      .favoriteStatus(matchId)
      .then((status) => !cancelled && setFav(status.favorite))
      .catch(() => undefined);
    const unsubscribe = subscribeFavorites(() =>
      isFavoriteCached(user.id, matchId).then((value) => !cancelled && setFav(value)),
    );
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [user, matchId]);

  const toggle = async () => {
    if (!user || busy) return;
    const next = !favorite;
    setFav(next);
    setBusy(true);
    try {
      await setFavorite(user.id, matchId, next);
    } catch {
      setFav(!next);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Pressable
      onPress={toggle}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityState={{ selected: favorite }}
      accessibilityLabel={
        favorite ? t('notifications.favorites.remove') : t('notifications.favorites.add')
      }
    >
      <Icon
        name="star"
        size={22}
        color={favorite ? colors.warn : colors.ink2}
        fill={favorite ? colors.warn : 'none'}
      />
    </Pressable>
  );
}
