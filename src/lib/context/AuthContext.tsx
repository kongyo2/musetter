"use client";

import { createContext, useContext, useState, useEffect, useCallback, ReactNode } from "react";

import {
  installAuthFetchInterceptor,
  refreshSessionTokens,
  AUTH_TOKEN_REFRESHED_EVENT,
} from "@/lib/authFetchInterceptor";
import { detachDevicePushSubscription } from "@/lib/pushClient";
import { clearSavedAccounts, reconcileViewAccount } from "@/lib/viewAccount";

interface User {
  id: number;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  email?: string;
}

interface AuthContextType {
  user: User | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  accessToken: string | null;
  login: (userId: number, username: string, displayName: string, token?: string) => void;
  logout: () => Promise<void>;
  logoutAll: () => Promise<void>;
  updateUser: (updates: Partial<User>) => void;
  refreshUser: () => Promise<void>;
  refreshAccessToken: () => Promise<string | null>;
  getAuthHeaders: () => Record<string, string>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

function isTokenExpired(token: string): boolean {
  try {
    const payload = JSON.parse(atob(token.split(".")[1]));
    const exp = payload.exp * 1000;
    return Date.now() >= exp - 60000;
  } catch {
    return true;
  }
}

async function clearClientCaches(): Promise<void> {
  if (typeof window === "undefined" || !("caches" in window)) return;
  try {
    const names = await caches.keys();
    await Promise.all(names.map((name) => caches.delete(name)));
  } catch {}
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [accessToken, setAccessToken] = useState<string | null>(null);

  useEffect(() => {
    installAuthFetchInterceptor();
    const handleRefreshed = (event: Event) => {
      const token = (event as CustomEvent<string>).detail;
      if (token) setAccessToken(token);
    };
    window.addEventListener(AUTH_TOKEN_REFRESHED_EVENT, handleRefreshed);
    return () => window.removeEventListener(AUTH_TOKEN_REFRESHED_EVENT, handleRefreshed);
  }, []);

  const refreshAccessToken = useCallback(async (): Promise<string | null> => {
    const result = await refreshSessionTokens();

    if (result.ok && result.accessToken) {
      setAccessToken(result.accessToken);
      return result.accessToken;
    }

    if (result.status === 401) {
      const viewAccount = await reconcileViewAccount().catch(() => undefined);
      if (viewAccount) {
        setAccessToken(null);
        setUser({
          id: parseInt(viewAccount.userId),
          username: viewAccount.username,
          displayName: viewAccount.displayName,
          avatarUrl: null,
        });
        return null;
      }
      setAccessToken(null);
      setUser(null);
      await clearClientCaches();
      localStorage.removeItem("accessToken");
      localStorage.removeItem("userId");
      localStorage.removeItem("username");
      localStorage.removeItem("displayName");
      localStorage.removeItem("avatarUrl");
      console.log("Session expired (401). Signed out locally.");
      return null;
    }

    setAccessToken(null);
    localStorage.removeItem("accessToken");
    console.log("Token refresh failed transiently, keeping user session");
    return null;
  }, []);
  const refreshUser = useCallback(async () => {
    const userId = localStorage.getItem("userId");
    const storedToken = localStorage.getItem("accessToken");

    if (!userId) {
      setUser(null);
      setIsLoading(false);
      return;
    }

    const username = localStorage.getItem("username") || "";
    const displayName = localStorage.getItem("displayName") || username;
    const avatarUrl = localStorage.getItem("avatarUrl");
    if (username) {
      setUser({
        id: parseInt(userId),
        username,
        displayName,
        avatarUrl: avatarUrl || null,
      });
    }
    setIsLoading(false);

    reconcileViewAccount()
      .then((account) => {
        if (account === null && !localStorage.getItem("accessToken")) {
          setUser(null);
          setAccessToken(null);
        } else if (account && account.userId !== userId) {
          setUser({
            id: parseInt(account.userId),
            username: account.username,
            displayName: account.displayName,
            avatarUrl: null,
          });
        }
      })
      .catch(() => {});

    const csrfToken = document.cookie
      .split("; ")
      .find((row) => row.startsWith("csrfToken="))
      ?.split("=")[1];

    if (storedToken && !isTokenExpired(storedToken) && csrfToken) {
      setAccessToken(storedToken);
    } else if (storedToken || csrfToken) {
      refreshAccessToken().catch(() => {});
    }

    setTimeout(async () => {
      try {
        const res = await fetch(`/api/users/${userId}`);
        if (res.ok) {
          const data = await res.json();
          setUser({
            id: data.id,
            username: data.username,
            displayName: data.display_name,
            avatarUrl: data.avatar_url,
            email: data.email,
          });
          localStorage.setItem("username", data.username);
          localStorage.setItem("displayName", data.display_name || data.username);
          if (data.avatar_url) {
            localStorage.setItem("avatarUrl", data.avatar_url);
            sessionStorage.setItem("user_avatar", data.avatar_url);
          }
        } else if (res.status === 404) {
          localStorage.removeItem("userId");
          localStorage.removeItem("username");
          localStorage.removeItem("displayName");
          localStorage.removeItem("accessToken");
          clearSavedAccounts();
          setUser(null);
          setAccessToken(null);
        }
      } catch {}
    }, 100);
  }, [refreshAccessToken]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    refreshUser();
  }, [refreshUser]);

