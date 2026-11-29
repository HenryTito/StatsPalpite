import { createNavigationContainerRef } from '@react-navigation/native';

import type { RootStackParamList } from './types';

/**
 * Referência do container, para navegar de fora de uma tela — por exemplo,
 * quando a pessoa toca numa notificação push (Sprint 3).
 */
export const navigationRef = createNavigationContainerRef<RootStackParamList>();
