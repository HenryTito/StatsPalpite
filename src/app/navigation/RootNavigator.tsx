import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { DarkTheme, NavigationContainer, type Theme } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { ActivityIndicator, View } from 'react-native';

import { TabBar } from './TabBar';
import { lazyScreen } from './lazy';
import { navigationRef } from './navigationRef';
import type { RootStackParamList, TabParamList } from './types';
import { colors } from '../../core/theme';
import { useSession } from '../../modules/auth/SessionContext';
import { PushBridge } from '../../modules/notifications/PushBridge';
// Telas do caminho crítico: entram direto no arranque.
import { HomeScreen } from '../screens/HomeScreen';
import { LoginScreen } from '../screens/LoginScreen';

/**
 * Telas fora do caminho crítico (RNF01). O require só acontece quando o
 * usuário navega para elas.
 */
const CadastroScreen = lazyScreen(() =>
  import('../screens/CadastroScreen').then((m) => ({ default: m.CadastroScreen })),
);
const MeusPalpitesScreen = lazyScreen(() =>
  import('../screens/MeusPalpitesScreen').then((m) => ({ default: m.MeusPalpitesScreen })),
);
const RankingScreen = lazyScreen(() =>
  import('../screens/RankingScreen').then((m) => ({ default: m.RankingScreen })),
);
const PerfilScreen = lazyScreen(() =>
  import('../screens/PerfilScreen').then((m) => ({ default: m.PerfilScreen })),
);
const DetalhePartidaScreen = lazyScreen(() =>
  import('../screens/DetalhePartidaScreen').then((m) => ({ default: m.DetalhePartidaScreen })),
);
const CompararTimesScreen = lazyScreen(() =>
  import('../screens/CompararTimesScreen').then((m) => ({ default: m.CompararTimesScreen })),
);
const PartidaAoVivoScreen = lazyScreen(() =>
  import('../screens/PartidaAoVivoScreen').then((m) => ({ default: m.PartidaAoVivoScreen })),
);
const OfflineScreen = lazyScreen(() =>
  import('../screens/OfflineScreen').then((m) => ({ default: m.OfflineScreen })),
);
const PainelAdminScreen = lazyScreen(() =>
  import('../screens/PainelAdminScreen').then((m) => ({ default: m.PainelAdminScreen })),
);
const FiltrosScreen = lazyScreen(() =>
  import('../screens/FiltrosScreen').then((m) => ({ default: m.FiltrosScreen })),
);
const RegistrarPalpiteScreen = lazyScreen(() =>
  import('../screens/RegistrarPalpiteScreen').then((m) => ({ default: m.RegistrarPalpiteScreen })),
);
const BuscaScreen = lazyScreen(() =>
  import('../screens/BuscaScreen').then((m) => ({ default: m.BuscaScreen })),
);
const MapaEstadiosScreen = lazyScreen(() =>
  import('../screens/MapaEstadiosScreen').then((m) => ({ default: m.MapaEstadiosScreen })),
);
const ResumoDiarioScreen = lazyScreen(() =>
  import('../screens/ResumoDiarioScreen').then((m) => ({ default: m.ResumoDiarioScreen })),
);
const BoletimRodadaScreen = lazyScreen(() =>
  import('../screens/BoletimRodadaScreen').then((m) => ({ default: m.BoletimRodadaScreen })),
);

// Sprint 3 — offline/gamificação
const ConquistasScreen = lazyScreen(() =>
  import('../screens/ConquistasScreen').then((m) => ({ default: m.ConquistasScreen })),
);
const PraticaScreen = lazyScreen(() =>
  import('../screens/PraticaScreen').then((m) => ({ default: m.PraticaScreen })),
);

// Sprint 2
const FeedScreen = lazyScreen(() =>
  import('../screens/FeedScreen').then((m) => ({ default: m.FeedScreen })),
);
const PalpiteMultiploScreen = lazyScreen(() =>
  import('../screens/PalpiteMultiploScreen').then((m) => ({ default: m.PalpiteMultiploScreen })),
);
const ReplayPalpiteScreen = lazyScreen(() =>
  import('../screens/ReplayPalpiteScreen').then((m) => ({ default: m.ReplayPalpiteScreen })),
);
const EstatisticasScreen = lazyScreen(() =>
  import('../screens/EstatisticasScreen').then((m) => ({ default: m.EstatisticasScreen })),
);
// Sprint 3 — complementares
const GruposScreen = lazyScreen(() =>
  import('../screens/grupos/GruposScreen').then((m) => ({ default: m.GruposScreen })),
);
const GrupoScreen = lazyScreen(() =>
  import('../screens/grupos/GrupoScreen').then((m) => ({ default: m.GrupoScreen })),
);
const HistoricoRankingScreen = lazyScreen(() =>
  import('../screens/HistoricoRankingScreen').then((m) => ({
    default: m.HistoricoRankingScreen,
  })),
);
const BuscarUsuariosScreen = lazyScreen(() =>
  import('../screens/BuscarUsuariosScreen').then((m) => ({ default: m.BuscarUsuariosScreen })),
);
const PerfilUsuarioScreen = lazyScreen(() =>
  import('../screens/PerfilUsuarioScreen').then((m) => ({ default: m.PerfilUsuarioScreen })),
);

