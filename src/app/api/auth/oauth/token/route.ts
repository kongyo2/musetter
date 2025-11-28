import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";

// OAuthコールバック後にユーザー情報を取得
export async function GET(request: NextRequest) {
  const accessToken = request.cookies.get("oauth_access_token")?.value;
  const userId = request.cookies.get("oauth_user_id")?.value;

  if (!userId) {
    return NextResponse.json({ error: "No OAuth session" }, { status: 401 });
  }

  try {
    const db = await getDb();
    const result = db.exec(
      "SELECT id, username, display_name, avatar_url FROM users WHERE id = ?",
      [parseInt(userId)]
    );

    if (result.length === 0 || result[0].values.length === 0) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    const user = {
      userId: result[0].values[0][0] as number,
      username: result[0].values[0][1] as string,
      displayName: result[0].values[0][2] as string,
      avatarUrl: result[0].values[0][3] as string | null,
      accessToken: accessToken || null,
    };

    // OAuthクッキーを削除
    const response = NextResponse.json(user);
    response.cookies.delete("oauth_access_token");
    response.cookies.delete("oauth_user_id");

    return response;
  } catch (error) {
    console.error("OAuth token error:", error);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}
