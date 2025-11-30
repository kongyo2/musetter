"use client";

import { createContext, useContext, useState, useEffect, useCallback, ReactNode, useRef } from "react";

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

// トークンの有効期限をチェック（JWTのペイロードから）
function isTokenExpired(token: string): boolean {
  try {
    const payload = JSON.parse(atob(token.split(".")[1]));
    const exp = payload.exp * 1000; // ミリ秒に変換
    return Date.now() >= exp - 60000; // 1分前に期限切れとみなす
  } catch {
    return true;
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const refreshingRef = useRef(false);

  const refreshAccessToken = useCallback(async (): Promise<string | null> => {
    if (refreshingRef.current) {
      // 既にリフレッシュ中の場合は待機
      await new Promise((resolve) => setTimeout(resolve, 100));
      return accessToken;
    }

    refreshingRef.current = true;
    try {
      const res = await fetch("/api/auth/refresh", {
        method: "POST",
        credentials: "include",
      });

      if (res.ok) {
        const data = await res.json();
        setAccessToken(data.accessToken);
        localStorage.setItem("accessToken", data.accessToken);
        return data.accessToken;
      } else {
        // リフレッシュ失敗 - アクセストークンのみクリア（ログアウトはしない）
        // localStorageのユーザー情報は保持して、UIは表示し続ける
        setAccessToken(null);
        localStorage.removeItem("accessToken");
        console.log("Token refresh failed, but keeping user session");
        return null;
      }
    } catch (error) {
      console.error("Token refresh error:", error);
      return null;
    } finally {
      refreshingRef.current = false;
    }
  }, [accessToken]);

  const refreshUser = useCallback(async () => {
    const userId = localStorage.getItem("userId");
    const storedToken = localStorage.getItem("accessToken");
    
    if (!userId) {
      setUser(null);
      setIsLoading(false);
      return;
    }

    // まずlocalStorageのデータで即座にユーザー状態を設定（UIブロックを防ぐ）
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

    // トークンがあれば設定、なければリフレッシュを試みる（バックグラウンド）
    // CSRFトークンがない場合もリフレッシュを試みる
    const csrfToken = document.cookie
      .split("; ")
      .find((row) => row.startsWith("csrfToken="))
      ?.split("=")[1];
    
    if (storedToken && !isTokenExpired(storedToken) && csrfToken) {
      setAccessToken(storedToken);
    } else {
      // トークンがないか期限切れ、またはCSRFトークンがない場合はリフレッシュを試みる
      refreshAccessToken().catch(() => {});
    }

    // バックグラウンドでAPIから最新情報を取得（遅延実行でメインスレッドをブロックしない）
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
          // localStorageも更新（プロフィールリンクで使用）
          localStorage.setItem("username", data.username);
          localStorage.setItem("displayName", data.display_name || data.username);
          if (data.avatar_url) {
            localStorage.setItem("avatarUrl", data.avatar_url);
            sessionStorage.setItem("user_avatar", data.avatar_url);
          }
        } else if (res.status === 404) {
          // ユーザーが見つからない場合のみログアウト
          localStorage.removeItem("userId");
          localStorage.removeItem("username");
          localStorage.removeItem("displayName");
          localStorage.removeItem("accessToken");
          setUser(null);
          setAccessToken(null);
        }
      } catch {
        // ネットワークエラー時はlocalStorageのデータで継続（既に設定済み）
      }
    }, 100);
  }, [refreshAccessToken]);

  useEffect(() => {
    refreshUser();
  }, [refreshUser]);

  // トークンの自動リフレッシュ（14分ごと）
  useEffect(() => {
    if (!accessToken) return;

    const interval = setInterval(async () => {
      if (accessToken && isTokenExpired(accessToken)) {
        await refreshAccessToken();
      }
    }, 14 * 60 * 1000); // 14分

    return () => clearInterval(interval);
  }, [accessToken, refreshAccessToken]);

  const login = useCallback((userId: number, username: string, displayName: string, token?: string) => {
    localStorage.setItem("userId", userId.toString());
    localStorage.setItem("username", username);
    localStorage.setItem("displayName", displayName);
    if (token) {
      localStorage.setItem("accessToken", token);
      setAccessToken(token);
    }
    setUser({ id: userId, username, displayName, avatarUrl: null });
    
    // アカウントを保存済みリストに追加
    try {
      const accounts = JSON.parse(localStorage.getItem('savedAccounts') || '[]');
      const existingIndex = accounts.findIndex((acc: { userId: string }) => acc.userId === userId.toString());
      const accountData = {
        userId: userId.toString(),
        username,
        displayName,
        avatarUrl: null,
        accessToken: token,
      };
      if (existingIndex >= 0) {
        accounts[existingIndex] = accountData;
      } else {
        accounts.push(accountData);
      }
      localStorage.setItem('savedAccounts', JSON.stringify(accounts));
    } catch {}
    
    // CSRFトークンがない場合はリフレッシュを試みる（Cookieを設定するため）
    const csrfToken = document.cookie
      .split("; ")
      .find((row) => row.startsWith("csrfToken="))
      ?.split("=")[1];
    if (!csrfToken) {
      refreshAccessToken().catch(() => {});
    }
    
    refreshUser();
  }, [refreshUser, refreshAccessToken]);

  const logout = useCallback(async () => {
    try {
      await fetch("/api/auth/logout", {
        method: "POST",
        credentials: "include",
      });
    } catch {
      // エラーでもローカルはクリア
    }
    localStorage.removeItem("userId");
    localStorage.removeItem("username");
    localStorage.removeItem("displayName");
    localStorage.removeItem("accessToken");
    setUser(null);
    setAccessToken(null);
  }, []);

  const logoutAll = useCallback(async () => {
    try {
      await fetch("/api/auth/logout", {
        method: "DELETE",
        credentials: "include",
      });
    } catch {
      // エラーでもローカルはクリア
    }
    localStorage.removeItem("userId");
    localStorage.removeItem("username");
    localStorage.removeItem("displayName");
    localStorage.removeItem("accessToken");
    setUser(null);
    setAccessToken(null);
  }, []);

  const updateUser = useCallback((updates: Partial<User>) => {
    setUser((prev) => (prev ? { ...prev, ...updates } : null));
  }, []);

  const getAuthHeaders = useCallback((): Record<string, string> => {
    const headers: Record<string, string> = {};
    
    // アクセストークンを設定
    const token = accessToken || localStorage.getItem("accessToken");
    if (token) {
      headers["Authorization"] = `Bearer ${token}`;
    }
    
    // CSRFトークンをCookieから取得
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
