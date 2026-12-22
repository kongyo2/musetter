import type { NextRequest } from "next/server";

export const getSiteBaseUrl = (r: NextRequest) => {
  const site = process.env.NEXT_PUBLIC_BASE_URL,
    forwarded = (k: string) =>
      process.env.TRUST_PROXY_HEADERS === "true" ? r.headers.get("x-forwarded-" + k) : null,
    host = forwarded("host") ?? r.headers.get("host") ?? "";
  if (site) return site.replace(/\/+$/, "");
  if (
    /^[a-z0-9]([a-z0-9.-]*[a-z0-9])?(:\d{1,5})?$/i.test(host) &&
    !/^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(host) &&
    (process.env.ALLOWED_HOSTS ?? "")
      .split(",")
      .some((h) => h.trim().toLowerCase() === host.replace(/:\d+$/, "").toLowerCase())
  )
    return (forwarded("proto") ?? "https") + "://" + host;
  return process.env.NODE_ENV === "production"
    ? "https://musetter.hikamers.app"
    : new URL(r.url).origin;
};