  useEffect(() => {
    if (!accessToken) return;

    const interval = setInterval(
      async () => {
        if (accessToken && isTokenExpired(accessToken)) {
          await refreshAccessToken();
        }
      },
      14 * 60 * 1000,
    );

    return () => clearInterval(interval);
  }, [accessToken, refreshAccessToken]);

  const login = useCallback(
    (userId: number, username: string, displayName: string, token?: string) => {
      localStorage.setItem("userId", userId.toString());
      localStorage.setItem("username", username);
      localStorage.setItem("displayName", displayName);
      if (token) {
        localStorage.setItem("accessToken", token);
        setAccessToken(token);
      }
      setUser({ id: userId, username, displayName, avatarUrl: null });

      clearSavedAccounts();

      const csrfToken = document.cookie
        .split("; ")
        .find((row) => row.startsWith("csrfToken="))
        ?.split("=")[1];
      if (!csrfToken) {
        refreshAccessToken().catch(() => {});
      }

      refreshUser();
    },
    [refreshUser, refreshAccessToken],
  );

  const buildLogoutHeaders = useCallback((): Record<string, string> => {
    const headers: Record<string, string> = {};
    const token = localStorage.getItem("accessToken");
    if (token) headers["Authorization"] = `Bearer ${token}`;
    const csrfToken = document.cookie
      .split("; ")
      .find((row) => row.startsWith("csrfToken="))
      ?.split("=")[1];
    if (csrfToken) headers["X-CSRF-Token"] = csrfToken;
    return headers;
  }, []);

  const logout = useCallback(async () => {
    await detachDevicePushSubscription();
    try {
      await fetch("/api/auth/logout", {
        method: "POST",
        credentials: "include",
        headers: buildLogoutHeaders(),
      });
    } catch {}
    await clearClientCaches();
    localStorage.removeItem("userId");
    localStorage.removeItem("username");
    localStorage.removeItem("displayName");
    localStorage.removeItem("accessToken");
    clearSavedAccounts();
    setUser(null);
    setAccessToken(null);
  }, [buildLogoutHeaders]);

  const logoutAll = useCallback(async () => {
    await detachDevicePushSubscription();
    try {
      await fetch("/api/auth/logout", {
        method: "DELETE",
        credentials: "include",
        headers: buildLogoutHeaders(),
      });
    } catch {}
    await clearClientCaches();
    localStorage.removeItem("userId");
    localStorage.removeItem("username");
    localStorage.removeItem("displayName");
    localStorage.removeItem("accessToken");
    clearSavedAccounts();
    setUser(null);
    setAccessToken(null);
  }, [buildLogoutHeaders]);

  const updateUser = useCallback((updates: Partial<User>) => {
    setUser((prev) => (prev ? { ...prev, ...updates } : null));
  }, []);

  const getAuthHeaders = useCallback((): Record<string, string> => {
    const headers: Record<string, string> = {};

    const token = accessToken || localStorage.getItem("accessToken");
    if (token) {
      headers["Authorization"] = `Bearer ${token}`;
    }

    const csrfToken = document.cookie
      .split("; ")
      .find((row) => row.startsWith("csrfToken="))
      ?.split("=")[1];
    if (csrfToken) {
      headers["X-CSRF-Token"] = csrfToken;
    }

    return headers;
  }, [accessToken]);

  return (
    <AuthContext.Provider
      value={{
        user,
        isLoading,
        isAuthenticated: !!user,
        accessToken,
        login,
        logout,
        logoutAll,
        updateUser,
        refreshUser,
        refreshAccessToken,
        getAuthHeaders,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}
