import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";

// 管理者IDのリスト（環境変数または設定ファイルで管理することを推奨）
const ADMIN_USER_IDS = process.env.ADMIN_USER_IDS
  ? process.env.ADMIN_USER_IDS.split(",").map((id) => parseInt(id.trim()))
  : [1]; // デフォルトでユーザーID 1を管理者とする

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const userId = searchParams.get("userId");

    if (!userId) {
      return NextResponse.json({ isAdmin: false });
    }

    const userIdNum = parseInt(userId);
    const isAdmin = ADMIN_USER_IDS.includes(userIdNum);

    return NextResponse.json({ isAdmin });
  } catch (error) {
    console.error("Admin check error:", error);
    return NextResponse.json({ isAdmin: false });
  }
}
