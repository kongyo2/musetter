import { NextRequest, NextResponse } from "next/server";

import { verifyAccessToken } from "@/lib/middleware/auth";
import { getUnreadCount } from "@/lib/models/notification";

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const userId = searchParams.get("userId");

  if (!userId) {
    return NextResponse.json({ error: "userId is required" }, { status: 400 });
  }

  const authUser = await verifyAccessToken(request);
  if (!authUser) {
    return NextResponse.json({ error: "認証が必要です" }, { status: 401 });
  }

  if (authUser.userId !== parseInt(userId)) {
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
