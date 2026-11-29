/** Strings da Sprint 3 — palpite ao vivo por WebSocket (RF51), em português e inglês. */
export const aoVivoStrings = {
  'pt-BR': {
    live: {
      realtime: 'Tempo real',
      realtimeHint: 'Conectado ao canal ao vivo',
      fallback: 'Canal ao vivo indisponível · atualizando a cada consulta',
      reconnect: 'Reconectar',
      pickTitle: 'Quem marca o próximo gol?',
      pickHint: 'Palpite ao vivo, sem pontos: vale para ver o que a galera acha agora.',
      none: 'Ninguém mais',
      votes: { one: '1 voto', other: '{{count}} votos' },
      yourPick: 'Seu palpite',
      notLive: 'O palpite ao vivo abre quando a partida começa.',
      failed: 'Não foi possível registrar o palpite ao vivo',
    },
  },
  en: {
    live: {
      realtime: 'Real time',
      realtimeHint: 'Connected to the live channel',
      fallback: 'Live channel unavailable · refreshing by polling',
      reconnect: 'Reconnect',
      pickTitle: 'Who scores next?',
      pickHint: 'Live pick, no points: see what everyone thinks right now.',
      none: 'Nobody else',
      votes: { one: '1 vote', other: '{{count}} votes' },
      yourPick: 'Your pick',
      notLive: 'Live picks open when the match starts.',
      failed: 'Could not save the live pick',
    },
  },
} as const;
