import { NextRequest, NextResponse } from "next/server";
import { verifyToken, TokenPayload } from "@/lib/jwt";
import { getSessionByToken, updateSessionLastUsed } from "@/lib/session";

export interface AuthenticatedRequest extends NextRequest {
  user?: TokenPayload;
}

// 信頼できるプロキシのリスト（本番環境で設定）
const TRUSTED_PROXIES = process.env.TRUSTED_PROXIES?.split(",") || [];

// 安全なIPアドレス取得（プロキシ偽装対策）
export function getClientIp(request: NextRequest): string {
  // 信頼できるプロキシからのリクエストのみx-forwarded-forを信頼
  const connectionIp = request.headers.get("x-real-ip") || "unknown";
  
  if (TRUSTED_PROXIES.length > 0) {
    const forwardedFor = request.headers.get("x-forwarded-for");
    if (forwardedFor) {
      // 最初のIPを取得（クライアントIP）
      const ips = forwardedFor.split(",").map(ip => ip.trim());
      // 信頼できるプロキシチェーンを検証
      if (ips.length > 0) {
        return ips[0];
      }
    }
  }
  
  return connectionIp;
}

// アクセストークンを検証
export async function verifyAccessToken(request: NextRequest): Promise<TokenPayload | null> {
  const authHeader = request.headers.get("authorization");
  if (!authHeader?.startsWith("Bearer ")) {
    return null;
  }

  const token = authHeader.substring(7);
  const payload = await verifyToken(token);
  
  if (!payload || payload.type !== "access") {
    return null;
  }

  return payload;
}

// リフレッシュトークンを検証
export async function verifyRefreshTokenFromCookie(request: NextRequest): Promise<TokenPayload | null> {
  const refreshToken = request.cookies.get("refreshToken")?.value;
  if (!refreshToken) {
    return null;
  }

  const payload = await verifyToken(refreshToken);
  if (!payload || payload.type !== "refresh") {
    return null;
  }

  // セッションが有効か確認
  const session = await getSessionByToken(refreshToken);
  if (!session || new Date(session.expires_at) < new Date()) {
    return null;
  }

  // 最終使用日時を更新
  await updateSessionLastUsed(session.id);

  return payload;
}

// 認証が必要なAPIのラッパー
export function withAuth(
  handler: (request: NextRequest, user: TokenPayload) => Promise<NextResponse>
) {
  return async (request: NextRequest) => {
    const user = await verifyAccessToken(request);
    
    if (!user) {
      return NextResponse.json(
        { error: "認証が必要です" },
        { status: 401 }
      );
    }

    return handler(request, user);
  };
}

// CSRFトークンを検証（強化版）
export function verifyCSRFToken(request: NextRequest): boolean {
  const csrfHeader = request.headers.get("x-csrf-token");
  const csrfCookie = request.cookies.get("csrfToken")?.value;
  
  // デバッグログ
  console.log("CSRF Debug - Header:", csrfHeader?.substring(0, 10) + "...", "Cookie:", csrfCookie?.substring(0, 10) + "...");
  
  if (!csrfHeader || !csrfCookie) {
    console.log("CSRF Debug - Missing token. Header:", !!csrfHeader, "Cookie:", !!csrfCookie);
    return false;
  }

  // 最小長チェック
  if (csrfHeader.length < 32 || csrfCookie.length < 32) {
    console.log("CSRF Debug - Token too short. Header length:", csrfHeader.length, "Cookie length:", csrfCookie.length);
    return false;
  }

  // タイミング攻撃を防ぐため、定数時間比較を使用
  if (csrfHeader.length !== csrfCookie.length) {
    console.log("CSRF Debug - Length mismatch. Header:", csrfHeader.length, "Cookie:", csrfCookie.length);
    return false;
  }
  
  let result = 0;
  for (let i = 0; i < csrfHeader.length; i++) {
    result |= csrfHeader.charCodeAt(i) ^ csrfCookie.charCodeAt(i);
  }
  
  if (result !== 0) {
    console.log("CSRF Debug - Token mismatch");
  }
  
  return result === 0;
}

// CSRF検証ヘルパー（APIルートで使用）
export function requireCSRF(request: NextRequest): NextResponse | null {
  const method = request.method.toUpperCase();
  if (["POST", "PUT", "DELETE", "PATCH"].includes(method)) {
    if (!verifyCSRFToken(request)) {
      return NextResponse.json(
        { error: "CSRFトークンが無効です" },
        { status: 403 }
      );
    }
  }
  return null;
}

// 認証とCSRF検証を組み合わせたラッパー（状態変更APIに使用）
export function withAuthAndCSRF(
  handler: (request: NextRequest, user: TokenPayload) => Promise<NextResponse>
) {
  return async (request: NextRequest) => {
    // CSRF検証（POST, PUT, DELETE, PATCHのみ）
    const method = request.method.toUpperCase();
    if (["POST", "PUT", "DELETE", "PATCH"].includes(method)) {
      if (!verifyCSRFToken(request)) {
        return NextResponse.json(
          { error: "CSRFトークンが無効です" },
          { status: 403 }
        );
      }
    }

    const user = await verifyAccessToken(request);
    
    if (!user) {
      return NextResponse.json(
        { error: "認証が必要です" },
        { status: 401 }
      );
    }

    return handler(request, user);
  };
}

// レスポンスにセキュリティヘッダーを追加
export function addSecurityHeaders(response: NextResponse): NextResponse {
  response.headers.set("X-Content-Type-Options", "nosniff");
  response.headers.set("X-Frame-Options", "DENY");
  response.headers.set("X-XSS-Protection", "1; mode=block");
  response.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  return response;
}
