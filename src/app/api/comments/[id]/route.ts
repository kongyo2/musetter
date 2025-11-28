import { NextRequest, NextResponse } from 'next/server';
import { getDb, saveDb } from '@/lib/db';

// グローバル型定義
declare global {
  // eslint-disable-next-line no-var
  var __commentViewCache: Map<string, boolean> | undefined;
}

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
    const commentId = validateId(id);
    if (!commentId) {
      return NextResponse.json({ error: 'Invalid comment ID' }, { status: 400 });
    }

    const { searchParams } = new URL(request.url);
    const userId = searchParams.get('userId');
    const userIdNum = userId ? parseInt(userId) : null;

    const db = await getDb();
    const result = db.exec(`
      SELECT 
        c.id,
        c.content,
        c.created_at,
        c.user_id,
        c.post_id,
        c.likes_count,
        c.retweets_count,
        c.views_count,
        u.username,
        u.display_name,
        u.avatar_url
      FROM comments c
      JOIN users u ON c.user_id = u.id
      WHERE c.id = ?
    `, [commentId]);

    if (result.length === 0 || result[0].values.length === 0) {
      return NextResponse.json({ error: 'Comment not found' }, { status: 404 });
    }

    const columns = result[0].columns;
    const row = result[0].values[0];
    const comment: Record<string, unknown> = {};
    columns.forEach((col, idx) => {
      comment[col] = row[idx];
    });

    // カウントがnullの場合は0にする
    comment.likes_count = comment.likes_count || 0;
    comment.retweets_count = comment.retweets_count || 0;
    comment.views_count = comment.views_count || 0;

    // 元の投稿情報を取得
    const postResult = db.exec(`
      SELECT 
        p.id,
        p.content,
        p.created_at,
        p.likes_count,
        p.comments_count,
        p.views_count,
        p.retweets_count,
        u.username,
        u.display_name,
        u.avatar_url
      FROM posts p
      JOIN users u ON p.user_id = u.id
      WHERE p.id = ?
    `, [comment.post_id as number]);

    if (postResult.length > 0 && postResult[0].values.length > 0) {
      const postColumns = postResult[0].columns;
      const postRow = postResult[0].values[0];
      const parentPost: Record<string, unknown> = {};
      postColumns.forEach((col, idx) => {
        parentPost[col] = postRow[idx];
      });
      comment.parent_post = parentPost;
    }

    // ユーザーの状態を取得
    if (userIdNum) {
      const likeResult = db.exec(
        'SELECT id FROM comment_likes WHERE comment_id = ? AND user_id = ?',
        [commentId, userIdNum]
      );
      comment.isLiked = likeResult.length > 0 && likeResult[0].values.length > 0;

      const retweetResult = db.exec(
        'SELECT id FROM comment_retweets WHERE comment_id = ? AND user_id = ?',
        [commentId, userIdNum]
      );
      comment.isRetweeted = retweetResult.length > 0 && retweetResult[0].values.length > 0;

      const bookmarkResult = db.exec(
        'SELECT id FROM comment_bookmarks WHERE comment_id = ? AND user_id = ?',
        [commentId, userIdNum]
      );
      comment.isBookmarked = bookmarkResult.length > 0 && bookmarkResult[0].values.length > 0;
    }

    // 閲覧数を増やす（レート制限付き）
    const clientIp = request.headers.get("x-forwarded-for")?.split(",")[0] || "unknown";
    const viewKey = `comment-view:${commentId}:${clientIp}`;
    const viewedRecently = globalThis.__commentViewCache?.get(viewKey);
    
    if (!viewedRecently) {
      db.run('UPDATE comments SET views_count = views_count + 1 WHERE id = ?', [commentId]);
      await saveDb();
      
      // 簡易的なビューキャッシュ（5分間）
      if (!globalThis.__commentViewCache) {
        globalThis.__commentViewCache = new Map();
      }
      globalThis.__commentViewCache.set(viewKey, true);
      setTimeout(() => globalThis.__commentViewCache?.delete(viewKey), 5 * 60 * 1000);
    }

    return NextResponse.json(comment);
  } catch (error) {
    console.error('Get comment error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
