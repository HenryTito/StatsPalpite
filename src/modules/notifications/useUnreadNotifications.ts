import { useFocusEffect } from '@react-navigation/native';
import { useCallback, useState } from 'react';

import { notificationRepository } from '../../infrastructure/repositories/notificationRepository';

/** Quantas notificações não lidas a pessoa tem; recarrega quando a tela ganha foco. */
export function useUnreadNotifications(): number {
  const [count, setCount] = useState(0);
  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      notificationRepository
        .list({ unread: true })
        .then((response) => !cancelled && setCount(response.unreadCount))
        .catch(() => undefined);
      return () => {
        cancelled = true;
      };
    }, []),
  );
  return count;
}
