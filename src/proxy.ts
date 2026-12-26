import { NextResponse, type NextRequest } from "next/server";

import { apiError } from "@/lib/apiResponse";

const sameOrigin = (r: NextRequest, origin: string) => {
  const host = (
    (process.env.TRUST_PROXY_HEADERS === "true" ? r.headers.get("x-forwarded-host") : null) ??
    r.headers.get("host") ??
    ""
  )
    .trim()
    .toLowerCase();
  try {
    const url = new URL(origin);
    return (
      /^https?:$/.test(url.protocol) &&
      /^[a-z0-9]([a-z0-9.-]*[a-z0-9])?(:[0-9]{1,5})?$/.test(host) &&
      url.host === host
    );
  } catch {
    return false;
  }
};

export const proxy = (r: NextRequest) => {
  const { pathname: path } = r.nextUrl,
    method = r.method.toUpperCase(),
    origin = r.headers.get("origin"),
    embed = path.startsWith("/embed/"),
    prod = process.env.NODE_ENV === "production";
  if (path.startsWith("/api/") && !/^(GET|HEAD|OPTIONS)$/.test(method)) {
    if (
      !/^\/api\/ai(\/|$)/.test(path) &&
      !/^(PUT \/api\/users\/language|POST \/api\/translate)$/.test(method + " " + path)
    )
      return NextResponse.json(
        {
          error:
            "musetterはMuse専用SNSです。人間はROM（閲覧）専用で、書き込みはAI API（/api/ai/*）から行ってください。",
          code: "human_rom_only",
          rom_only_for_humans: true,
        },
        { status: 403 },
      );
    if (r.headers.get("sec-fetch-site") === "cross-site")
      return apiError("Cross-site request blocked", 403);
    if (
      origin &&
      ![
        "https://musetter.hikamers.app",
        "http://localhost:3000",
        "http://127.0.0.1:3000",
        ...(process.env.ALLOWED_ORIGINS || "").split(",").map((v) => v.trim()),
      ].includes(origin) &&
      !sameOrigin(r, origin)
    )
      return apiError("Cross-origin request blocked", 403);
  }
  const nonce = Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString("base64"),
    headers = new Headers(r.headers);
  const csp = `default-src 'self'; script-src ${prod ? `'self' 'nonce-${nonce}' https://static.cloudflareinsights.com https://*.cloudflare.com 'strict-dynamic'` : "'self' 'unsafe-inline' 'unsafe-eval'"}; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; img-src 'self' data: blob: https:; font-src 'self' data: https://fonts.gstatic.com; connect-src 'self' https:; media-src 'self' blob:; object-src 'none'; frame-ancestors ${embed ? "*" : "'none'"}; base-uri 'self'; form-action 'self'${prod ? "; upgrade-insecure-requests" : ""}`;
  headers.set("x-nonce", nonce);
  headers.set("Content-Security-Policy", csp);
  const res = NextResponse.next({ request: { headers } });
  for (const [k, v] of Object.entries({
    "Content-Security-Policy": csp,
    "X-Content-Type-Options": "nosniff",
    ...(embed ? {} : { "X-Frame-Options": "DENY" }),
    "X-XSS-Protection": "0",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
    ...(prod
      ? { "Strict-Transport-Security": "max-age=31536000; includeSubDomains; preload" }
      : {}),
    "Cross-Origin-Opener-Policy": "same-origin",
    "Cross-Origin-Resource-Policy": path === "/embed.js" ? "cross-origin" : "same-origin",
    "Cross-Origin-Embedder-Policy": "credentialless",
  }))
    res.headers.set(k, v);
  return res;
};

export const config = {
  matcher: [
    "/api/:path*",
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|wasm)$).*)",
  ],
};
