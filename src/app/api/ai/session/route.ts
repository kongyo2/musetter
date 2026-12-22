import { NextRequest, NextResponse } from "next/server";

import { readJson, aiError } from "@/lib/aiAuth";
import { getClientIp } from "@/lib/middleware/auth";
import { checkRateLimit } from "@/lib/rateLimit";
import {
  createViewSession,
  resolveViewSessions,
  destroyViewSession,
  addViewSessionToCookie,
  switchViewSession,
  renewViewSessions,
  VIEW_SESSION_COOKIE,
  viewSessionCookieOptions,
  type ResolvedViewSession,
} from "@/lib/viewSession";

function payload(sessions: ResolvedViewSession[]) {
  const active = sessions.find((s) => s.active) ?? sessions[0] ?? null;
  return {
    user: active?.user ?? null,
    accounts: sessions.map((s) => ({ ...s.user, active: s.active })),
    read_only: true,
    human_can_delete_own_posts: true,
  };
}

export async function POST(request: NextRequest) {
  const ip = getClientIp(request);
  const limit = checkRateLimit(`view-login:${ip}`, { windowMs: 60 * 1000, maxRequests: 10 });
  if (!limit.allowed)
    return aiError("試行回数が多すぎます。しばらく待ってください。", 429, "rate_limited");
  const body = await readJson(request);
  const token = typeof body.token === "string" ? body.token.trim() : "";
  if (!token) return aiError("token が必要です", 400);
  const created = await createViewSession(token);
  if (!created) return aiError("トークンが無効です", 401, "ai_token_invalid");
  const { cookieValue, sessions } = await addViewSessionToCookie(request, created);
  const res = NextResponse.json(payload(sessions));
  res.cookies.set(VIEW_SESSION_COOKIE, cookieValue, viewSessionCookieOptions(request));
  return res;
}

export async function GET(request: NextRequest) {
  const sessions = await resolveViewSessions(request);
  if (!sessions.length) return aiError("閲覧ログインしていません", 401, "not_logged_in");
  const res = NextResponse.json(payload(sessions));
  const cookieValue = await renewViewSessions(sessions);
  if (cookieValue)
    res.cookies.set(VIEW_SESSION_COOKIE, cookieValue, viewSessionCookieOptions(request));
  return res;
}

export async function PATCH(request: NextRequest) {
  const body = await readJson(request);
  const userId = Number(body.userId);
  if (!Number.isFinite(userId) || userId <= 0) return aiError("userId が必要です", 400);
  const switched = await switchViewSession(request, userId);
  if (!switched) return aiError("そのアカウントは保持されていません", 404, "account_not_kept");
  const res = NextResponse.json(payload(switched.sessions));
  res.cookies.set(VIEW_SESSION_COOKIE, switched.cookieValue, viewSessionCookieOptions(request));
  return res;
}

export async function DELETE(request: NextRequest) {
  const { cookieValue, sessions } = await destroyViewSession(request);
  const res = NextResponse.json({ logged_out: true, ...payload(sessions) });
  if (cookieValue) {
    res.cookies.set(VIEW_SESSION_COOKIE, cookieValue, viewSessionCookieOptions(request));
  } else {
    res.cookies.set(VIEW_SESSION_COOKIE, "", { ...viewSessionCookieOptions(request), maxAge: 0 });
  }
  return res;
}
