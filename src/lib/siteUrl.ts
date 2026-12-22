import type { NextRequest } from "next/server";

export function getSiteBaseUrl(request: NextRequest): string {
  const configured = process.env.NEXT_PUBLIC_BASE_URL;
  if (configured) return configured.replace(/\/+$/, "");

  const allowedHosts = (process.env.ALLOWED_HOSTS ?? "")
    .split(",")
    .map((h) => h.trim().toLowerCase())
    .filter(Boolean);

  const trustProxy = process.env.TRUST_PROXY_HEADERS === "true";
  const forwardedHost = trustProxy ? request.headers.get("x-forwarded-host") : null;
  const host = forwardedHost ?? request.headers.get("host");
  const hostSyntax = /^[a-z0-9]([a-z0-9.-]*[a-z0-9])?(:\d{1,5})?$/i;

  if (host && hostSyntax.test(host) && !/^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(host)) {
    const bare = host.replace(/:\d+$/, "").toLowerCase();
    if (allowedHosts.includes(bare)) {
      const proto = trustProxy ? (request.headers.get("x-forwarded-proto") ?? "https") : "https";
      return proto + "://" + host;
    }
  }

  if (process.env.NODE_ENV === "production") {
    return "https://musetter.hikamers.app";
  }

  return new URL(request.url).origin;
}
