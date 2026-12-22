import { NextRequest, NextResponse } from "next/server";
import { verifyToken, generateCSRFToken } from "@/lib/jwt";
import { getSessionByToken } from "@/lib/session";
import { rotateSessionTokens } from "@/lib/tokenIssue";
import { parseDbDate } from "@/lib/utils/date";
import { isUserSuspended } from "@/lib/middleware/auth";

export async function POST(request: NextRequest) {
  try {
    const refreshToken = request.cookies.get("refreshToken")?.value;
    
    if (!refreshToken) {
      return NextResponse.json(
        { error: "リフレッシュトークンがありません" },
        { status: 401 }
      );
    }

    const payload = await verifyToken(refreshToken);
    if (!payload || payload.type !== "refresh") {
      return NextResponse.json(
        { error: "無効なリフレッシュトークンです" },
        { status: 401 }
      );
    }

    const session = await getSessionByToken(refreshToken);
    if (!session || parseDbDate(session.expires_at) < new Date()) {
      return NextResponse.json(
        { error: "セッションが期限切れです" },
        { status: 401 }
      );
    }

    if (await isUserSuspended(payload.userId)) {
      return NextResponse.json(
        { error: "このアカウントは停止されています。管理者にお問い合わせください。" },
        { status: 403 }
      );
    }
    const { getDb } = await import("@/lib/db");
    const db = await getDb();
    const nameResult = db.exec("SELECT username FROM users WHERE id = ?", [payload.userId]);
    const currentUsername = nameResult.length > 0 && nameResult[0].values.length > 0
      ? String(nameResult[0].values[0][0])
      : payload.username;

    const rotated = await rotateSessionTokens(
      session.id,
      payload.userId,
      currentUsername,
      refreshToken
    );
    if (!rotated) {
      return NextResponse.json(
        { error: "無効なリフレッシュトークンです" },
        { status: 401 }
      );
    }
    const { accessToken, refreshToken: newRefreshToken } = rotated;

    const csrfToken = generateCSRFToken();

    const response = NextResponse.json({
      accessToken,
      user: {
        id: payload.userId,
        username: currentUsername,
      },
    });

    response.cookies.set("refreshToken", newRefreshToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      maxAge: 7 * 24 * 60 * 60,
      path: "/",
    });

    response.cookies.set("csrfToken", csrfToken, {
      httpOnly: false,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      maxAge: 7 * 24 * 60 * 60,
      path: "/",
    });

    response.cookies.set("accessToken", accessToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      maxAge: 15 * 60,
      path: "/",
    });

    return response;
  } catch (error) {
    console.error("Token refresh error:", error);
    return NextResponse.json(
      { error: "トークンの更新に失敗しました" },
      { status: 500 }
    );
  }
}
