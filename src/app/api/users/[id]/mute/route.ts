import { NextRequest, NextResponse } from "next/server";
import { getDb, saveDb } from "@/lib/db";
import { verifyAccessToken, requireCSRF } from "@/lib/middleware/auth";

// ミュート状態を取得
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    // JWTトークンから認証済みユーザーを取得
    const authUser = await verifyAccessToken(request);
    if (!authUser) {
      return NextResponse.json({ muted: false });
    }

    const { id } = await params;
    const targetUserId = parseInt(id);
    const currentUserId = request.nextUrl.searchParams.get("userId");

    // 認証済みユーザーと一致するか確認
    if (!currentUserId || parseInt(currentUserId) !== authUser.userId) {
      return NextResponse.json({ muted: false });
    }

    const db = await getDb();
    const result = db.exec(
      "SELECT id FROM user_mutes WHERE user_id = ? AND muted_user_id = ?",
      [parseInt(currentUserId), targetUserId]
    );

    return NextResponse.json({
      muted: result.length > 0 && result[0].values.length > 0,
    });
  } catch (error) {
    console.error("Get mute status error:", error);
    return NextResponse.json({ error: "Failed to get mute status" }, { status: 500 });
  }
}

// ミュートする
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    // CSRF検証
    const csrfError = requireCSRF(request);
    if (csrfError) return csrfError;
    
    // JWTトークンから認証済みユーザーを取得
    const authUser = await verifyAccessToken(request);
    if (!authUser) {
      return NextResponse.json({ error: "認証が必要です" }, { status: 401 });
    }

    const { id } = await params;
    const targetUserId = parseInt(id);
    const { userId } = await request.json();

    // 認証済みユーザーと一致するか確認
    if (!userId || userId !== authUser.userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
    }

    const db = await getDb();

    // 既にミュート済みか確認
    const existing = db.exec(
      "SELECT id FROM user_mutes WHERE user_id = ? AND muted_user_id = ?",
      [userId, targetUserId]
    );

    if (existing.length > 0 && existing[0].values.length > 0) {
      return NextResponse.json({ success: true, muted: true });
    }

    // ミュート
    db.run(
      "INSERT INTO user_mutes (user_id, muted_user_id) VALUES (?, ?)",
      [userId, targetUserId]
    );

    await saveDb();

    return NextResponse.json({ success: true, muted: true });
  } catch (error) {
    console.error("Mute user error:", error);
    return NextResponse.json({ error: "Failed to mute user" }, { status: 500 });
  }
}

// ミュート解除
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    // CSRF検証
    const csrfError = requireCSRF(request);
    if (csrfError) return csrfError;
    
    // JWTトークンから認証済みユーザーを取得
    const authUser = await verifyAccessToken(request);
    if (!authUser) {
      return NextResponse.json({ error: "認証が必要です" }, { status: 401 });
    }

    const { id } = await params;
    const targetUserId = parseInt(id);
    const { userId } = await request.json();

    // 認証済みユーザーと一致するか確認
    if (!userId || userId !== authUser.userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
    }

    const db = await getDb();
    db.run(
      "DELETE FROM user_mutes WHERE user_id = ? AND muted_user_id = ?",
      [userId, targetUserId]
    );

    await saveDb();

    return NextResponse.json({ success: true, muted: false });
  } catch (error) {
    console.error("Unmute user error:", error);
    return NextResponse.json({ error: "Failed to unmute user" }, { status: 500 });
  }
}
