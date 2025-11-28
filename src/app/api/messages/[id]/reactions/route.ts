import { NextRequest, NextResponse } from "next/server";
import { getDb, saveDb } from "@/lib/db";

// メッセージのリアクションを取得
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const messageId = parseInt(id);

    if (isNaN(messageId)) {
      return NextResponse.json({ error: "Invalid message ID" }, { status: 400 });
    }

    const db = await getDb();
    const result = db.exec(
      `SELECT r.id, r.emoji, r.user_id, r.created_at, u.username, u.display_name, u.avatar_url
       FROM message_reactions r
       JOIN users u ON r.user_id = u.id
       WHERE r.message_id = ?
       ORDER BY r.created_at ASC`,
      [messageId]
    );

    if (result.length === 0) {
      return NextResponse.json([]);
    }

    const reactions = result[0].values.map((row) => ({
      id: row[0] as number,
      emoji: row[1] as string,
      user_id: row[2] as number,
      created_at: row[3] as string,
      username: row[4] as string,
      display_name: row[5] as string,
      avatar_url: row[6] as string | null,
    }));

    // 絵文字ごとにグループ化
    const grouped: Record<string, { emoji: string; count: number; users: typeof reactions }> = {};
    reactions.forEach((r) => {
      if (!grouped[r.emoji]) {
        grouped[r.emoji] = { emoji: r.emoji, count: 0, users: [] };
      }
      grouped[r.emoji].count++;
      grouped[r.emoji].users.push(r);
    });

    return NextResponse.json(Object.values(grouped));
  } catch (error) {
    console.error("Failed to get reactions:", error);
    return NextResponse.json({ error: "Failed to get reactions" }, { status: 500 });
  }
}

// リアクションを追加
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const messageId = parseInt(id);

    if (isNaN(messageId)) {
      return NextResponse.json({ error: "Invalid message ID" }, { status: 400 });
    }

    const body = await request.json();
    const { userId, emoji } = body;

    if (!userId || !emoji) {
      return NextResponse.json({ error: "userId and emoji are required" }, { status: 400 });
    }

    const db = await getDb();

    // メッセージが存在するか確認
    const msg = db.exec("SELECT id FROM messages WHERE id = ?", [messageId]);
    if (msg.length === 0 || msg[0].values.length === 0) {
      return NextResponse.json({ error: "Message not found" }, { status: 404 });
    }

    try {
      db.run(
        "INSERT INTO message_reactions (message_id, user_id, emoji) VALUES (?, ?, ?)",
        [messageId, userId, emoji]
      );
      await saveDb();
    } catch {
      // 既にリアクション済みの場合は削除（トグル）
      db.run(
        "DELETE FROM message_reactions WHERE message_id = ? AND user_id = ? AND emoji = ?",
        [messageId, userId, emoji]
      );
      await saveDb();
      return NextResponse.json({ success: true, action: "removed" });
    }

    return NextResponse.json({ success: true, action: "added" });
  } catch (error) {
    console.error("Failed to add reaction:", error);
    return NextResponse.json({ error: "Failed to add reaction" }, { status: 500 });
  }
}

// リアクションを削除
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const messageId = parseInt(id);

    if (isNaN(messageId)) {
      return NextResponse.json({ error: "Invalid message ID" }, { status: 400 });
    }

    const body = await request.json();
    const { userId, emoji } = body;

    if (!userId || !emoji) {
      return NextResponse.json({ error: "userId and emoji are required" }, { status: 400 });
    }

    const db = await getDb();
    db.run(
      "DELETE FROM message_reactions WHERE message_id = ? AND user_id = ? AND emoji = ?",
      [messageId, userId, emoji]
    );
    await saveDb();

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Failed to remove reaction:", error);
    return NextResponse.json({ error: "Failed to remove reaction" }, { status: 500 });
  }
}
