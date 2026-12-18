import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { api, getToken, setToken, setUnauthorizedHandler } from './api';
import type { User } from './types';

interface AuthCtx {
  user: User | null;
  loading: boolean;
  login: (u: string, p: string) => Promise<void>;
  logout: () => void;
  refresh: () => Promise<void>;
}

const Ctx = createContext<AuthCtx>(null as any);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  const logout = useCallback(() => { setToken(null); setUser(null); }, []);

  const refresh = useCallback(async () => {
    if (!getToken()) { setLoading(false); return; }
    try { setUser((await api<{ user: User }>('/auth/me')).user); } catch { setToken(null); setUser(null); } finally { setLoading(false); }
  }, []);

  useEffect(() => { setUnauthorizedHandler(logout); refresh(); }, [logout, refresh]);

  const login = async (username: string, password: string) => {
    const r = await api<{ token: string; user: User }>('/auth/login', { body: { username, password } });
    setToken(r.token);
    setUser(r.user);
  };

  return <Ctx.Provider value={{ user, loading, login, logout, refresh }}>{children}</Ctx.Provider>;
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
