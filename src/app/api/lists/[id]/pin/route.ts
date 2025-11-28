import { NextRequest, NextResponse } from "next/server";
import { getDb, saveDb } from "@/lib/db";

// リストをピン留め
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const { userId } = await request.json();

    if (!userId) {
      return NextResponse.json({ error: "userId is required" }, { status: 400 });
    }

    const db = await getDb();
    const listId = parseInt(id);

    // リストが存在するか確認
    const listCheck = db.exec("SELECT id FROM lists WHERE id = ?", [listId]);
    if (listCheck.length === 0 || listCheck[0].values.length === 0) {
      return NextResponse.json({ error: "List not found" }, { status: 404 });
    }

    // 既にピン留めされているか確認
    const existing = db.exec(
      "SELECT id FROM list_pins WHERE list_id = ? AND user_id = ?",
      [listId, userId]
    );

    if (existing.length > 0 && existing[0].values.length > 0) {
      return NextResponse.json({ error: "Already pinned" }, { status: 400 });
    }

    // ピン留め数の制限（最大5つ）
    const pinCount = db.exec(
      "SELECT COUNT(*) FROM list_pins WHERE user_id = ?",
      [userId]
    );
    if (pinCount.length > 0 && (pinCount[0].values[0][0] as number) >= 5) {
      return NextResponse.json({ error: "Maximum 5 lists can be pinned" }, { status: 400 });
    }

    db.run(
      "INSERT INTO list_pins (list_id, user_id) VALUES (?, ?)",
      [listId, userId]
    );

    await saveDb();

    return NextResponse.json({ message: "List pinned" });
  } catch (error) {
    console.error("Pin list error:", error);
    return NextResponse.json({ error: "Failed to pin list" }, { status: 500 });
  }
}

// ピン留めを解除
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const { userId } = await request.json();

    if (!userId) {
      return NextResponse.json({ error: "userId is required" }, { status: 400 });
    }

    const db = await getDb();
    const listId = parseInt(id);

    db.run(
      "DELETE FROM list_pins WHERE list_id = ? AND user_id = ?",
      [listId, userId]
    );

    await saveDb();

    return NextResponse.json({ message: "List unpinned" });
  } catch (error) {
    console.error("Unpin list error:", error);
    return NextResponse.json({ error: "Failed to unpin list" }, { status: 500 });
  }
}

// ピン留め状態を取得
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const { searchParams } = new URL(request.url);
    const userId = searchParams.get("userId");

    if (!userId) {
      return NextResponse.json({ pinned: false });
    }

    const db = await getDb();
    const listId = parseInt(id);

    const result = db.exec(
      "SELECT id FROM list_pins WHERE list_id = ? AND user_id = ?",
      [listId, parseInt(userId)]
    );

    return NextResponse.json({
      pinned: result.length > 0 && result[0].values.length > 0,
    });
  } catch (error) {
    console.error("Get pin status error:", error);
    return NextResponse.json({ error: "Failed to get pin status" }, { status: 500 });
  }
}
