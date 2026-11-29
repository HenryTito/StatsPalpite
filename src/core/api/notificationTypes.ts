/** Tipos do Motor 6 — notificações e alertas (Sprint 3). */

export type NotificationType =
  'kickoff' | 'reminder' | 'score' | 'schedule' | 'probability' | 'team_match' | 'test';

/** Tipos que a pessoa liga e desliga nas preferências. */
export type ConfigurableNotificationType = Exclude<NotificationType, 'test'>;

export const CONFIGURABLE_NOTIFICATION_TYPES: ConfigurableNotificationType[] = [
  'kickoff',
  'reminder',
  'score',
  'schedule',
  'probability',
  'team_match',
];

export type AppNotification = {
  id: string;
  type: NotificationType;
  title: string;
  body: string;
  matchId: string | null;
  data: Record<string, unknown>;
  delivery: 'sent' | 'suppressed' | 'no_device' | 'failed';
  read: boolean;
  createdAt: string;
};

export type NotificationList = { notifications: AppNotification[]; unreadCount: number };

export type NotificationPreferences = {
  types: Record<ConfigurableNotificationType, boolean>;
  sounds: Record<ConfigurableNotificationType, boolean>;
  dndUntil: string | null;
  dndActive: boolean;
};

export type DndDuration = '1h' | '1d' | '1w' | 'off';

export type FavoriteMatch = {
  matchId: string;
  removed: boolean;
  updatedAt: string;
  match: {
    id: string;
    kickoffAt: string;
    status: string;
    score: { home: number | null; away: number | null };
    league: string | null;
    homeTeam: string | null;
    awayTeam: string | null;
    homeCrest: string | null;
    awayCrest: string | null;
  } | null;
};

export type FavoriteList = { favorites: FavoriteMatch[]; syncedAt: string };

export type WatchedTeam = {
  id: string;
  name: string;
  shortName: string | null;
  crestUrl: string | null;
};
