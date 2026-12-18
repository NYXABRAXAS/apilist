import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { api, getToken, setToken, setUnauthorizedHandler, getUserName, setUserName } from './api';
import type { User } from './types';

interface AuthCtx {
  user: User | null;
  loading: boolean;
  /** false = open portal (no login); everyone has full access */
  authRequired: boolean;
  displayName: string;
  setDisplayName: (n: string) => void;
  login: (u: string, p: string) => Promise<void>;
  logout: () => void;
  refresh: () => Promise<void>;
}

const Ctx = createContext<AuthCtx>(null as any);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [authRequired, setAuthRequired] = useState(false);
  const [displayName, setName] = useState(getUserName());

  const logout = useCallback(() => { setToken(null); setUser(null); }, []);

  const refresh = useCallback(async () => {
    try {
      const cfg = await api<{ authRequired: boolean }>('/auth/config');
      setAuthRequired(cfg.authRequired);
      if (cfg.authRequired && !getToken()) { setUser(null); return; }
      setUser((await api<{ user: User }>('/auth/me')).user);
    } catch {
      setToken(null);
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { setUnauthorizedHandler(logout); refresh(); }, [logout, refresh]);

  const login = async (username: string, password: string) => {
    const r = await api<{ token: string; user: User }>('/auth/login', { body: { username, password } });
    setToken(r.token);
    setUser(r.user);
  };

  const setDisplayName = (n: string) => {
    setUserName(n);
    setName(n.trim());
    if (!authRequired) refresh();
  };

  return <Ctx.Provider value={{ user, loading, authRequired, displayName, setDisplayName, login, logout, refresh }}>{children}</Ctx.Provider>;
}

export const useAuth = () => useContext(Ctx);

export const perms = (u: User | null) => ({
  importExport: !!u && ['ADMIN', 'PROJECT_MANAGER'].includes(u.role),
  manageUsers: u?.role === 'ADMIN',
  createDelete: u?.role === 'ADMIN',
  settings: u?.role === 'ADMIN',
  sync: !!u && ['ADMIN', 'PROJECT_MANAGER'].includes(u.role),
  canEditAny: !!u && u.role !== 'VIEWER',
});
