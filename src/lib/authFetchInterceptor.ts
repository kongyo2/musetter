import { authHeaders } from "./apiAuth";

export const AUTH_TOKEN_REFRESHED_EVENT = "auth:token-refreshed";
type Refreshed = { token?: string; status?: number };
let send: typeof fetch | undefined,
  pending: Promise<Refreshed> | null = null;

const refresh = async (): Promise<Refreshed> => {
  try {
    const res = await send!("/api/auth/refresh", { method: "POST", credentials: "include" }),
      token = res.ok ? (await res.json())?.accessToken : undefined;
    if (token) {
      try {
        localStorage.accessToken = token;
      } catch {}
      window.dispatchEvent(new CustomEvent(AUTH_TOKEN_REFRESHED_EVENT, { detail: token }));
    }
    return { token, status: res.status };
  } catch {
    return {};
  }
};
export const refreshSessionTokens = () =>
  (pending ??= (async () => {
    const first = await refresh();
    if (first.status !== 401) return first;
    await new Promise((r) => setTimeout(r, 300));
    return refresh();
  })().finally(() => {
    setTimeout(() => {
      pending = null;
    }, 0);
  }));
export const installAuthFetchInterceptor = () => {
  if (send) return;
  const raw = (send = window.fetch.bind(window));
  window.fetch = async (input, init) => {
    const url = (input as Request).url ?? String(input),
      res = await raw(input, init);
    if (
      res.status !== 401 ||
      !url.includes("/api/") ||
      /\/api\/auth\/(refresh|login|signin|logout|signup|verify-password)/.test(url) ||
      !(await refreshSessionTokens()).token
    )
      return res;
    const headers = new Headers(init?.headers);
    for (const [k, v] of Object.entries(authHeaders())) headers.set(k, v);
    return raw(input, { ...init, headers }).catch(() => res);
  };
};
