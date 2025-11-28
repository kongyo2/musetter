import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getQuotedPostsByIds } from "@/lib/models/post";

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
    const userId = searchParams.get("userId");
    const userIdNum = userId ? parseInt(userId) : undefined;
    const sort = searchParams.get("sort") || "relevant";

    const db = await getDb();

    // ソート順を決定
    const orderBy = sort === "latest" 
      ? "p.created_at DESC" 
      : "(p.likes_count + p.retweets_count + p.comments_count) DESC, p.created_at DESC";

    // この投稿を引用している投稿を取得
    const result = db.exec(
      `
      SELECT 
        p.id,
        p.content,
        p.image_url,
        p.quote_post_id,
        p.likes_count,
        p.comments_count,
        p.views_count,
        p.retweets_count,
        p.created_at,
        u.username,
        u.display_name,
        u.avatar_url
      FROM posts p
      JOIN users u ON p.user_id = u.id
      WHERE p.quote_post_id = ?
      ORDER BY ${orderBy}
    `,
      [postId]
    );

    if (result.length === 0) {
      return NextResponse.json([]);
    }

    const columns = result[0].columns;
    const posts = result[0].values.map((row: unknown[]) => {
      const post: Record<string, unknown> = {};
      columns.forEach((col, idx) => {
        post[col] = row[idx];
      });
      return post;
    });

    // 引用投稿のデータを取得
    const quotePostIds = posts
      .filter((p) => p.quote_post_id)
      .map((p) => p.quote_post_id as number);

    if (quotePostIds.length > 0) {
      const quotedPostsMap = await getQuotedPostsByIds(quotePostIds);
      posts.forEach((post) => {
        if (post.quote_post_id) {
          post.quoted_post = quotedPostsMap.get(post.quote_post_id as number) || null;
        }
      });
    }

    // ユーザーIDがある場合、いいね・ブックマーク状態を取得
    if (userIdNum && !isNaN(userIdNum) && userIdNum > 0) {
      const postIds = posts.map((p) => p.id as number);
      const placeholders = postIds.map(() => "?").join(",");

      // いいね状態を取得
      const likesResult = db.exec(
        `SELECT post_id FROM likes WHERE user_id = ? AND post_id IN (${placeholders})`,
        [userIdNum, ...postIds]
      );
      const likedPostIds = new Set(
        likesResult.length > 0 ? likesResult[0].values.map((v) => v[0]) : []
      );

      // ブックマーク状態を取得
      const bookmarksResult = db.exec(
        `SELECT post_id FROM bookmarks WHERE user_id = ? AND post_id IN (${placeholders})`,
        [userIdNum, ...postIds]
      );
      const bookmarkedPostIds = new Set(
        bookmarksResult.length > 0 ? bookmarksResult[0].values.map((v) => v[0]) : []
      );

      // リツイート状態を取得
      const retweetsResult = db.exec(
        `SELECT post_id FROM retweets WHERE user_id = ? AND post_id IN (${placeholders})`,
        [userIdNum, ...postIds]
      );
      const retweetedPostIds = new Set(
        retweetsResult.length > 0 ? retweetsResult[0].values.map((v) => v[0]) : []
      );

      posts.forEach((post) => {
        post.isLiked = likedPostIds.has(post.id as number);
        post.isBookmarked = bookmarkedPostIds.has(post.id as number);
        post.isRetweeted = retweetedPostIds.has(post.id as number);
      });
    }

    return NextResponse.json(posts);
  } catch (error) {
    console.error("Get quotes error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
