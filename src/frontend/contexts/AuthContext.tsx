import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { NotificationItem, User } from '../../shared/types.ts';
import { apiRequest, setAuthToken } from '../services/api.ts';
import { useToast } from './ToastContext.tsx';

interface AuthContextValue {
  user: User | null;
  loading: boolean;
  notifications: NotificationItem[];
  unreadCount: number;
  lastRealtimeTick: number;
  login: (
    email: string,
    password: string,
    options?: { portal?: 'CLIENTE' | 'GESTAO' | 'DEMO'; teamToken?: string }
  ) => Promise<User>;
  register: (payload: {
    name: string;
    email: string;
    password: string;
    confirmPassword: string;
    userType: 'CLIENTE_INTERNO' | 'CLIENTE_EXTERNO';
    cpf?: string;
    department?: string;
    phone?: string;
  }) => Promise<User>;
  changeInitialPassword: (
    temporaryPassword: string,
    newPassword: string,
    confirmPassword: string
  ) => Promise<User>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
  refreshNotifications: () => Promise<void>;
  markNotificationRead: (id: number) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(false);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [lastRealtimeTick, setLastRealtimeTick] = useState(0);
  const wsRef = useRef<WebSocket | null>(null);
  const { showToast } = useToast();

  const refreshNotifications = useCallback(async () => {
    try {
      const list = await apiRequest<NotificationItem[]>('/notifications');
      setNotifications(list);
    } catch {
      // Ignore if unauthenticated or password reset required
    }
  }, []);

  const connectWs = useCallback(
    (token: string) => {
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${proto}//${window.location.host}/ws?token=${encodeURIComponent(token)}`);
      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(ev.data) as {
            type: string;
            payload?: { publicOrderNumber?: number; status?: string; name?: string };
          };
          if (msg.type !== 'connected') {
            setLastRealtimeTick((n) => n + 1);
            void refreshNotifications();
          }
          if (msg.type === 'order:updated' && msg.payload?.status === 'PRONTO_PARA_RETIRADA') {
            showToast(
              `Pedido #${msg.payload.publicOrderNumber} pronto!`,
              'success',
              'Dirija-se ao balcão para retirada.'
            );
          } else if (msg.type === 'inventory:alert' && msg.payload?.name) {
            showToast(`Alerta de estoque: ${msg.payload.name}`, 'warning');
          }
        } catch {
          // Ignore malformed ws message
        }
      };
      wsRef.current = ws;
    },
    [refreshNotifications, showToast]
  );

  useEffect(() => {
    return () => {
      wsRef.current?.close();
    };
  }, []);

  const login = useCallback(
    async (
      email: string,
      password: string,
      options?: { portal?: 'CLIENTE' | 'GESTAO' | 'DEMO'; teamToken?: string }
    ) => {
      setLoading(true);
      try {
        const endpoint = options?.portal === 'GESTAO' ? '/auth/team-login' : '/auth/login';
        const res = await apiRequest<{ user: User; token: string }>(endpoint, {
          method: 'POST',
          body: JSON.stringify({
            email,
            password,
            portal: options?.portal ?? 'CLIENTE',
            teamToken: options?.teamToken,
          }),
        });
        setAuthToken(res.token);
        setUser(res.user);
        connectWs(res.token);
        if (!res.user.mustChangePassword) {
          void refreshNotifications();
        }
        return res.user;
      } finally {
        setLoading(false);
      }
    },
    [connectWs, refreshNotifications]
  );

  const register = useCallback(
    async (payload: {
      name: string;
      email: string;
      password: string;
      confirmPassword: string;
      userType: 'CLIENTE_INTERNO' | 'CLIENTE_EXTERNO';
      cpf?: string;
      department?: string;
      phone?: string;
    }) => {
      setLoading(true);
      try {
        const res = await apiRequest<{ user: User; token: string }>('/auth/register', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        setAuthToken(res.token);
        setUser(res.user);
        connectWs(res.token);
        return res.user;
      } finally {
        setLoading(false);
      }
    },
    [connectWs]
  );

  const changeInitialPassword = useCallback(
    async (temporaryPassword: string, newPassword: string, confirmPassword: string) => {
      setLoading(true);
      try {
        const updated = await apiRequest<User>('/auth/change-initial-password', {
          method: 'POST',
          body: JSON.stringify({ temporaryPassword, newPassword, confirmPassword }),
        });
        setUser(updated);
        void refreshNotifications();
        return updated;
      } finally {
        setLoading(false);
      }
    },
    [refreshNotifications]
  );

  const logout = useCallback(async () => {
    try {
      await apiRequest('/auth/logout', { method: 'POST' });
    } catch {
      // Ignore network errors on logout
    }
    wsRef.current?.close();
    wsRef.current = null;
    setAuthToken(null);
    setUser(null);
    setNotifications([]);
  }, []);

  const refreshUser = useCallback(async () => {
    const me = await apiRequest<User>('/auth/me');
    setUser(me);
  }, []);

  const markNotificationRead = useCallback(async (id: number) => {
    await apiRequest(`/notifications/${id}/read`, { method: 'PATCH' });
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, isRead: true } : n)));
  }, []);

  const unreadCount = notifications.filter((n) => !n.isRead).length;

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        notifications,
        unreadCount,
        lastRealtimeTick,
        login,
        register,
        changeInitialPassword,
        logout,
        refreshUser,
        refreshNotifications,
        markNotificationRead,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth deve ser usado dentro de AuthProvider');
  return ctx;
}
