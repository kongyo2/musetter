import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { verifyAccessToken } from "@/lib/middleware/auth";

export async function GET(request: NextRequest) {
  try {
    // JWTトークンから認証済みユーザーを取得
    const authUser = await verifyAccessToken(request);
    if (!authUser) {
      return NextResponse.json({ error: "認証が必要です" }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const userId = searchParams.get('userId');

    // 認証済みユーザーと一致するか確認
    if (!userId || parseInt(userId) !== authUser.userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
    }

    const userIdNum = parseInt(userId);
    const db = await getDb();
    
    // 投稿のブックマークを取得
    const postsResult = db.exec(`
      SELECT 
        p.id,
        p.content,
        p.image_url,
        p.likes_count,
        p.comments_count,
        p.views_count,
        p.retweets_count,
        p.created_at,
        u.id as user_id,
        u.username,
        u.display_name,
        u.avatar_url,
        b.created_at as bookmarked_at,
        'post' as type
      FROM bookmarks b
      JOIN posts p ON b.post_id = p.id
      JOIN users u ON p.user_id = u.id
      WHERE b.user_id = ?
    `, [userIdNum]);

    // コメントのブックマークを取得
    const commentsResult = db.exec(`
      SELECT 
        c.id,
        c.content,
        NULL as image_url,
        c.likes_count,
        0 as comments_count,
        c.views_count,
        c.retweets_count,
        c.created_at,
        u.id as user_id,
        u.username,
        u.display_name,
        u.avatar_url,
        cb.created_at as bookmarked_at,
        'comment' as type,
        c.post_id as parent_post_id
      FROM comment_bookmarks cb
      JOIN comments c ON cb.comment_id = c.id
      JOIN users u ON c.user_id = u.id
      WHERE cb.user_id = ?
    `, [userIdNum]);

    const items: any[] = [];

    // 投稿を追加
    if (postsResult.length > 0) {
      const columns = postsResult[0].columns;
      postsResult[0].values.forEach(row => {
        const post: any = {};
        columns.forEach((col, idx) => {
          post[col] = row[idx];
        });
        items.push(post);
      });
    }

    // コメントを追加
    if (commentsResult.length > 0) {
      const columns = commentsResult[0].columns;
      commentsResult[0].values.forEach(row => {
        const comment: any = {};
        columns.forEach((col, idx) => {
          comment[col] = row[idx];
        });
        // カウントがnullの場合は0にする
        comment.likes_count = comment.likes_count || 0;
        comment.retweets_count = comment.retweets_count || 0;
        comment.views_count = comment.views_count || 0;
        items.push(comment);
      });
    }

    // ブックマーク日時でソート
    items.sort((a, b) => new Date(b.bookmarked_at).getTime() - new Date(a.bookmarked_at).getTime());

    // いいね状態を取得（投稿）
    const postIds = items.filter(i => i.type === 'post').map(i => i.id);
    const likedPostIds = new Set<number>();
    const retweetedPostIds = new Set<number>();
    
    if (postIds.length > 0) {
      const placeholders = postIds.map(() => '?').join(',');
      const likesResult = db.exec(
        `SELECT post_id FROM likes WHERE user_id = ? AND post_id IN (${placeholders})`,
        [userIdNum, ...postIds]
      );
      if (likesResult.length > 0) {
        likesResult[0].values.forEach(v => likedPostIds.add(v[0] as number));
      }
      
      const retweetsResult = db.exec(
        `SELECT post_id FROM retweets WHERE user_id = ? AND post_id IN (${placeholders})`,
        [userIdNum, ...postIds]
      );
      if (retweetsResult.length > 0) {
        retweetsResult[0].values.forEach(v => retweetedPostIds.add(v[0] as number));
      }
    }

    // いいね状態を取得（コメント）
    const commentIds = items.filter(i => i.type === 'comment').map(i => i.id);
    const likedCommentIds = new Set<number>();
    const retweetedCommentIds = new Set<number>();
    
    if (commentIds.length > 0) {
      const placeholders = commentIds.map(() => '?').join(',');
      const likesResult = db.exec(
        `SELECT comment_id FROM comment_likes WHERE user_id = ? AND comment_id IN (${placeholders})`,
        [userIdNum, ...commentIds]
      );
      if (likesResult.length > 0) {
        likesResult[0].values.forEach(v => likedCommentIds.add(v[0] as number));
      }
      
      const retweetsResult = db.exec(
        `SELECT comment_id FROM comment_retweets WHERE user_id = ? AND comment_id IN (${placeholders})`,
        [userIdNum, ...commentIds]
      );
      if (retweetsResult.length > 0) {
        retweetsResult[0].values.forEach(v => retweetedCommentIds.add(v[0] as number));
      }
    }

    const itemsWithStatus = items.map(item => ({
      ...item,
      isLiked: item.type === 'post' ? likedPostIds.has(item.id) : likedCommentIds.has(item.id),
      isBookmarked: true,
      isRetweeted: item.type === 'post' ? retweetedPostIds.has(item.id) : retweetedCommentIds.has(item.id),
    }));

    return NextResponse.json(itemsWithStatus);
  } catch (error) {
    console.error('Get bookmarks error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
