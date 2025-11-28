import { NextRequest, NextResponse } from "next/server";
import { getDb, saveDb } from "@/lib/db";

// 予約投稿一覧を取得
export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const userId = searchParams.get("userId");

  if (!userId) {
    return NextResponse.json({ error: "userId is required" }, { status: 400 });
  }

  try {
    const db = await getDb();
    const posts = db.exec(`
      SELECT p.*, u.username, u.display_name, u.avatar_url
      FROM posts p
      JOIN users u ON p.user_id = u.id
      WHERE p.user_id = ? AND p.is_published = 0 AND p.scheduled_at IS NOT NULL
      ORDER BY p.scheduled_at ASC
    `, [parseInt(userId)]);

    if (posts.length === 0 || posts[0].values.length === 0) {
      return NextResponse.json([]);
    }

    const columns = posts[0].columns;
    const result = posts[0].values.map((row) => {
      const obj: Record<string, unknown> = {};
      columns.forEach((col, i) => {
        obj[col] = row[i];
      });
      return obj;
    });

    return NextResponse.json(result);
  } catch (error) {
    console.error("Failed to fetch scheduled posts:", error);
    return NextResponse.json({ error: "Failed to fetch scheduled posts" }, { status: 500 });
  }
}

// 予約投稿を削除
export async function DELETE(request: NextRequest) {
  try {
    const { userId, postId } = await request.json();

    if (!userId || !postId) {
      return NextResponse.json({ error: "userId and postId are required" }, { status: 400 });
    }

    const db = await getDb();
    
    // 所有者確認
    const post = db.exec(
      "SELECT user_id FROM posts WHERE id = ? AND is_published = 0",
      [postId]
    );

    if (post.length === 0 || post[0].values.length === 0) {
      return NextResponse.json({ error: "Post not found" }, { status: 404 });
    }

    if (post[0].values[0][0] !== userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
    }

    db.run("DELETE FROM posts WHERE id = ?", [postId]);
    await saveDb();

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Failed to delete scheduled post:", error);
    return NextResponse.json({ error: "Failed to delete scheduled post" }, { status: 500 });
  }
}

// 予約投稿を更新
export async function PUT(request: NextRequest) {
  try {
    const { userId, postId, content, scheduledAt } = await request.json();

    if (!userId || !postId) {
      return NextResponse.json({ error: "userId and postId are required" }, { status: 400 });
    }

    const db = await getDb();
    
    // 所有者確認
    const post = db.exec(
      "SELECT user_id FROM posts WHERE id = ? AND is_published = 0",
      [postId]
    );

    if (post.length === 0 || post[0].values.length === 0) {
      return NextResponse.json({ error: "Post not found" }, { status: 404 });
    }

    if (post[0].values[0][0] !== userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
    }

    const updates: string[] = [];
    const params: (string | number)[] = [];

    if (content !== undefined) {
      updates.push("content = ?");
      params.push(content);
    }

    if (scheduledAt !== undefined) {
      updates.push("scheduled_at = ?");
      params.push(scheduledAt);
    }

    if (updates.length > 0) {
      params.push(postId);
      db.run(`UPDATE posts SET ${updates.join(", ")} WHERE id = ?`, params);
      await saveDb();
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Failed to update scheduled post:", error);
    return NextResponse.json({ error: "Failed to update scheduled post" }, { status: 500 });
  }
}
