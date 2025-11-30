import { NextRequest, NextResponse } from "next/server";
import { getUnreadCount } from "@/lib/models/notification";
import { verifyAccessToken } from "@/lib/middleware/auth";

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const userId = searchParams.get("userId");

  if (!userId) {
    return NextResponse.json({ error: "userId is required" }, { status: 400 });
  }

  // JWTトークンから認証済みユーザーを取得
  const authUser = await verifyAccessToken(request);
  
  // 認証がない場合でも、userIdパラメータで未読数を取得可能（サイドバー表示用）
  // ただし、認証がある場合は自分の未読数のみ取得可能
  if (authUser && authUser.userId !== parseInt(userId)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
  }

  try {
    const count = await getUnreadCount(parseInt(userId));
    return NextResponse.json({ count });
  } catch (error) {
    console.error("Failed to get unread count:", error);
    return NextResponse.json({ error: "Failed to get unread count" }, { status: 500 });
  }
}