// Sprint 3 — notificações
const NotificacoesScreen = lazyScreen(() =>
  import('../screens/NotificacoesScreen').then((m) => ({ default: m.NotificacoesScreen })),
);
const PreferenciasNotificacoesScreen = lazyScreen(() =>
  import('../screens/PreferenciasNotificacoesScreen').then((m) => ({
    default: m.PreferenciasNotificacoesScreen,
  })),
);
const FavoritosScreen = lazyScreen(() =>
  import('../screens/FavoritosScreen').then((m) => ({ default: m.FavoritosScreen })),
);

const Stack = createNativeStackNavigator<RootStackParamList>();
const Tab = createBottomTabNavigator<TabParamList>();

const navigationTheme: Theme = {
  ...DarkTheme,
  colors: {
    ...DarkTheme.colors,
    primary: colors.acc,
    background: colors.bg,
    card: colors.sur,
    text: colors.ink,
    border: colors.bd,
  },
};

function TabsNavigator() {
  return (
    <Tab.Navigator screenOptions={{ headerShown: false }} tabBar={(props) => <TabBar {...props} />}>
      <Tab.Screen name="Home" component={HomeScreen} />
      <Tab.Screen name="MeusPalpites" component={MeusPalpitesScreen} />
      <Tab.Screen name="Ranking" component={RankingScreen} />
      <Tab.Screen name="Comunidade" component={FeedScreen} />
      <Tab.Screen name="Perfil" component={PerfilScreen} />
    </Tab.Navigator>
  );
}

export function RootNavigator() {
  const { user, restoring } = useSession();

  // Enquanto a sessão guardada é validada, não decidimos entre login e abas:
  // mostrar o login para quem já está logado seria um piscar indevido.
  if (restoring) {
    return (
      <View
        style={{
          flex: 1,
          backgroundColor: colors.sur,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <ActivityIndicator color={colors.acc} />
      </View>
    );
  }

  return (
    <NavigationContainer theme={navigationTheme} ref={navigationRef}>
      {/* Sprint 3 — notificações: registra o push e trata o toque numa notificação. */}
      <PushBridge />
      <Stack.Navigator
        screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.sur } }}
      >
        {user ? (
          <Stack.Group>
            <Stack.Screen name="Tabs" component={TabsNavigator} />
            <Stack.Screen name="DetalhePartida" component={DetalhePartidaScreen} />
            <Stack.Screen name="CompararTimes" component={CompararTimesScreen} />
            <Stack.Screen name="PartidaAoVivo" component={PartidaAoVivoScreen} />
            <Stack.Screen name="Offline" component={OfflineScreen} />
            <Stack.Screen name="PainelAdmin" component={PainelAdminScreen} />
            <Stack.Screen name="Busca" component={BuscaScreen} />
            <Stack.Screen name="MapaEstadios" component={MapaEstadiosScreen} />
            <Stack.Screen name="ReplayPalpite" component={ReplayPalpiteScreen} />
            <Stack.Screen name="Estatisticas" component={EstatisticasScreen} />
            <Stack.Screen name="HistoricoRanking" component={HistoricoRankingScreen} />
            <Stack.Screen name="BuscarUsuarios" component={BuscarUsuariosScreen} />
            <Stack.Screen name="PerfilUsuario" component={PerfilUsuarioScreen} />
            {/* Sprint 3 — notificações */}
            <Stack.Screen name="Notificacoes" component={NotificacoesScreen} />
            <Stack.Screen
              name="PreferenciasNotificacoes"
              component={PreferenciasNotificacoesScreen}
            />
            <Stack.Screen name="Favoritos" component={FavoritosScreen} />
            {/* Sprint 3 — offline/gamificação */}
            <Stack.Screen name="Conquistas" component={ConquistasScreen} />
            <Stack.Screen name="Pratica" component={PraticaScreen} />
            {/* Sprint 3 — complementares */}
            <Stack.Screen name="Grupos" component={GruposScreen} />
            <Stack.Screen name="Grupo" component={GrupoScreen} />
            <Stack.Group screenOptions={{ presentation: 'modal' }}>
              <Stack.Screen name="Filtros" component={FiltrosScreen} />
              <Stack.Screen name="RegistrarPalpite" component={RegistrarPalpiteScreen} />
              <Stack.Screen name="PalpiteMultiplo" component={PalpiteMultiploScreen} />
              <Stack.Screen name="ResumoDiario" component={ResumoDiarioScreen} />
              <Stack.Screen name="BoletimRodada" component={BoletimRodadaScreen} />
            </Stack.Group>
          </Stack.Group>
        ) : (
          <Stack.Group>
            <Stack.Screen name="Login" component={LoginScreen} />
            <Stack.Screen name="Cadastro" component={CadastroScreen} />
          </Stack.Group>
        )}
      </Stack.Navigator>
    </NavigationContainer>
  );
}
