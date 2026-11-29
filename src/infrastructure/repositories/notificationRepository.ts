import { api } from '../../core/api/client';
import type {
  AppNotification,
  ConfigurableNotificationType,
  DndDuration,
  FavoriteList,
  NotificationList,
  NotificationPreferences,
  WatchedTeam,
} from '../../core/api/notificationTypes';

const auth = { authenticated: true } as const;

type Flags = Partial<Record<ConfigurableNotificationType, boolean>>;

/** Motor 6: notificações, favoritos e times observados (Sprint 3). */
export const notificationRepository = {
  /** B067 */
  registerDevice: (token: string, provider: 'fcm' | 'expo' = 'fcm', platform = 'android') =>
    api.post<{ id: string }>('/devices', { token, provider, platform }, auth),
  unregisterDevice: (token: string) =>
    api.deleteWithBody<{ removed: boolean }>('/devices', { token }, auth),

  list: (query: { unread?: boolean; before?: string } = {}) =>
    api.get<NotificationList>('/notifications', {
      ...auth,
      query: { unread: query.unread ? 'true' : undefined, before: query.before },
    }),
  markRead: (id: string) => api.post<AppNotification>(`/notifications/${id}/read`, undefined, auth),
  markAllRead: () => api.post<{ updated: number }>('/notifications/read-all', undefined, auth),
  sendTest: () => api.post<AppNotification>('/notifications/test', undefined, auth),

  /** RF20, RF78, RF82 */
  preferences: () => api.get<NotificationPreferences>('/notifications/preferences', auth),
  updatePreferences: (changes: { types?: Flags; sounds?: Flags }) =>
    api.patch<NotificationPreferences>('/notifications/preferences', changes, auth),
  setDoNotDisturb: (duration: DndDuration) =>
    api.post<NotificationPreferences>('/notifications/dnd', { duration }, auth),

  /** RF38 */
  favorites: (since?: string) =>
    api.get<FavoriteList>('/favorites/matches', { ...auth, query: { since } }),
  favoriteStatus: (matchId: string) =>
    api.get<{ matchId: string; favorite: boolean }>(`/favorites/matches/${matchId}`, auth),
  addFavorite: (matchId: string) =>
    api.post<{ favorite: boolean }>(`/favorites/matches/${matchId}`, undefined, auth),
  removeFavorite: (matchId: string) =>
    api.delete<{ favorite: boolean }>(`/favorites/matches/${matchId}`, auth),

  /** RF69 */
  watchedTeams: () => api.get<{ teams: WatchedTeam[] }>('/watchlist/teams', auth),
  watchTeam: (teamId: string) =>
    api.post<{ watching: boolean }>(`/watchlist/teams/${teamId}`, undefined, auth),
  unwatchTeam: (teamId: string) =>
    api.delete<{ watching: boolean }>(`/watchlist/teams/${teamId}`, auth),
};
