import { NextRequest, NextResponse } from "next/server";
import { deleteSession, deleteAllUserSessions } from "@/lib/session";
import { verifyToken } from "@/lib/jwt";
import { logAudit } from "@/lib/audit";
import { verifyCSRFToken } from "@/lib/middleware/auth";

// ログアウト（現在のセッションのみ）
export async function POST(request: NextRequest) {
  try {
    // CSRF検証（ログアウトは重要な操作なので検証）
    if (!verifyCSRFToken(request)) {
      return NextResponse.json(
        { error: "CSRFトークンが無効です" },
        { status: 403 }
      );
    }
    
    const refreshToken = request.cookies.get("refreshToken")?.value;
    
    if (refreshToken) {
      const payload = await verifyToken(refreshToken);
      if (payload) {
        await deleteSession(refreshToken);
        
        // 監査ログ
        await logAudit("USER_LOGOUT", {
          userId: payload.userId,
          ipAddress: request.headers.get("x-forwarded-for")?.split(",")[0] || "unknown",
          userAgent: request.headers.get("user-agent") || "unknown",
          details: "User logged out",
        });
      }
    }

    const response = NextResponse.json({ message: "ログアウトしました" });
    
    // Cookieを削除
    response.cookies.delete("refreshToken");
    response.cookies.delete("csrfToken");

    return response;
  } catch (error) {
    console.error("Logout error:", error);
    return NextResponse.json(
      { error: "ログアウトに失敗しました" },
      { status: 500 }
    );
  }
}

// すべてのセッションからログアウト
export async function DELETE(request: NextRequest) {
  try {
    // CSRF検証
    if (!verifyCSRFToken(request)) {
      return NextResponse.json(
        { error: "CSRFトークンが無効です" },
        { status: 403 }
      );
    }
    
    const refreshToken = request.cookies.get("refreshToken")?.value;
    
    if (!refreshToken) {
      return NextResponse.json(
        { error: "認証が必要です" },
        { status: 401 }
      );
    }

    const payload = await verifyToken(refreshToken);
    if (!payload) {
      return NextResponse.json(
        { error: "無効なトークンです" },
        { status: 401 }
      );
    }

    // すべてのセッションを削除
    await deleteAllUserSessions(payload.userId);

    // 監査ログ
    await logAudit("USER_LOGOUT_ALL", {
      userId: payload.userId,
      ipAddress: request.headers.get("x-forwarded-for")?.split(",")[0] || "unknown",
      userAgent: request.headers.get("user-agent") || "unknown",
      details: "User logged out from all sessions",
    });

    const response = NextResponse.json({ message: "すべてのセッションからログアウトしました" });
    
    // Cookieを削除
    response.cookies.delete("refreshToken");
    response.cookies.delete("csrfToken");

    return response;
  } catch (error) {
    console.error("Logout all error:", error);
    return NextResponse.json(
      { error: "ログアウトに失敗しました" },
      { status: 500 }
    );
  }
}
