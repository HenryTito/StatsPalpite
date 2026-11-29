import { useEffect } from 'react';

import { listenNotificationTaps, registerForPush } from './pushRegistration';
import { navigationRef } from '../../app/navigation/navigationRef';
import { useSession } from '../auth/SessionContext';

/**
 * Liga o push à sessão (B067): registra o aparelho quando há usuário e leva
 * o toque numa notificação para a partida dela, ou para a caixa quando o
 * alerta não é de partida. Não desenha nada.
 */
export function PushBridge() {
  const { user } = useSession();

  useEffect(() => {
    if (!user) return undefined;
    registerForPush().catch(() => undefined);

    return listenNotificationTaps((matchId) => {
      if (!navigationRef.isReady()) return;
      if (matchId) navigationRef.navigate('DetalhePartida', { partidaId: matchId });
      else navigationRef.navigate('Notificacoes');
    });
  }, [user]);

  return null;
}
