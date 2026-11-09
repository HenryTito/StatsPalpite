/**
 * Strings da Sprint 2 desta área, em português e inglês (RF75).
 * Ficam num arquivo próprio para cada área crescer sem disputar o mesmo
 * arquivo; translations.ts junta todas.
 */
export const rankingStrings = {
  'pt-BR': {
    ranking: {
      changeInDays: {
        one: '1 posição em {{days}} dias',
        other: '{{count}} posições em {{days}} dias',
      },
      toLeader: '+{{points}} para passar o líder',
      leader: 'Você é o líder',
      history: 'Histórico de posições',
      stats: 'Estatísticas',
      you: 'você',
      changes: {
        title: 'Histórico de posições',
        empty: 'Sua posição ainda não mudou com nenhuma apuração',
        positions: '{{from}}º → {{to}}º',
        points: '{{from}} → {{to}} pts',
        up: 'Subiu {{count}}',
        down: 'Caiu {{count}}',
        same: 'Manteve a posição',
      },
    },
    profileLinks: {
      stats: 'Minhas estatísticas',
      findPeople: 'Buscar pessoas',
      history: 'Histórico de posições',
      stadiums: 'Mapa de estádios',
    },
  },
  en: {
    ranking: {
      changeInDays: {
        one: '1 position in {{days}} days',
        other: '{{count}} positions in {{days}} days',
      },
      toLeader: '+{{points}} to pass the leader',
      leader: 'You are the leader',
      history: 'Position history',
      stats: 'Statistics',
      you: 'you',
      changes: {
        title: 'Position history',
        empty: 'Your position has not changed after any settlement yet',
        positions: '#{{from}} → #{{to}}',
        points: '{{from}} → {{to}} pts',
        up: 'Up {{count}}',
        down: 'Down {{count}}',
        same: 'Held position',
      },
    },
    profileLinks: {
      stats: 'My statistics',
      findPeople: 'Find people',
      history: 'Position history',
      stadiums: 'Stadium map',
    },
  },
} as const;
