export const getCsrfToken = () => document.cookie.match(/(?:^|; )csrfToken=([^=;]*)/)?.[1];
export const bearer = (): Record<string, string> =>
  localStorage.accessToken ? { Authorization: "Bearer " + localStorage.accessToken } : {};
export const authHeaders = (headers: Record<string, string> = {}, token?: string | null) => {
  try {
    token ||= localStorage.accessToken;
    const csrf = getCsrfToken();
    if (token) headers.Authorization = "Bearer " + token;
    if (csrf) headers["X-CSRF-Token"] = csrf;
  } catch {}
  return headers;
};
export const jsonHeaders = () => authHeaders({ "Content-Type": "application/json" });
export const getJson = (url: string, init?: RequestInit) =>
  fetch(url, init).then((r) => (r.ok ? r.json() : null));
export const send = (
  url: string,
  body: unknown,
  method = "POST",
  headers: Record<string, string> = { "Content-Type": "application/json" },
) => fetch(url, { method, headers, body: JSON.stringify(body) });
