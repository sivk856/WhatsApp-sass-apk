import React, { createContext, useContext, useState, useEffect, useCallback, ReactNode } from 'react';
import { Tenant, User } from '../types';
import { api, setApiToken, setUnauthorizedHandler } from '../lib/api';

interface AuthStatus {
  needsBootstrap: boolean;
  envPasscodeConfigured: boolean;
  userCount: number;
}

interface AuthContextType {
  currentUser: User | null;
  currentTenant: Tenant | null;
  authStatus: AuthStatus | null;
  loading: boolean;
  isImpersonating: boolean;
  refreshAuthStatus: () => Promise<void>;
  bootstrapAdmin: (payload: { name: string; email: string; password: string; businessName: string }) => Promise<void>;
  registerWorkspace: (payload: { name: string; email: string; password: string; businessName: string }) => Promise<void>;
  login: (payload: { email: string; password: string }) => Promise<void>;
  logout: () => Promise<void>;
  applyImpersonation: (payload: { token: string; user: User; tenant: Tenant; isImpersonating: boolean }) => void;
  stopImpersonation: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [currentTenant, setCurrentTenant] = useState<Tenant | null>(null);
  const [isImpersonating, setIsImpersonating] = useState(false);
  const [authStatus, setAuthStatus] = useState<AuthStatus | null>(null);
  const [loading, setLoading] = useState(true);

  const clearSession = useCallback(() => {
    setApiToken(null);
    setCurrentUser(null);
    setCurrentTenant(null);
    setIsImpersonating(false);
  }, []);

  const refreshAuthStatus = useCallback(async () => {
    try {
      const res = await api.get<AuthStatus>('/auth/status');
      setAuthStatus(res.data);
    } catch {
      setAuthStatus({ needsBootstrap: false, envPasscodeConfigured: false, userCount: 0 });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(clearSession);
    refreshAuthStatus();
    return () => setUnauthorizedHandler(null);
  }, [clearSession, refreshAuthStatus]);

  const applySession = (data: { token: string; user: User; tenant: Tenant; isImpersonating?: boolean }) => {
    setApiToken(data.token);
    setCurrentUser(data.user);
    setCurrentTenant(data.tenant);
    setIsImpersonating(Boolean(data.isImpersonating));
  };

  const bootstrapAdmin = async (payload: { name: string; email: string; password: string; businessName: string }) => {
    const res = await api.post('/auth/bootstrap', payload);
    applySession(res.data);
    setAuthStatus({ needsBootstrap: false, envPasscodeConfigured: false, userCount: 1 });
  };

  const registerWorkspace = async (payload: { name: string; email: string; password: string; businessName: string }) => {
    const res = await api.post('/auth/register', payload);
    applySession(res.data);
  };

  const login = async (payload: { email: string; password: string }) => {
    const res = await api.post('/auth/login', payload);
    applySession(res.data);
  };

  const logout = async () => {
    try {
      await api.post('/auth/logout');
    } catch {
      // Ignore network errors during logout
    }
    clearSession();
    await refreshAuthStatus();
  };

  const applyImpersonation = (data: { token: string; user: User; tenant: Tenant; isImpersonating: boolean }) => {
    applySession(data);
  };

  const stopImpersonation = async () => {
    const res = await api.post('/auth/stop-impersonation');
    applySession(res.data);
  };

  return (
    <AuthContext.Provider
      value={{
        currentUser,
        currentTenant,
        authStatus,
        loading,
        isImpersonating,
        refreshAuthStatus,
        bootstrapAdmin,
        registerWorkspace,
        login,
        logout,
        applyImpersonation,
        stopImpersonation,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
