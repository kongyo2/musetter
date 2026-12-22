"use client";

export interface ViewAccount {
  userId: string;
  username: string;
  displayName: string;
}

export function clearSavedAccounts(): void {
  try {
    localStorage.removeItem("savedAccounts");
  } catch {}
}

export function clearLocalAccount(): void {
  try {
    localStorage.removeItem("userId");
    localStorage.removeItem("username");
    localStorage.removeItem("displayName");
    localStorage.removeItem("accessToken");
    localStorage.removeItem("avatarUrl");
    localStorage.removeItem("savedAccounts");
    sessionStorage.removeItem("user_avatar");
    sessionStorage.removeItem("notif_count");
  } catch {}
}

export function storeViewAccount(account: ViewAccount): void {
  try {
    localStorage.setItem("userId", account.userId);
    localStorage.setItem("username", account.username);
    localStorage.setItem("displayName", account.displayName);
    localStorage.removeItem("accessToken");
    localStorage.removeItem("savedAccounts");
  } catch {}
}

export async function reconcileViewAccount(): Promise<ViewAccount | null | undefined> {
  clearSavedAccounts();
  let res: Response;
  try {
    res = await fetch("/api/ai/session", { credentials: "same-origin" });
  } catch {
    return undefined;
  }
  if (res.status === 401) {
    let hasAccessToken = false;
    try {
      hasAccessToken = !!localStorage.getItem("accessToken");
    } catch {}
    if (!hasAccessToken) clearLocalAccount();
    return null;
  }
  if (!res.ok) return undefined;
  try {
    const data = await res.json();
    if (!data?.user?.userId || !data?.user?.username) return undefined;
    const account: ViewAccount = {
      userId: String(data.user.userId),
      username: String(data.user.username),
      displayName: String(data.user.displayName || data.user.username),
    };
    storeViewAccount(account);
    return account;
  } catch {
    return undefined;
  }
}

export interface KeptViewAccount extends ViewAccount {
  avatarUrl: string | null;
  active: boolean;
}

export async function fetchKeptViewAccounts(): Promise<KeptViewAccount[]> {
  try {
    const res = await fetch("/api/ai/session", { credentials: "same-origin" });
    if (!res.ok) return [];
    const data = await res.json();
    if (!Array.isArray(data?.accounts)) return [];
    return data.accounts
      .filter((a: { userId?: unknown; username?: unknown }) => a?.userId && a?.username)
      .map(
        (a: {
          userId: unknown;
          username: unknown;
          displayName?: unknown;
          avatarUrl?: unknown;
          active?: unknown;
        }) => ({
          userId: String(a.userId),
          username: String(a.username),
          displayName: String(a.displayName || a.username),
          avatarUrl: a.avatarUrl ? String(a.avatarUrl) : null,
          active: a.active === true,
        }),
      );
  } catch {
    return [];
  }
}

export function clearViewCaches(): void {
  try {
    sessionStorage.removeItem("user_avatar");
    sessionStorage.removeItem("notif_count");
    sessionStorage.removeItem("trends_cache");
    sessionStorage.removeItem("recommended_users_cache");
    sessionStorage.removeItem("wallet_cache");
  } catch {}
}

export async function switchViewAccount(userId: string): Promise<boolean> {
  try {
    const res = await fetch("/api/ai/session", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId: Number(userId) }),
    });
    if (!res.ok) return false;
    const data = await res.json().catch(() => ({}));
    if (data?.user?.userId && data?.user?.username) {
      storeViewAccount({
        userId: String(data.user.userId),
        username: String(data.user.username),
        displayName: String(data.user.displayName || data.user.username),
      });
    }
    clearViewCaches();
    window.location.reload();
    return true;
  } catch {
    return false;
  }
}
