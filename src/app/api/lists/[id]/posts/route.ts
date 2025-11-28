import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const listId = parseInt(id);
    const { searchParams } = new URL(request.url);
    const userId = searchParams.get("userId");

    const db = await getDb();

    // リストメンバーのIDを取得
    const membersResult = db.exec(
      "SELECT user_id FROM list_members WHERE list_id = ?",
      [listId]
    );

    if (membersResult.length === 0 || membersResult[0].values.length === 0) {
      return NextResponse.json([]);
    }

    const memberIds = membersResult[0].values.map((v) => v[0] as number);
    const placeholders = memberIds.map(() => "?").join(",");

    // メンバーの投稿を取得
    const postsResult = db.exec(`
      SELECT 
        p.id, p.user_id, p.content, p.image_url, p.created_at,
        p.likes_count, p.comments_count, p.views_count, p.retweets_count,
        u.username, u.display_name, u.avatar_url
      FROM posts p
      JOIN users u ON p.user_id = u.id
      WHERE p.user_id IN (${placeholders})
      ORDER BY p.created_at DESC
      LIMIT 50
    `, memberIds);

    if (postsResult.length === 0) {
      return NextResponse.json([]);
    }

    const posts = postsResult[0].values.map((row) => ({
      id: row[0],
      user_id: row[1],
      content: row[2],
      image_url: row[3],
      created_at: row[4],
      likes_count: row[5],
      comments_count: row[6],
      views_count: row[7],
      retweets_count: row[8],
      username: row[9],
      display_name: row[10],
      avatar_url: row[11],
    }));

    // ユーザーの状態を取得
    if (userId) {
      const userIdNum = parseInt(userId);
      const postIds = posts.map((p) => p.id);
      const postPlaceholders = postIds.map(() => "?").join(",");

      // いいね状態
      const likesResult = db.exec(
        `SELECT post_id FROM likes WHERE user_id = ? AND post_id IN (${postPlaceholders})`,
        [userIdNum, ...postIds]
      );
      const likedIds = new Set(
        likesResult.length > 0 ? likesResult[0].values.map((v) => v[0]) : []
      );

      // ブックマーク状態
      const bookmarksResult = db.exec(
        `SELECT post_id FROM bookmarks WHERE user_id = ? AND post_id IN (${postPlaceholders})`,
        [userIdNum, ...postIds]
      );
      const bookmarkedIds = new Set(
        bookmarksResult.length > 0 ? bookmarksResult[0].values.map((v) => v[0]) : []
      );

      // リツイート状態
      const retweetsResult = db.exec(
        `SELECT post_id FROM retweets WHERE user_id = ? AND post_id IN (${postPlaceholders})`,
        [userIdNum, ...postIds]
      );
      const retweetedIds = new Set(
        retweetsResult.length > 0 ? retweetsResult[0].values.map((v) => v[0]) : []
      );

      posts.forEach((post: any) => {
        post.isLiked = likedIds.has(post.id);
        post.isBookmarked = bookmarkedIds.has(post.id);
        post.isRetweeted = retweetedIds.has(post.id);
      });
    }

    return NextResponse.json(posts);
  } catch (error) {
    console.error("Get list posts error:", error);
    return NextResponse.json({ error: "Failed to get posts" }, { status: 500 });
  }
}
