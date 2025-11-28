import { NextRequest, NextResponse } from "next/server";
import { verifyToken, generateTokenPair, generateCSRFToken } from "@/lib/jwt";
import { getSessionByToken, deleteSession, createSession } from "@/lib/session";

export async function POST(request: NextRequest) {
  try {
    const refreshToken = request.cookies.get("refreshToken")?.value;
    
    if (!refreshToken) {
      return NextResponse.json(
        { error: "リフレッシュトークンがありません" },
        { status: 401 }
      );
    }

    // トークンを検証
    const payload = await verifyToken(refreshToken);
    if (!payload || payload.type !== "refresh") {
      return NextResponse.json(
        { error: "無効なリフレッシュトークンです" },
        { status: 401 }
      );
    }

    // セッションを確認
    const session = await getSessionByToken(refreshToken);
    if (!session || new Date(session.expires_at) < new Date()) {
      return NextResponse.json(
        { error: "セッションが期限切れです" },
        { status: 401 }
      );
    }

    // 古いセッションを削除
    await deleteSession(refreshToken);

    // 新しいトークンペアを生成
    const { accessToken, refreshToken: newRefreshToken } = await generateTokenPair(
      payload.userId,
      payload.username
    );

    // 新しいセッションを作成
    const ipAddress = request.headers.get("x-forwarded-for")?.split(",")[0] || 
                      request.headers.get("x-real-ip") || "unknown";
    const userAgent = request.headers.get("user-agent") || "unknown";
    
    await createSession(
      payload.userId,
      newRefreshToken,
      session.device_info || undefined,
      ipAddress,
      userAgent
    );

    // CSRFトークンを生成
    const csrfToken = generateCSRFToken();

    // レスポンスを作成
    const response = NextResponse.json({
      accessToken,
      user: {
        id: payload.userId,
        username: payload.username,
      },
    });

    // リフレッシュトークンをHttpOnly Cookieに設定
    response.cookies.set("refreshToken", newRefreshToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      maxAge: 7 * 24 * 60 * 60, // 7日
      path: "/",
    });

    // CSRFトークンをCookieに設定（JavaScriptからアクセス可能）
    response.cookies.set("csrfToken", csrfToken, {
      httpOnly: false,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax", // strictだとPOSTリクエストで送信されない場合がある
      maxAge: 7 * 24 * 60 * 60,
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
