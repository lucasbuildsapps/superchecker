import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { api, type ListSummary, type Meta, type User } from './api';
import { useI18n } from '../i18n';

interface AppState {
  meta: Meta | null;
  user: User | null;
  favourites: Set<number>;
  lists: ListSummary[];
  refreshUser: () => Promise<void>;
  refreshLists: () => Promise<void>;
  toggleFavourite: (id: number) => Promise<void>;
  updatePrefs: (p: Partial<User['prefs']>) => Promise<void>;
  toast: (msg: string) => void;
  toastMsg: string | null;
  retailerName: (id: string) => string;
}

const Ctx = createContext<AppState | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const { lang, setLang } = useI18n();
  const [meta, setMeta] = useState<Meta | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [favourites, setFavourites] = useState<Set<number>>(new Set());
  const [lists, setLists] = useState<ListSummary[]>([]);
  const [toastMsg, setToast] = useState<string | null>(null);

  const refreshUser = useCallback(async () => {
    const r = await api<{ user: User; favourites: number[] }>('/api/me');
    setUser(r.user);
    setFavourites(new Set(r.favourites));
  }, []);
  const refreshLists = useCallback(async () => setLists(await api<ListSummary[]>('/api/lists')), []);

  useEffect(() => {
    api<Meta>('/api/meta').then(setMeta).catch(() => undefined);
    refreshUser().then(refreshLists).catch(() => undefined);
  }, [refreshUser, refreshLists]);

  // Keep the server-side language preference in sync with the UI.
  useEffect(() => {
    if (user && user.lang !== lang) api('/api/me', { method: 'PATCH', json: { lang } }).catch(() => undefined);
  }, [lang, user]);
  useEffect(() => {
    if (user && !localStorage.getItem('mandje.lang') && (user.lang === 'nl' || user.lang === 'en')) setLang(user.lang);
  }, [user, setLang]);

  const toggleFavourite = async (id: number) => {
    const has = favourites.has(id);
    await api(`/api/favourites/${id}`, { method: has ? 'DELETE' : 'PUT' });
    const next = new Set(favourites);
    if (has) next.delete(id); else next.add(id);
    setFavourites(next);
  };
  const updatePrefs = async (p: Partial<User['prefs']>) => {
    const r = await api<{ user: User }>('/api/me', { method: 'PATCH', json: { prefs: p } });
    setUser(r.user);
  };
  const toast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((m) => (m === msg ? null : m)), 2600);
  };
  const retailerName = (id: string) => meta?.retailers.find((r) => r.id === id)?.name ?? id.toUpperCase();

  return (
    <Ctx.Provider value={{ meta, user, favourites, lists, refreshUser, refreshLists, toggleFavourite, updatePrefs, toast, toastMsg, retailerName }}>
      {children}
    </Ctx.Provider>
  );
}

export function useApp() {
  const c = useContext(Ctx);
  if (!c) throw new Error('AppProvider missing');
  return c;
}

export function useAsync<T>(fn: () => Promise<T>, deps: unknown[]) {
  const [state, setState] = useState<{ data: T | null; error: Error | null; loading: boolean }>({ data: null, error: null, loading: true });
  const [n, setN] = useState(0);
  useEffect(() => {
    let alive = true;
    setState((s) => ({ ...s, loading: true, error: null }));
    fn().then((data) => alive && setState({ data, error: null, loading: false })).catch((error) => alive && setState({ data: null, error, loading: false }));
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, n]);
  return { ...state, reload: () => setN((x) => x + 1), setData: (d: T) => setState((s) => ({ ...s, data: d })) };
}
