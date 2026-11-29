import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import {
  DarkTheme,
  DefaultTheme,
  NavigationContainer,
  useNavigation,
  useNavigationContainerRef,
  type Theme,
} from '@react-navigation/native';
import {
  createNativeStackNavigator,
  type NativeStackNavigationProp,
} from '@react-navigation/native-stack';
import { useEffect } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { TabBar } from './TabBar';
import { lazyScreen } from './lazy';
import type { RootStackParamList, TabParamList } from './types';
import { colors, currentColorScheme } from '../../core/theme';
import { useSession } from '../../modules/auth/SessionContext';
import { hasSeenOnboarding } from '../../modules/onboarding/onboarding';
import {
  onNavigationStateChange,
  startScreenTimeReporter,
} from '../../modules/telemetry/screenTimeReporter';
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

// Sprint 3 — admin/personalização
const LigasAcompanhadasScreen = lazyScreen(() =>
  import('../screens/LigasAcompanhadasScreen').then((m) => ({
    default: m.LigasAcompanhadasScreen,
  })),
);
const OnboardingScreen = lazyScreen(() =>
  import('../screens/OnboardingScreen').then((m) => ({ default: m.OnboardingScreen })),
);
const AdminRecursoScreen = lazyScreen(() =>
  import('../screens/AdminRecursoScreen').then((m) => ({ default: m.AdminRecursoScreen })),
);
const AdminRegistroScreen = lazyScreen(() =>
  import('../screens/AdminRegistroScreen').then((m) => ({ default: m.AdminRegistroScreen })),
);
const AdminCorrecaoScreen = lazyScreen(() =>
  import('../screens/AdminCorrecaoScreen').then((m) => ({ default: m.AdminCorrecaoScreen })),
);

const Stack = createNativeStackNavigator<RootStackParamList>();
const Tab = createBottomTabNavigator<TabParamList>();

// Avaliado depois de o Bootstrap aplicar a paleta (RF26).
const baseTheme = currentColorScheme() === 'light' ? DefaultTheme : DarkTheme;
const navigationTheme: Theme = {
  ...baseTheme,
  dark: currentColorScheme() !== 'light',
  colors: {
    ...baseTheme.colors,
    primary: colors.acc,
    background: colors.bg,
    card: colors.sur,
    text: colors.ink,
    border: colors.bd,
  },
};

function TabsNavigator() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();

  // RF33: o tutorial abre uma vez, na primeira entrada depois do login.
  useEffect(() => {
    let ativo = true;
    hasSeenOnboarding().then((visto) => {
      if (ativo && !visto) navigation.navigate('Onboarding');
    });
    return () => {
      ativo = false;
    };
  }, [navigation]);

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
  const navigationRef = useNavigationContainerRef<RootStackParamList>();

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
    <NavigationContainer
      ref={navigationRef}
      theme={navigationTheme}
      // RF64: tempo por tela, anônimo, a partir das mudanças de rota.
      onReady={() => {
        startScreenTimeReporter();
        onNavigationStateChange(navigationRef.getRootState());
      }}
      onStateChange={onNavigationStateChange}
    >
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
            {/* Sprint 3 — admin/personalização */}
            <Stack.Screen name="LigasAcompanhadas" component={LigasAcompanhadasScreen} />
            <Stack.Screen name="AdminRecurso" component={AdminRecursoScreen} />
            <Stack.Screen name="AdminCorrecao" component={AdminCorrecaoScreen} />
            <Stack.Group screenOptions={{ presentation: 'modal' }}>
              <Stack.Screen name="Filtros" component={FiltrosScreen} />
              <Stack.Screen name="RegistrarPalpite" component={RegistrarPalpiteScreen} />
              <Stack.Screen name="PalpiteMultiplo" component={PalpiteMultiploScreen} />
              <Stack.Screen name="ResumoDiario" component={ResumoDiarioScreen} />
              <Stack.Screen name="BoletimRodada" component={BoletimRodadaScreen} />
              {/* Sprint 3 — admin/personalização */}
              <Stack.Screen name="AdminRegistro" component={AdminRegistroScreen} />
              <Stack.Screen
                name="Onboarding"
                component={OnboardingScreen}
                options={{ presentation: 'fullScreenModal', gestureEnabled: false }}
              />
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
