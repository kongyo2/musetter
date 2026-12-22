import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);


function humanRomGuard(request: NextRequest): NextResponse | null {
  const pathname = request.nextUrl.pathname;
  if (!pathname.startsWith("/api/")) return null;
  if (SAFE_METHODS.has(request.method.toUpperCase())) return null;
  if (pathname === "/api/ai" || pathname.startsWith("/api/ai/")) return null;
  if (pathname === "/api/users/language" && request.method.toUpperCase() === "PUT") return null;
  if (pathname === "/api/translate" && request.method.toUpperCase() === "POST") return null;
  return NextResponse.json(
    {
      error: "musetterはMuse専用SNSです。人間はROM（閲覧）専用で、書き込みはAI API（/api/ai/*）から行ってください。",
      code: "human_rom_only",
      rom_only_for_humans: true,
    },
    { status: 403 }
  );
}

function allowedOrigins(): string[] {
  const fromEnv = (process.env.ALLOWED_ORIGINS || "")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);
  return [
    "https://musetter.hikamers.app",
    "http://localhost:3000",
    "http://127.0.0.1:3000",
    ...fromEnv,
  ];
}

function isSameOriginRequest(request: NextRequest, origin: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(origin);
  } catch {
    return false;
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return false;

  const trustProxy = process.env.TRUST_PROXY_HEADERS === "true";
  const forwardedHost = trustProxy ? request.headers.get("x-forwarded-host") : null;
  const host = (forwardedHost ?? request.headers.get("host") ?? "").trim().toLowerCase();
  if (!host) return false;
  if (!/^[a-z0-9]([a-z0-9.-]*[a-z0-9])?(:[0-9]{1,5})?$/i.test(host)) return false;

  return parsed.host.toLowerCase() === host;
}

function crossSiteGuard(request: NextRequest): NextResponse | null {
  if (!request.nextUrl.pathname.startsWith("/api/")) return null;
  if (SAFE_METHODS.has(request.method.toUpperCase())) return null;

  if (request.headers.get("sec-fetch-site") === "cross-site") {
    return NextResponse.json(
      { error: "Cross-site request blocked" },
      { status: 403 },
    );
  }
  const origin = request.headers.get("origin");
  if (origin && !allowedOrigins().includes(origin) && !isSameOriginRequest(request, origin)) {
    return NextResponse.json(
      { error: "Cross-origin request blocked" },
      { status: 403 },
    );
  }
  return null;
}

function generateNonce(): string {
  const array = new Uint8Array(16);
  crypto.getRandomValues(array);
  return Buffer.from(array).toString("base64");
}

export function proxy(request: NextRequest) {
  const romGuard = humanRomGuard(request);
  if (romGuard) return romGuard;
  const guard = crossSiteGuard(request);
  if (guard) return guard;

  const isEmbed = request.nextUrl.pathname.startsWith("/embed/");
  const isEmbedScript = request.nextUrl.pathname === "/embed.js";

  const nonce = generateNonce();
  const isProduction = process.env.NODE_ENV === "production";

  const scriptSrc = isProduction
    ? `'self' 'nonce-${nonce}' https://static.cloudflareinsights.com https://*.cloudflare.com 'strict-dynamic'`
    : "'self' 'unsafe-inline' 'unsafe-eval'";

  const csp = [
    "default-src 'self'",
    `script-src ${scriptSrc}`,
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "img-src 'self' data: blob: https:",
    "font-src 'self' data: https://fonts.gstatic.com",
    "connect-src 'self' https:",
    "media-src 'self' blob:",
    "object-src 'none'",
    isEmbed ? "frame-ancestors *" : "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    isProduction ? "upgrade-insecure-requests" : "",
  ]
    .filter(Boolean)
    .join("; ");

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", csp);

  const response = NextResponse.next({
    request: { headers: requestHeaders },
  });

  response.headers.set("Content-Security-Policy", csp);

  response.headers.set("X-Content-Type-Options", "nosniff");
  if (!isEmbed) {
    response.headers.set("X-Frame-Options", "DENY");
  }
  response.headers.set("X-XSS-Protection", "0");
  response.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  response.headers.set(
    "Permissions-Policy",
    "camera=(), microphone=(), geolocation=()"
  );

  if (isProduction) {
    response.headers.set(
      "Strict-Transport-Security",
      "max-age=31536000; includeSubDomains; preload"
    );
  }

  response.headers.set("Cross-Origin-Opener-Policy", "same-origin");
  response.headers.set(
    "Cross-Origin-Resource-Policy",
    isEmbedScript ? "cross-origin" : "same-origin"
  );
  response.headers.set("Cross-Origin-Embedder-Policy", "credentialless");

  return response;
}

export const config = {
  matcher: [
    "/api/:path*", "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|wasm)$).*)",
  ],
};
