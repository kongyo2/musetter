import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { checkRateLimit, rateLimitPresets } from '@/lib/rateLimit';

// LIKE句用のエスケープ関数
function escapeLikePattern(str: string): string {
  return str.replace(/[%_\\]/g, '\\$&');
}

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const query = searchParams.get('q');
    const type = searchParams.get('type') || 'top'; // top, latest, accounts, media
    const userId = searchParams.get('userId');

    if (!query || query.trim().length === 0) {
      return NextResponse.json({ posts: [], users: [] });
    }

    // レート制限チェック
    const clientIp = request.headers.get("x-forwarded-for")?.split(",")[0] || "unknown";
    const rateLimit = checkRateLimit(`search:${clientIp}`, rateLimitPresets.search);
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: "検索が多すぎます。しばらく待ってから再試行してください。" },
        { status: 429 }
      );
    }

    const db = await getDb();
    // LIKE句の特殊文字をエスケープ
    const escapedQuery = escapeLikePattern(query);
    const searchTerm = `%${escapedQuery}%`;
    const userIdNum = userId ? parseInt(userId) : undefined;

    // ユーザー検索
    const usersResult = db.exec(`
      SELECT id, username, display_name, avatar_url, bio
      FROM users
      WHERE username LIKE ? OR display_name LIKE ? OR bio LIKE ?
      LIMIT 5
    `, [searchTerm, searchTerm, searchTerm]);

    const users = usersResult.length > 0
      ? usersResult[0].values.map((row) => ({
          id: row[0],
          username: row[1],
          display_name: row[2],
          avatar_url: row[3],
          bio: row[4],
        }))
      : [];

    // 投稿検索
    let postsQuery = `
      SELECT 
        p.id, p.user_id, p.content, p.image_url, p.likes_count, 
        p.comments_count, p.views_count, p.retweets_count, p.created_at,
        u.username, u.display_name, u.avatar_url
      FROM posts p
      JOIN users u ON p.user_id = u.id
      WHERE p.content LIKE ?
    `;

    if (type === 'media') {
      postsQuery += " AND p.image_url IS NOT NULL AND p.image_url != ''";
    }

    if (type === 'latest') {
      postsQuery += ' ORDER BY p.created_at DESC';
    } else {
      // top: エンゲージメント順
      postsQuery += ' ORDER BY (p.likes_count + p.retweets_count + p.comments_count) DESC, p.created_at DESC';
    }

    postsQuery += ' LIMIT 50';

    const postsResult = db.exec(postsQuery, [searchTerm]);

    let posts = postsResult.length > 0
      ? postsResult[0].values.map((row) => ({
          id: row[0],
          user_id: row[1],
          content: row[2],
          image_url: row[3],
          likes_count: row[4],
          comments_count: row[5],
          views_count: row[6],
          retweets_count: row[7],
          created_at: row[8],
          username: row[9],
          display_name: row[10],
          avatar_url: row[11],
        }))
      : [];

    // ユーザーのいいね・ブックマーク・リツイート状態を取得
    if (userIdNum && posts.length > 0) {
      const postIds = posts.map(p => p.id);
      const placeholders = postIds.map(() => '?').join(',');

      const likesResult = db.exec(
        `SELECT post_id FROM likes WHERE user_id = ? AND post_id IN (${placeholders})`,
        [userIdNum, ...postIds]
      );
      const likedPostIds = new Set(
        likesResult.length > 0 ? likesResult[0].values.map(v => v[0]) : []
      );

      const bookmarksResult = db.exec(
        `SELECT post_id FROM bookmarks WHERE user_id = ? AND post_id IN (${placeholders})`,
        [userIdNum, ...postIds]
      );
      const bookmarkedPostIds = new Set(
        bookmarksResult.length > 0 ? bookmarksResult[0].values.map(v => v[0]) : []
      );

      const retweetsResult = db.exec(
        `SELECT post_id FROM retweets WHERE user_id = ? AND post_id IN (${placeholders})`,
        [userIdNum, ...postIds]
      );
      const retweetedPostIds = new Set(
        retweetsResult.length > 0 ? retweetsResult[0].values.map(v => v[0]) : []
      );

      posts = posts.map(post => ({
        ...post,
        isLiked: likedPostIds.has(post.id),
        isBookmarked: bookmarkedPostIds.has(post.id),
        isRetweeted: retweetedPostIds.has(post.id),
      }));
    }

    return NextResponse.json({ posts, users });
  } catch (error) {
    console.error('Search error:', error);
    return NextResponse.json({ error: 'Search failed' }, { status: 500 });
  }
}
