import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

import {
  countActive,
  EMPTY_FILTER,
  persistable,
  restore,
  type MatchFilter,
} from './domain/filtroPartidas';

export { countActive, EMPTY_FILTER } from './domain/filtroPartidas';
export type { MatchFilter, MatchOrder, MatchStatusFilter } from './domain/filtroPartidas';

/**
 * Filtro da lista de partidas (RF16), compartilhado entre a Home e a tela
 * de filtros.
 *
 * Vive num contexto, e não nos parâmetros de navegação, porque a Home está
 * dentro do navegador de abas e a tela de filtros é um modal da pilha: devolver
 * o resultado por parâmetro atravessaria dois navegadores. Com o contexto, a
 * Home simplesmente reage à mudança.
 *
 * Desde a Sprint 3 a escolha persiste no aparelho (sem as datas, que
 * envelheceriam): quem só acompanha uma liga não precisa refazer o filtro.
 */
const STORAGE_KEY = 'statspalpite.matchFilter';

type FilterContextValue = {
  filter: MatchFilter;
  applyFilter: (filter: MatchFilter) => void;
  clearFilter: () => void;
  activeCount: number;
};

const FilterContext = createContext<FilterContextValue | null>(null);

export function MatchFilterProvider({ children }: { children: ReactNode }) {
  const [filter, setFilter] = useState<MatchFilter>(EMPTY_FILTER);

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY)
      .then((raw) => {
        if (raw) setFilter(restore(JSON.parse(raw)));
      })
      .catch(() => undefined);
  }, []);

  const applyFilter = useCallback((next: MatchFilter) => {
    setFilter(next);
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(persistable(next))).catch(() => undefined);
  }, []);

  const clearFilter = useCallback(() => {
    setFilter(EMPTY_FILTER);
    AsyncStorage.removeItem(STORAGE_KEY).catch(() => undefined);
  }, []);

  const value = useMemo(
    () => ({ filter, applyFilter, clearFilter, activeCount: countActive(filter) }),
    [filter, applyFilter, clearFilter],
  );

  return <FilterContext.Provider value={value}>{children}</FilterContext.Provider>;
}

export function useMatchFilter(): FilterContextValue {
  const context = useContext(FilterContext);
  if (!context) throw new Error('useMatchFilter precisa estar dentro de MatchFilterProvider');
  return context;
}
