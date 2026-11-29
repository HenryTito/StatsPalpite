import NetInfo from '@react-native-community/netinfo';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { AppState } from 'react-native';

import { ConnectionBanner } from './ConnectionBanner';
import { actionStore, type StoredAction } from './actionStore';
import { backupIfDue, lastBackupAt as readLastBackup } from './backupService';
import { processQueue } from './domain/queue';
import { kv } from './localDb';
import { lastSyncKey, syncViewed } from './syncEngine';
import type { PredictionInput } from '../../core/api/types';
import { ScreenBannerContext } from '../../core/ui';
import { predictionRepository } from '../../infrastructure/repositories/apiRepositories';
import { useSession } from '../auth/SessionContext';

/**
 * Estado offline do app (RF32, RF52, RF21, RF67).
 *
 * - acompanha a conexão pelo NetInfo e desenha a faixa em toda tela;
 * - guarda ações feitas sem rede numa fila e as envia quando a rede volta;
 * - sincroniza o histórico de partidas e faz o backup diário.
 */

export const PREDICTION_ACTION = 'prediction.create';

type OfflineValue = {
  isOnline: boolean;
  pending: StoredAction[];
  failed: StoredAction[];
  flushing: boolean;
  lastSyncAt: string | null;
  lastBackupAt: string | null;
  /** RF52: guarda o palpite para enviar quando a rede voltar. */
  enqueuePrediction: (input: PredictionInput, label: string) => Promise<void>;
  flush: () => Promise<void>;
  syncNow: (options?: { force?: boolean }) => Promise<void>;
  refresh: () => Promise<void>;
  discard: (id: number) => Promise<void>;
  retry: (id: number) => Promise<void>;
};

const OfflineContext = createContext<OfflineValue | null>(null);

async function send(action: StoredAction) {
  if (action.type === PREDICTION_ACTION) {
    await predictionRepository.create(action.payload as PredictionInput);
    return;
  }
  throw Object.assign(new Error(`ação desconhecida: ${action.type}`), { status: 400 });
}

export function OfflineProvider({ children }: { children: ReactNode }) {
  const { user } = useSession();
  const userId = user?.id ?? null;
  const [isOnline, setOnline] = useState(true);
  const [pending, setPending] = useState<StoredAction[]>([]);
  const [failed, setFailed] = useState<StoredAction[]>([]);
  const [flushing, setFlushing] = useState(false);
  const [lastSyncAt, setLastSyncAt] = useState<string | null>(null);
  const [lastBackupAt, setLastBackupAt] = useState<string | null>(null);
  const flushingRef = useRef(false);

  const refresh = useCallback(async () => {
    if (!userId) {
      setPending([]);
      setFailed([]);
      return;
    }
    const all = await actionStore.list(userId);
    setPending(all.filter((action) => action.status === 'pending'));
    setFailed(all.filter((action) => action.status === 'failed'));
    setLastSyncAt(await kv.get(lastSyncKey(userId)));
    setLastBackupAt(await readLastBackup(userId));
  }, [userId]);

  const flush = useCallback(async () => {
    if (!userId || flushingRef.current) return;
    flushingRef.current = true;
    setFlushing(true);
    try {
      const actions = await actionStore.list(userId, 'pending');
      const outcomes = await processQueue(actions, (action) => send(action as StoredAction));
      for (const outcome of outcomes) {
        if (outcome.result === 'sent') await actionStore.remove(outcome.id);
        else if (outcome.result === 'dropped')
          await actionStore.markFailed(outcome.id, outcome.error);
        else await actionStore.markRetry(outcome.id, outcome.error);
      }
    } finally {
      flushingRef.current = false;
      setFlushing(false);
      await refresh();
    }
  }, [refresh, userId]);

  const syncNow = useCallback(
    async ({ force = false }: { force?: boolean } = {}) => {
      if (!userId) return;
      await syncViewed(userId, { force });
      await refresh();
    },
    [refresh, userId],
  );

  /** Tarefas de quando o app abre ou volta a ter rede: fila, sync e backup. */
  const housekeeping = useCallback(async () => {
    if (!userId) return;
    await flush().catch(() => undefined);
    await syncViewed(userId).catch(() => undefined);
    await backupIfDue(userId).catch(() => undefined);
    await refresh().catch(() => undefined);
  }, [flush, refresh, userId]);

  // RF32: conexão. Volta da rede dispara a fila e a sincronização.
  const wasOnline = useRef(true);
  useEffect(() => {
    const unsubscribe = NetInfo.addEventListener((state) => {
      const online = state.isConnected !== false && state.isInternetReachable !== false;
      setOnline(online);
      if (online && !wasOnline.current) housekeeping();
      wasOnline.current = online;
    });
    return unsubscribe;
  }, [housekeeping]);

  useEffect(() => {
    refresh().catch(() => undefined);
    housekeeping();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') housekeeping();
    });
    return () => subscription.remove();
  }, [housekeeping, refresh]);

  const enqueuePrediction = useCallback(
    async (input: PredictionInput, label: string) => {
      if (!userId) return;
      await actionStore.enqueue(userId, PREDICTION_ACTION, input, label);
      await refresh();
    },
    [refresh, userId],
  );

  const discard = useCallback(
    async (id: number) => {
      await actionStore.remove(id);
      await refresh();
    },
    [refresh],
  );

  const retry = useCallback(
    async (id: number) => {
      await actionStore.requeue(id);
      await flush();
    },
    [flush],
  );

  const value = useMemo<OfflineValue>(
    () => ({
      isOnline,
      pending,
      failed,
      flushing,
      lastSyncAt,
      lastBackupAt,
      enqueuePrediction,
      flush,
      syncNow,
      refresh,
      discard,
      retry,
    }),
    [
      isOnline,
      pending,
      failed,
      flushing,
      lastSyncAt,
      lastBackupAt,
      enqueuePrediction,
      flush,
      syncNow,
      refresh,
      discard,
      retry,
    ],
  );

  const banner =
    userId && (!isOnline || pending.length > 0) ? (
      <ConnectionBanner online={isOnline} pending={pending.length} flushing={flushing} />
    ) : null;

  return (
    <OfflineContext.Provider value={value}>
      <ScreenBannerContext.Provider value={banner}>{children}</ScreenBannerContext.Provider>
    </OfflineContext.Provider>
  );
}

export function useOffline(): OfflineValue {
  const value = useContext(OfflineContext);
  if (!value) throw new Error('useOffline precisa do OfflineProvider');
  return value;
}
