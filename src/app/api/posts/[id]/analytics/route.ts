import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";

// ポストのアナリティクスを取得
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const postId = parseInt(id);

    const db = await getDb();

    // 投稿の基本情報
    const postResult = db.exec(`
      SELECT 
        p.id,
        p.content,
        p.views_count,
        p.likes_count,
        p.comments_count,
        p.retweets_count,
        p.bookmarks_count,
        p.created_at,
        u.username,
        u.display_name
      FROM posts p
      JOIN users u ON p.user_id = u.id
      WHERE p.id = ${postId}
    `);

    if (postResult.length === 0 || postResult[0].values.length === 0) {
      return NextResponse.json({ error: "Post not found" }, { status: 404 });
    }

    const row = postResult[0].values[0];
    const columns = postResult[0].columns;

    const post: Record<string, unknown> = {};
    columns.forEach((col, i) => {
      post[col] = row[i];
    });

    // エンゲージメント率を計算
    const views = (post.views_count as number) || 1;
    const engagements = 
      ((post.likes_count as number) || 0) + 
      ((post.comments_count as number) || 0) + 
      ((post.retweets_count as number) || 0) +
      ((post.bookmarks_count as number) || 0);
    
    const engagementRate = ((engagements / views) * 100).toFixed(2);

    return NextResponse.json({
      post,
      analytics: {
        impressions: post.views_count,
        engagements,
        engagementRate: `${engagementRate}%`,
        likes: post.likes_count,
        replies: post.comments_count,
        reposts: post.retweets_count,
        bookmarks: post.bookmarks_count,
        profileVisits: Math.floor(Math.random() * 50), // ダミーデータ
        linkClicks: Math.floor(Math.random() * 20), // ダミーデータ
      },
    });
  } catch (error) {
    console.error("Analytics error:", error);
    return NextResponse.json({ error: "Failed to get analytics" }, { status: 500 });
  }
}
