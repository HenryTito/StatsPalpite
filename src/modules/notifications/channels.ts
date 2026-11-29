/**
 * Canais Android dos alertas (RF78). No Android 8+, o som pertence ao canal,
 * não à notificação: cada tipo de evento tem um canal com som e vibração
 * próprios. O backend escolhe o canal pelo tipo (notificationRules.CHANNELS)
 * e usa o canal silencioso quando a pessoa desligou o som daquele tipo.
 *
 * Os arquivos .wav ficam em assets/sounds e entram no APK pelo plugin
 * expo-notifications (app.json). O Android não deixa mudar o som de um canal
 * depois de criado; trocar um som exige um id de canal novo.
 */

export type AlertChannel = {
  id: 'apito' | 'gol' | 'lembrete' | 'alerta' | 'silencioso';
  name: string;
  sound: string | null;
  vibrationPattern: number[] | null;
  importance: 'HIGH' | 'DEFAULT' | 'LOW';
};

export const ALERT_CHANNELS: AlertChannel[] = [
  {
    id: 'apito',
    name: 'Início de partida',
    sound: 'apito.wav',
    vibrationPattern: [0, 300, 120, 500],
    importance: 'HIGH',
  },
  {
    id: 'gol',
    name: 'Gols e placar',
    sound: 'gol.wav',
    vibrationPattern: [0, 150, 80, 150, 80, 400],
    importance: 'HIGH',
  },
  {
    id: 'lembrete',
    name: 'Lembretes e times observados',
    sound: 'lembrete.wav',
    vibrationPattern: [0, 200],
    importance: 'DEFAULT',
  },
  {
    id: 'alerta',
    name: 'Mudança de horário e de probabilidade',
    sound: 'alerta.wav',
    vibrationPattern: [0, 100, 70, 100, 70, 100],
    importance: 'HIGH',
  },
  { id: 'silencioso', name: 'Sem som', sound: null, vibrationPattern: null, importance: 'LOW' },
];

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function setupAlertChannels(Notifications: any): Promise<void> {
  for (const channel of ALERT_CHANNELS) {
    await Notifications.setNotificationChannelAsync(channel.id, {
      name: channel.name,
      importance: Notifications.AndroidImportance[channel.importance],
      sound: channel.sound,
      vibrationPattern: channel.vibrationPattern,
      enableVibrate: channel.vibrationPattern !== null,
    });
  }
}
