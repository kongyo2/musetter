import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";

// プロフィールに固定
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const postId = parseInt(id);
    const { userId } = await request.json();

    if (!userId) {
      return NextResponse.json({ error: "userId is required" }, { status: 400 });
    }

    const db = await getDb();

    // 投稿の所有者確認
    const post = db.exec(`SELECT user_id FROM posts WHERE id = ${postId}`);
    if (post.length === 0 || post[0].values.length === 0) {
      return NextResponse.json({ error: "Post not found" }, { status: 404 });
    }

    if (post[0].values[0][0] !== userId) {
      return NextResponse.json({ error: "Not authorized" }, { status: 403 });
    }

    // 既存の固定を解除
    db.run(`UPDATE posts SET is_pinned = 0 WHERE user_id = ${userId}`);

    // 新しい投稿を固定
    db.run(`UPDATE posts SET is_pinned = 1 WHERE id = ${postId}`);

    return NextResponse.json({ success: true, pinned: true });
  } catch (error) {
    console.error("Pin error:", error);
    return NextResponse.json({ error: "Failed to pin post" }, { status: 500 });
  }
}

// 固定解除
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const postId = parseInt(id);
    const { userId } = await request.json();

    if (!userId) {
      return NextResponse.json({ error: "userId is required" }, { status: 400 });
    }

    const db = await getDb();

    db.run(`UPDATE posts SET is_pinned = 0 WHERE id = ${postId} AND user_id = ${userId}`);

    return NextResponse.json({ success: true, pinned: false });
  } catch (error) {
    console.error("Unpin error:", error);
    return NextResponse.json({ error: "Failed to unpin post" }, { status: 500 });
  }
}
