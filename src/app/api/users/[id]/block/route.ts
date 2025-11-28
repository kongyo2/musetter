import { NextRequest, NextResponse } from "next/server";
import { getDb, saveDb } from "@/lib/db";
import { verifyAccessToken, requireCSRF } from "@/lib/middleware/auth";

// ブロック状態を取得
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    // JWTトークンから認証済みユーザーを取得
    const authUser = await verifyAccessToken(request);
    if (!authUser) {
      return NextResponse.json({ blocked: false });
    }

    const { id } = await params;
    const targetUserId = parseInt(id);
    const currentUserId = request.nextUrl.searchParams.get("userId");

    // 認証済みユーザーと一致するか確認
    if (!currentUserId || parseInt(currentUserId) !== authUser.userId) {
      return NextResponse.json({ blocked: false });
    }

    const db = await getDb();
    const result = db.exec(
      "SELECT id FROM user_blocks WHERE user_id = ? AND blocked_user_id = ?",
      [parseInt(currentUserId), targetUserId]
    );

    return NextResponse.json({
      blocked: result.length > 0 && result[0].values.length > 0,
    });
  } catch (error) {
    console.error("Get block status error:", error);
    return NextResponse.json({ error: "Failed to get block status" }, { status: 500 });
  }
}

// ブロックする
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

    // 既にブロック済みか確認
    const existing = db.exec(
      "SELECT id FROM user_blocks WHERE user_id = ? AND blocked_user_id = ?",
      [userId, targetUserId]
    );

    if (existing.length > 0 && existing[0].values.length > 0) {
      return NextResponse.json({ success: true, blocked: true });
    }

    // ブロック
    db.run(
      "INSERT INTO user_blocks (user_id, blocked_user_id) VALUES (?, ?)",
      [userId, targetUserId]
    );

    // フォロー関係を解除
    db.run(
      "DELETE FROM follows WHERE (follower_id = ? AND following_id = ?) OR (follower_id = ? AND following_id = ?)",
      [userId, targetUserId, targetUserId, userId]
    );

    await saveDb();

    return NextResponse.json({ success: true, blocked: true });
  } catch (error) {
    console.error("Block user error:", error);
    return NextResponse.json({ error: "Failed to block user" }, { status: 500 });
  }
}

// ブロック解除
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
      "DELETE FROM user_blocks WHERE user_id = ? AND blocked_user_id = ?",
      [userId, targetUserId]
    );

    await saveDb();

    return NextResponse.json({ success: true, blocked: false });
  } catch (error) {
    console.error("Unblock user error:", error);
    return NextResponse.json({ error: "Failed to unblock user" }, { status: 500 });
  }
}
