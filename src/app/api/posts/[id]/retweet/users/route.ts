import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";

// 数値IDの検証ヘルパー
function validateId(id: string): number | null {
  const num = parseInt(id);
  if (isNaN(num) || num <= 0) return null;
  return num;
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const postId = validateId(id);
    if (!postId) {
      return NextResponse.json({ error: "Invalid post ID" }, { status: 400 });
    }

    const { searchParams } = new URL(request.url);
    const sort = searchParams.get("sort") || "relevant";

    const db = await getDb();

    // ソート順を決定（リツイートの場合は最新順のみ実装）
    const orderBy = sort === "latest" ? "r.created_at DESC" : "r.created_at DESC";

    // この投稿をリツイートしたユーザーを取得
    const result = db.exec(
      `
      SELECT 
        u.id,
        u.username,
        u.display_name,
        u.avatar_url,
        u.bio
      FROM retweets r
      JOIN users u ON r.user_id = u.id
      WHERE r.post_id = ?
      ORDER BY ${orderBy}
    `,
      [postId]
    );

    if (result.length === 0) {
      return NextResponse.json([]);
    }

    const columns = result[0].columns;
    const users = result[0].values.map((row: unknown[]) => {
      const user: Record<string, unknown> = {};
      columns.forEach((col, idx) => {
        user[col] = row[idx];
      });
      return user;
    });

    return NextResponse.json(users);
  } catch (error) {
    console.error("Get retweet users error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
