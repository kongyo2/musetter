import { authHeaders } from "./apiAuth";

export const AUTH_TOKEN_REFRESHED_EVENT = "auth:token-refreshed";

let installed = false;
let refreshInFlight: Promise<RefreshResult> | null = null;
let originalFetch: typeof window.fetch | null = null;

export interface RefreshResult {
  ok: boolean;
  accessToken?: string;
  status?: number;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function requestRefresh(): Promise<RefreshResult> {
  const doFetch = originalFetch ?? (typeof window !== "undefined" ? window.fetch.bind(window) : null);
  if (!doFetch) return { ok: false };
  try {
    const res = await doFetch("/api/auth/refresh", {
      method: "POST",
      credentials: "include",
    });
    if (!res.ok) return { ok: false, status: res.status };
    const data = (await res.json()) as { accessToken?: string };
    if (!data?.accessToken) return { ok: false, status: res.status };
    try {
      localStorage.setItem("accessToken", data.accessToken);
    } catch {
    }
    window.dispatchEvent(new CustomEvent(AUTH_TOKEN_REFRESHED_EVENT, { detail: data.accessToken }));
    return { ok: true, accessToken: data.accessToken, status: res.status };
  } catch {
    return { ok: false };
  }
}

export function refreshSessionTokens(): Promise<RefreshResult> {
  if (refreshInFlight) return refreshInFlight;
  const run = async (): Promise<RefreshResult> => {
    const first = await requestRefresh();
    if (first.ok || first.status !== 401) return first;
    await delay(300);
    return await requestRefresh();
  };
  refreshInFlight = run().finally(() => {
    setTimeout(() => {
      refreshInFlight = null;
    }, 0);
  });
  return refreshInFlight;
}

export function installAuthFetchInterceptor(): void {
  if (installed || typeof window === "undefined") return;
  installed = true;

  originalFetch = window.fetch.bind(window);

  window.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url =
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.toString()
          : input.url;

    const response = await originalFetch!(input, init);

    const isAuthEndpoint = /\/api\/auth\/(refresh|login|login-key|signin|logout|signup|verify-password)/.test(url);
    if (response.status !== 401 || !url.includes("/api/") || isAuthEndpoint) {
      return response;
    }

    const refreshed = await refreshSessionTokens();
    if (!refreshed.ok) return response;

    const headers = new Headers(init?.headers || undefined);
    const fresh = authHeaders();
    if (fresh["Authorization"]) headers.set("Authorization", fresh["Authorization"]);
    if (fresh["X-CSRF-Token"]) headers.set("X-CSRF-Token", fresh["X-CSRF-Token"]);

    try {
      return await originalFetch!(input, { ...init, headers });
    } catch {
      return response;
    }
  };
}
