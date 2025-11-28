import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

// CSP nonce生成（本番環境用）
function generateNonce(): string {
  const array = new Uint8Array(16);
  crypto.getRandomValues(array);
  return Buffer.from(array).toString("base64");
}

export function proxy(request: NextRequest) {
  const response = NextResponse.next();
  const nonce = generateNonce();

  // セキュリティヘッダーを追加
  response.headers.set("X-Content-Type-Options", "nosniff");
  response.headers.set("X-Frame-Options", "DENY");
  response.headers.set("X-XSS-Protection", "1; mode=block");
  response.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  response.headers.set(
    "Permissions-Policy",
    "camera=(), microphone=(), geolocation=()"
  );

  // 本番環境ではStrict-Transport-Securityを追加
  if (process.env.NODE_ENV === "production") {
    response.headers.set(
      "Strict-Transport-Security",
      "max-age=31536000; includeSubDomains; preload"
    );
  }

  // Content-Security-Policy
  // 開発環境では'unsafe-inline'と'unsafe-eval'が必要（Next.js HMR/Fast Refresh用）
  const isProduction = process.env.NODE_ENV === "production";
  
  // 本番環境でも外部スクリプト（Cloudflare等）を許可
  const scriptSrc = isProduction
    ? "'self' 'unsafe-inline' 'unsafe-eval' https://static.cloudflareinsights.com https://*.cloudflare.com"
    : "'self' 'unsafe-inline' 'unsafe-eval'";
  
  const csp = [
    "default-src 'self'",
    `script-src ${scriptSrc}`,
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com", // Tailwind CSS + Google Fonts
    "img-src 'self' data: blob: https:",
    "font-src 'self' data: https://fonts.gstatic.com",
    "connect-src 'self' https:",
    "media-src 'self' blob:",
    "object-src 'none'",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    isProduction ? "upgrade-insecure-requests" : "",
  ].filter(Boolean).join("; ");

  // CSPを強制モードで適用
  response.headers.set("Content-Security-Policy", csp);
  
  // nonceは使用しないため削除

  // 追加のセキュリティヘッダー
  response.headers.set("Cross-Origin-Opener-Policy", "same-origin");
  response.headers.set("Cross-Origin-Resource-Policy", "same-origin");
  // COEP: 外部画像を許可するため credentialless を使用（require-corp だと外部リソースがブロックされる）
  response.headers.set("Cross-Origin-Embedder-Policy", "credentialless");

  return response;
}

// ミドルウェアを適用するパス
export const config = {
  matcher: [
    /*
     * Match all request paths except for the ones starting with:
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     * - public folder
     */
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|wasm)$).*)",
  ],
};
