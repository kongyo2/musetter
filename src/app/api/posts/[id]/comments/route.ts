import { NextRequest, NextResponse } from 'next/server';
import { getDb, saveDb } from '@/lib/db';
import { sanitizeContent, isValidPostContent } from '@/lib/sanitize';
import { createNotification } from '@/lib/models/notification';

// 数値IDの検証ヘルパー
function validateId(id: string): number | null {
  const num = parseInt(id);
  if (isNaN(num) || num <= 0) return null;
  return num;
}

// 返信一覧を取得
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const postId = validateId(id);
    if (!postId) {
      return NextResponse.json({ error: 'Invalid post ID' }, { status: 400 });
    }

    const { searchParams } = new URL(request.url);
    const userId = searchParams.get('userId');
    const userIdNum = userId ? parseInt(userId) : null;

    const db = await getDb();
    
    // 投稿が存在するか確認
    const postCheck = db.exec('SELECT id FROM posts WHERE id = ?', [postId]);
    if (postCheck.length === 0 || postCheck[0].values.length === 0) {
      return NextResponse.json({ error: 'Post not found' }, { status: 404 });
    }

    // 返信一覧を取得（認証バッジユーザーを優先表示）
    const result = db.exec(`
      SELECT 
        c.id,
        c.content,
        c.created_at,
        c.user_id,
        c.likes_count,
        c.retweets_count,
        c.views_count,
        u.username,
        u.display_name,
        u.avatar_url,
        u.is_verified
      FROM comments c
      JOIN users u ON c.user_id = u.id
      WHERE c.post_id = ?
      ORDER BY u.is_verified DESC, c.likes_count DESC, c.created_at ASC
    `, [postId]);

    if (result.length === 0) {
      return NextResponse.json([]);
    }

    const columns = result[0].columns;
    const comments = result[0].values.map((row: any) => {
      const comment: Record<string, unknown> = {};
      columns.forEach((col, idx) => {
        comment[col] = row[idx];
      });
      // カウントがnullの場合は0にする
      comment.likes_count = comment.likes_count || 0;
      comment.dislikes_count = comment.dislikes_count || 0;
      comment.retweets_count = comment.retweets_count || 0;
      comment.views_count = comment.views_count || 0;
      return comment;
    });

    // ユーザーの状態を取得
    if (userIdNum) {
      const commentIds = comments.map(c => c.id as number);
      if (commentIds.length > 0) {
        const placeholders = commentIds.map(() => '?').join(',');
        const params: (number | string)[] = [userIdNum, ...commentIds];
        
        // いいね状態
        const likesResult = db.exec(
          `SELECT comment_id FROM comment_likes WHERE user_id = ? AND comment_id IN (${placeholders})`,
          params
        );
        const likedCommentIds = new Set<number>(
          likesResult.length > 0 ? likesResult[0].values.map(v => v[0] as number) : []
        );
        
        // リツイート状態
        const retweetsResult = db.exec(
          `SELECT comment_id FROM comment_retweets WHERE user_id = ? AND comment_id IN (${placeholders})`,
          params
        );
        const retweetedCommentIds = new Set<number>(
          retweetsResult.length > 0 ? retweetsResult[0].values.map(v => v[0] as number) : []
        );
        
        // ブックマーク状態
        const bookmarksResult = db.exec(
          `SELECT comment_id FROM comment_bookmarks WHERE user_id = ? AND comment_id IN (${placeholders})`,
          params
        );
        const bookmarkedCommentIds = new Set<number>(
          bookmarksResult.length > 0 ? bookmarksResult[0].values.map(v => v[0] as number) : []
        );
        
        // タタナイ状態
        let dislikedCommentIds = new Set<number>();
        try {
          // テーブルが存在しない場合は作成
          db.run(`
            CREATE TABLE IF NOT EXISTS comment_dislikes (
              id INTEGER PRIMARY KEY AUTOINCREMENT,
              comment_id INTEGER NOT NULL,
              user_id INTEGER NOT NULL,
              created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
              UNIQUE(comment_id, user_id),
              FOREIGN KEY (comment_id) REFERENCES comments(id) ON DELETE CASCADE,
              FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
            )
          `);
          const dislikesResult = db.exec(
            `SELECT comment_id FROM comment_dislikes WHERE user_id = ? AND comment_id IN (${placeholders})`,
            params
          );
          dislikedCommentIds = new Set<number>(
            dislikesResult.length > 0 ? dislikesResult[0].values.map(v => v[0] as number) : []
          );
        } catch {
          // エラー時は空のSetを使用
        }
        
        comments.forEach(comment => {
          comment.isLiked = likedCommentIds.has(comment.id as number);
          comment.isDisliked = dislikedCommentIds.has(comment.id as number);
          comment.isRetweeted = retweetedCommentIds.has(comment.id as number);
          comment.isBookmarked = bookmarkedCommentIds.has(comment.id as number);
        });
      }
    }
    
    // 閲覧数を増やす
    const commentIds = comments.map(c => c.id as number);
    if (commentIds.length > 0) {
      const placeholders = commentIds.map(() => '?').join(',');
      db.run(`UPDATE comments SET views_count = views_count + 1 WHERE id IN (${placeholders})`, commentIds);
      await saveDb();
    }

    return NextResponse.json(comments);
  } catch (error) {
    console.error('Get comments error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

// 返信を投稿
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    // JWTトークンから認証済みユーザーを取得
    const { verifyAccessToken, requireCSRF } = await import("@/lib/middleware/auth");
    const { checkRateLimit, rateLimitPresets } = await import("@/lib/rateLimit");
    
    // CSRF検証
    const csrfError = requireCSRF(request);
    if (csrfError) return csrfError;
    
    const authUser = await verifyAccessToken(request);
    if (!authUser) {
      return NextResponse.json({ error: "認証が必要です" }, { status: 401 });
    }

    // レート制限チェック
    const rateLimit = checkRateLimit(`comment:${authUser.userId}`, rateLimitPresets.post);
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: 'コメントが多すぎます。しばらく待ってから再試行してください。' },
        { status: 429 }
      );
    }

    const { id } = await params;
    const postId = validateId(id);
    if (!postId) {
      return NextResponse.json({ error: 'Invalid post ID' }, { status: 400 });
    }

    const body = await request.json();
    const { content } = body;

    // 認証済みユーザーのIDを使用
    const userId = authUser.userId;

    if (!content || typeof content !== 'string') {
      return NextResponse.json({ error: 'Content is required' }, { status: 400 });
    }

    // コンテンツのサニタイズと検証
    const sanitizedContent = sanitizeContent(content);
    if (!isValidPostContent(sanitizedContent)) {
      return NextResponse.json({ error: 'Content must be between 1 and 280 characters' }, { status: 400 });
    }

    const db = await getDb();

    // 投稿が存在するか確認
    const postCheck = db.exec('SELECT id FROM posts WHERE id = ?', [postId]);
    if (postCheck.length === 0 || postCheck[0].values.length === 0) {
      return NextResponse.json({ error: 'Post not found' }, { status: 404 });
    }

    // ユーザーが存在するか確認
    const userCheck = db.exec('SELECT id FROM users WHERE id = ?', [userId]);
    if (userCheck.length === 0 || userCheck[0].values.length === 0) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 });
    }

    // 返信を作成
    db.run(
      'INSERT INTO comments (user_id, post_id, content) VALUES (?, ?, ?)',
      [userId, postId, sanitizedContent]
    );

    // 投稿のコメント数を更新
    db.run(
      'UPDATE posts SET comments_count = comments_count + 1 WHERE id = ?',
      [postId]
    );

    // 投稿者に通知を送る & コイン報酬を付与
    const postOwnerResult = db.exec('SELECT user_id FROM posts WHERE id = ?', [postId]);
    if (postOwnerResult.length > 0 && postOwnerResult[0].values.length > 0) {
      const postOwnerId = postOwnerResult[0].values[0][0] as number;
      const commentIdResult = db.exec('SELECT MAX(id) FROM comments');
      const commentId = commentIdResult[0]?.values[0]?.[0] as number;
      await createNotification(postOwnerId, userId, 'reply', postId, commentId);
      
      // 投稿者にコメント報酬を付与（自分自身へのコメントは除外、同じユーザーからの重複報酬も除外）
      if (postOwnerId !== userId) {
        try {
          const { addCoins, hasReceivedReward } = await import('@/lib/models/wallet');
          const { COIN_REWARDS, TRANSACTION_TYPES } = await import('@/lib/db/schema-economy');
          
          // この投稿に対してこのユーザーからのコメント報酬を既に受け取っていないかチェック
          const alreadyRewarded = await hasReceivedReward(postOwnerId, TRANSACTION_TYPES.COMMENT_REWARD, userId, postId);
          
          if (!alreadyRewarded) {
            await addCoins(postOwnerId, COIN_REWARDS.RECEIVED_COMMENT, TRANSACTION_TYPES.COMMENT_REWARD, 'コメント報酬', userId, postId);
          }
        } catch (e) {
          console.error('Failed to add comment reward:', e);
        }
      }
    }

    await saveDb();

    // 作成した返信を取得
    const result = db.exec(`
      SELECT 
        c.id,
        c.content,
        c.created_at,
        c.user_id,
        u.username,
        u.display_name,
        u.avatar_url
      FROM comments c
      JOIN users u ON c.user_id = u.id
      WHERE c.id = (SELECT MAX(id) FROM comments)
    `);

    if (result.length === 0 || result[0].values.length === 0) {
      return NextResponse.json({ error: 'Failed to create comment' }, { status: 500 });
    }

    const columns = result[0].columns;
    const row = result[0].values[0];
    const comment: Record<string, unknown> = {};
    columns.forEach((col, idx) => {
      comment[col] = row[idx];
    });

    return NextResponse.json(comment, { status: 201 });
  } catch (error) {
    console.error('Create comment error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
