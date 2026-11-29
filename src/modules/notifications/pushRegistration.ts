import { Platform } from 'react-native';

import { configureNotifications, isExpoGo, loadNotifications } from './matchNotifications';
import { notificationRepository } from '../../infrastructure/repositories/notificationRepository';

export type PushStatus = 'registered' | 'expo-go' | 'denied' | 'unavailable' | 'error';

let registeredToken: string | null = null;

/**
 * Registra este aparelho para receber push pelo FCM (B067).
 *
 * O token nativo do FCM (getDevicePushTokenAsync) só existe num APK com o
 * google-services.json — o development build. No Expo Go o push remoto do
 * Android não funciona desde o SDK 53: devolvemos 'expo-go' e os alertas
 * ficam na caixa de notificações do app.
 */
export async function registerForPush(): Promise<PushStatus> {
  if (isExpoGo) return 'expo-go';
  if (Platform.OS !== 'android') return 'unavailable';

  const allowed = await configureNotifications().catch(() => false);
  if (!allowed) return 'denied';

  const Notifications = loadNotifications();
  if (!Notifications) return 'unavailable';

  try {
    const { data } = await Notifications.getDevicePushTokenAsync();
    const token = typeof data === 'string' ? data : null;
    if (!token) return 'unavailable';
    await notificationRepository.registerDevice(token, 'fcm', Platform.OS);
    registeredToken = token;
    return 'registered';
  } catch {
    return 'error';
  }
}

/** Para de mandar push a este aparelho (ex.: antes de sair da conta). */
export async function unregisterPush(): Promise<void> {
  if (!registeredToken) return;
  const token = registeredToken;
  registeredToken = null;
  await notificationRepository.unregisterDevice(token).catch(() => undefined);
}

export function currentPushToken(): string | null {
  return registeredToken;
}

/**
 * Toque numa notificação (com o app aberto, em segundo plano ou fechado):
 * chama `onOpen` com o id da partida, quando houver.
 */
export function listenNotificationTaps(onOpen: (matchId: string | null) => void): () => void {
  const Notifications = loadNotifications();
  if (!Notifications) return () => undefined;

  const handle = (response: {
    notification?: { request?: { content?: { data?: Record<string, unknown> } } };
  }) => {
    const matchId = response?.notification?.request?.content?.data?.matchId;
    onOpen(typeof matchId === 'string' ? matchId : null);
  };

  // App aberto por um toque enquanto estava fechado.
  Notifications.getLastNotificationResponseAsync?.()
    .then((response: unknown) => response && handle(response as Parameters<typeof handle>[0]))
    .catch(() => undefined);

  const subscription = Notifications.addNotificationResponseReceivedListener(handle);
  return () => subscription.remove();
}
