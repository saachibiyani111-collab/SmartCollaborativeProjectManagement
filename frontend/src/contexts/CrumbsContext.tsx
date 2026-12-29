/** Lets the page that is open tell the top bar which breadcrumb to show. */
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

export interface Crumb {
  label: string;
  to?: string;
}

const CrumbsContext = createContext<{ crumbs: Crumb[]; setCrumbs: (crumbs: Crumb[]) => void }>({ crumbs: [], setCrumbs: () => undefined });

export function CrumbsProvider({ children }: { children: ReactNode }) {
  const [crumbs, setCrumbs] = useState<Crumb[]>([]);
  const value = useMemo(() => ({ crumbs, setCrumbs }), [crumbs]);
  return <CrumbsContext.Provider value={value}>{children}</CrumbsContext.Provider>;
}

export const useCrumbs = () => useContext(CrumbsContext).crumbs;

export function useRegisterCrumbs(crumbs: Crumb[] | undefined) {
  const { setCrumbs } = useContext(CrumbsContext);
  const key = JSON.stringify(crumbs ?? []);
  useEffect(() => {
    setCrumbs(JSON.parse(key) as Crumb[]);
    return () => setCrumbs([]);
  }, [key, setCrumbs]);
}
