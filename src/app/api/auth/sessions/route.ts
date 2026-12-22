import { NextRequest, NextResponse } from "next/server";
import { verifyToken } from "@/lib/jwt";
import { getUserSessions, deleteUserSession, getSessionByToken } from "@/lib/session";
import { parseDbDate } from "@/lib/utils/date";
import { hashSessionToken } from "@/lib/sessionToken";
import { readJsonSafe } from "@/lib/middleware/readJsonSafe";
import { requireCSRF } from "@/lib/middleware/auth";

export async function GET(request: NextRequest) {
  try {
    const refreshToken = request.cookies.get("refreshToken")?.value;
    
    if (!refreshToken) {
      return NextResponse.json(
        { error: "認証が必要です" },
        { status: 401 }
      );
    }

    const payload = await verifyToken(refreshToken);
    if (!payload || payload.type !== "refresh") {
      return NextResponse.json(
        { error: "無効なトークンです" },
        { status: 401 }
      );
    }

    const currentSession = await getSessionByToken(refreshToken);
    if (
      !currentSession ||
      Number(currentSession.user_id) !== payload.userId ||
      parseDbDate(currentSession.expires_at) < new Date()
    ) {
      return NextResponse.json(
        { error: "セッションが無効です" },
        { status: 401 }
      );
    }

    const sessions = await getUserSessions(payload.userId);
    
    const safeSessions = sessions.map((session) => ({
      id: session.id,
      device_info: session.device_info,
      ip_address: session.ip_address,
      user_agent: session.user_agent,
      created_at: session.created_at,
      last_used_at: session.last_used_at,
      is_current: session.refresh_token === hashSessionToken(refreshToken),
    }));

    return NextResponse.json(safeSessions);
  } catch (error) {
    console.error("Get sessions error:", error);
    return NextResponse.json(
      { error: "セッションの取得に失敗しました" },
      { status: 500 }
    );
  }
}

export async function DELETE(request: NextRequest) {
  try {
    { const csrfError = requireCSRF(request); if (csrfError) return csrfError; }
    const refreshToken = request.cookies.get("refreshToken")?.value;
    
    if (!refreshToken) {
      return NextResponse.json(
        { error: "認証が必要です" },
        { status: 401 }
      );
    }

    const payload = await verifyToken(refreshToken);
    if (!payload || payload.type !== "refresh") {
      return NextResponse.json(
        { error: "無効なトークンです" },
        { status: 401 }
      );
    }

    const currentSession = await getSessionByToken(refreshToken);
    if (
      !currentSession ||
      Number(currentSession.user_id) !== payload.userId ||
      parseDbDate(currentSession.expires_at) < new Date()
    ) {
      return NextResponse.json(
        { error: "セッションが無効です" },
        { status: 401 }
      );
    }

    const { sessionId } = await readJsonSafe(request);
    if (!sessionId) {
      return NextResponse.json(
        { error: "セッションIDが必要です" },
        { status: 400 }
      );
    }

    await deleteUserSession(payload.userId, sessionId);

    return NextResponse.json({ message: "セッションを削除しました" });
  } catch (error) {
    console.error("Delete session error:", error);
    return NextResponse.json(
      { error: "セッションの削除に失敗しました" },
      { status: 500 }
    );
  }
}
