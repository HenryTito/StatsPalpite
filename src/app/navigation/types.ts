import type { NavigatorScreenParams } from '@react-navigation/native';

/** Abas persistentes da barra inferior. */
export type TabParamList = {
  Home: undefined;
  MeusPalpites: undefined;
  Ranking: undefined;
  Comunidade: undefined;
  Perfil: undefined;
};

/** Pilha raiz: autenticacao, abas e telas empilhadas/modais. */
export type RootStackParamList = {
  Login: undefined;
  Cadastro: undefined;
  Tabs: NavigatorScreenParams<TabParamList>;
  Filtros: undefined;
  DetalhePartida: { partidaId?: string } | undefined;
  RegistrarPalpite: { partidaId?: string } | undefined;
  CompararTimes: { mandante?: string; visitante?: string } | undefined;
  PartidaAoVivo: { partidaId?: string } | undefined;
  Offline: undefined;
  PainelAdmin: undefined;
  Busca: undefined;
  MapaEstadios: undefined;
  ResumoDiario: undefined;
  BoletimRodada: undefined;
  /* Sprint 2 */
  PalpiteMultiplo: undefined;
  ReplayPalpite: { palpiteId: string };
  Estatisticas: undefined;
  HistoricoRanking: undefined;
  BuscarUsuarios: undefined;
  PerfilUsuario: { usuarioId: string };
  // Sprint 3 — notificações
  Notificacoes: undefined;
  PreferenciasNotificacoes: undefined;
  Favoritos: undefined;
  // Sprint 3 — offline/gamificação
  Conquistas: undefined;
  Pratica: undefined;
  // Sprint 3 — complementares
  Grupos: undefined;
  Grupo: { grupoId: string };
  /* Sprint 3 — admin/personalização */
  LigasAcompanhadas: undefined;
  Onboarding: undefined;
  AdminRecurso: { resource: string; label: string };
  AdminRegistro: { resource: string; label: string; id?: string };
  AdminCorrecao: { matchId: string; title: string };
};

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace ReactNavigation {
    interface RootParamList extends RootStackParamList {}
  }
}
