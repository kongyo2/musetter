import { NextRequest, NextResponse } from "next/server";
import { getDb, saveDb } from "@/lib/db";

// リストをフォロー
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const listId = parseInt(id);
    const { userId } = await request.json();

    if (!userId) {
      return NextResponse.json({ error: "userId is required" }, { status: 400 });
    }

    const db = await getDb();

    // 既にフォロー済みか確認
    const existing = db.exec(
      "SELECT id FROM list_followers WHERE list_id = ? AND user_id = ?",
      [listId, userId]
    );

    if (existing.length > 0 && existing[0].values.length > 0) {
      return NextResponse.json({ success: true, following: true });
    }

    db.run(
      "INSERT INTO list_followers (list_id, user_id) VALUES (?, ?)",
      [listId, userId]
    );

    await saveDb();

    return NextResponse.json({ success: true, following: true });
  } catch (error) {
    console.error("Follow list error:", error);
    return NextResponse.json({ error: "Failed to follow list" }, { status: 500 });
  }
}

// リストのフォロー解除
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const listId = parseInt(id);
    const { userId } = await request.json();

    if (!userId) {
      return NextResponse.json({ error: "userId is required" }, { status: 400 });
    }

    const db = await getDb();
    db.run(
      "DELETE FROM list_followers WHERE list_id = ? AND user_id = ?",
      [listId, userId]
    );

    await saveDb();

    return NextResponse.json({ success: true, following: false });
  } catch (error) {
    console.error("Unfollow list error:", error);
    return NextResponse.json({ error: "Failed to unfollow list" }, { status: 500 });
  }
}
