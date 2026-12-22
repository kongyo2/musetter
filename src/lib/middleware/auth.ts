import { isIP } from "net";

import { NextRequest, NextResponse } from "next/server";

import { verifyToken, TokenPayload } from "@/lib/jwt";
import { getSessionById } from "@/lib/session";
import { parseDbDate } from "@/lib/utils/date";

const TRUSTED_PROXIES = new Set(
  (process.env.TRUSTED_PROXIES || "")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean),
);

function headerIps(value: string | null): string[] {
  if (!value) return [];
  return value
    .split(",")
    .map((part) =>
      part
        .trim()
        .toLowerCase()
        .replace(/^::ffff:/, ""),
    )
    .filter((ip) => ip.length > 0 && ip !== "unknown" && isIP(ip) !== 0);
}

export function getClientIp(request: NextRequest): string {
  const realIp = headerIps(request.headers.get("x-real-ip"))[0] ?? null;
  const forwardedFor = headerIps(request.headers.get("x-forwarded-for"));

  if (TRUSTED_PROXIES.size > 0) {
    const cfConnectingIp = headerIps(request.headers.get("cf-connecting-ip"))[0];
    if (cfConnectingIp) return cfConnectingIp;

    const lastHop = forwardedFor[forwardedFor.length - 1];
    if (lastHop && TRUSTED_PROXIES.has(lastHop)) {
      for (let i = forwardedFor.length - 1; i >= 0; i--) {
        const ip = forwardedFor[i];
        if (!TRUSTED_PROXIES.has(ip)) return ip;
      }
    }
    if (forwardedFor.length === 1) return forwardedFor[0];
    return "unknown";
  } else if (
    forwardedFor.length > 1 &&
    realIp &&
    forwardedFor[forwardedFor.length - 1] === realIp
  ) {
    return forwardedFor[forwardedFor.length - 2];
  }

  if (forwardedFor.length === 1) return forwardedFor[0];
  return "unknown";
}

export async function isUserSuspended(userId: number): Promise<boolean> {
  try {
    const { getDb } = await import("@/lib/db");
    const db = await getDb();
    const result = db.exec("SELECT is_suspended FROM users WHERE id = ?", [userId]);
    if (!result.length || !result[0].values.length) return false;
    return Number(result[0].values[0][0]) === 1;
  } catch (error) {
    console.error("Suspension check failed:", error);
    return false;
  }
}
async function validateAccessPayload(payload: TokenPayload): Promise<TokenPayload | null> {
  const sessionId = Number(payload.sid);
  if (!Number.isSafeInteger(sessionId) || sessionId <= 0) return null;
  const session = await getSessionById(sessionId);
  if (!session) return null;
  if (Number(session.user_id) !== Number(payload.userId)) return null;
  if (parseDbDate(session.expires_at) < new Date()) return null;
  if (await isUserSuspended(payload.userId)) return null;
  return payload;
}

export async function verifyAccessTokenValue(token: string | null): Promise<TokenPayload | null> {
  if (!token) return null;
  const payload = await verifyToken(token);
  if (!payload || payload.type !== "access") return null;
  return validateAccessPayload(payload);
}

export async function verifyAccessToken(request: NextRequest): Promise<TokenPayload | null> {
  const authHeader = request.headers.get("authorization");
  const headerToken = authHeader?.startsWith("Bearer ") ? authHeader.substring(7) : null;
  const cookieToken = request.cookies.get("accessToken")?.value ?? null;

  for (const token of [headerToken, cookieToken]) {
    if (!token) continue;
    const payload = await verifyToken(token);
    if (payload && payload.type === "access") {
      return validateAccessPayload(payload);
    }
  }

  return null;
}

export function verifyCSRFToken(request: NextRequest): boolean {
  const csrfHeader = request.headers.get("x-csrf-token");
  const csrfCookie = request.cookies.get("csrfToken")?.value;

  if (!csrfHeader || !csrfCookie) {
    return false;
  }

  if (csrfHeader.length < 32 || csrfCookie.length < 32) {
    return false;
  }

  if (csrfHeader.length !== csrfCookie.length) {
    return false;
  }

  let result = 0;
  for (let i = 0; i < csrfHeader.length; i++) {
    result |= csrfHeader.charCodeAt(i) ^ csrfCookie.charCodeAt(i);
  }

  return result === 0;
}

export function requireCSRF(request: NextRequest): NextResponse | null {
  const method = request.method.toUpperCase();
  if (["POST", "PUT", "DELETE", "PATCH"].includes(method)) {
    if (!verifyCSRFToken(request)) {
      return NextResponse.json({ error: "CSRFトークンが無効です" }, { status: 403 });
    }
  }
  return null;
}
