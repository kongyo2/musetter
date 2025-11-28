import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const userId = parseInt(id);

    const db = await getDb();

    // ユーザーがいいねした投稿を取得
    const result = db.exec(`
      SELECT 
        p.id,
        p.user_id,
        p.content,
        p.image_url,
        p.created_at,
        p.likes_count,
        p.comments_count,
        p.views_count,
        p.retweets_count,
        p.quote_post_id,
        u.username,
        u.display_name,
        u.avatar_url
      FROM likes l
      JOIN posts p ON l.post_id = p.id
      JOIN users u ON p.user_id = u.id
      WHERE l.user_id = ?
      ORDER BY l.created_at DESC
    `, [userId]);

    if (result.length === 0) {
      return NextResponse.json([]);
    }

    const columns = result[0].columns;
    const posts = result[0].values.map((row: unknown[]) => {
      const obj: Record<string, unknown> = {};
      columns.forEach((col: string, idx: number) => {
        obj[col] = row[idx];
      });
      return obj;
    });

    return NextResponse.json(posts);
  } catch (error) {
    console.error("Get user likes error:", error);
    return NextResponse.json({ error: "Failed to get likes" }, { status: 500 });
  }
}
