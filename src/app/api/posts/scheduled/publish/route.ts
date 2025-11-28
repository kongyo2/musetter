import { NextResponse } from "next/server";
import { getDb, saveDb } from "@/lib/db";

// 予約投稿を公開するエンドポイント（cronジョブから呼び出し）
export async function POST() {
  try {
    const db = await getDb();
    const now = new Date().toISOString();

    // 公開すべき予約投稿を取得
    const result = db.exec(
      `SELECT id, user_id, content, image_url, quote_post_id, scheduled_at
       FROM posts 
       WHERE is_published = 0 
       AND scheduled_at IS NOT NULL 
       AND scheduled_at <= ?
       ORDER BY scheduled_at ASC`,
      [now]
    );

    if (result.length === 0 || result[0].values.length === 0) {
      return NextResponse.json({ message: "No posts to publish", count: 0 });
    }

    let publishedCount = 0;

    for (const row of result[0].values) {
      const postId = row[0] as number;

      // 投稿を公開状態に更新
      db.run(
        `UPDATE posts SET is_published = 1, created_at = ? WHERE id = ?`,
        [now, postId]
      );

      publishedCount++;
    }

    await saveDb();

    return NextResponse.json({
      message: `Published ${publishedCount} scheduled posts`,
      count: publishedCount,
    });
  } catch (error) {
    console.error("Publish scheduled posts error:", error);
    return NextResponse.json(
      { error: "Failed to publish scheduled posts" },
      { status: 500 }
    );
  }
}

// 予約投稿の状態を確認（デバッグ用）
export async function GET() {
  try {
    const db = await getDb();
    const now = new Date().toISOString();

    const pendingResult = db.exec(
      `SELECT COUNT(*) FROM posts WHERE is_published = 0 AND scheduled_at IS NOT NULL`
    );
    const pendingCount = pendingResult[0]?.values[0]?.[0] as number || 0;

    const dueResult = db.exec(
      `SELECT COUNT(*) FROM posts WHERE is_published = 0 AND scheduled_at IS NOT NULL AND scheduled_at <= ?`,
      [now]
    );
    const dueCount = dueResult[0]?.values[0]?.[0] as number || 0;

    return NextResponse.json({
      pendingScheduledPosts: pendingCount,
      dueForPublishing: dueCount,
      currentTime: now,
    });
  } catch (error) {
    console.error("Get scheduled posts status error:", error);
    return NextResponse.json(
      { error: "Failed to get scheduled posts status" },
      { status: 500 }
    );
  }
}
