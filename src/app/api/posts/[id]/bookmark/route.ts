import { NextRequest, NextResponse } from 'next/server';
import { addBookmark, removeBookmark, isBookmarked } from '@/lib/models/bookmark';
import { verifyAccessToken } from "@/lib/middleware/auth";

// 数値IDの検証ヘルパー
function validateId(id: string): number | null {
  const num = parseInt(id);
  if (isNaN(num) || num <= 0) return null;
  return num;
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    // JWTトークンから認証済みユーザーを取得
    const authUser = await verifyAccessToken(request);
    if (!authUser) {
      return NextResponse.json({ error: "認証が必要です" }, { status: 401 });
    }

    const { id } = await params;
    const postId = validateId(id);
    if (!postId) {
      return NextResponse.json({ error: 'Invalid post ID' }, { status: 400 });
    }

    // 認証済みユーザーのIDを使用
    const userId = authUser.userId;

    const success = await addBookmark(userId, postId);
    if (success) {
      // ブックマーク報酬を付与（自分の投稿は除外、重複も除外）
      try {
        const { getDb } = await import('@/lib/db');
        const db = await getDb();
        const postResult = db.exec('SELECT user_id FROM posts WHERE id = ?', [postId]);
        const postOwnerId = postResult[0]?.values[0]?.[0] as number | undefined;
        
        // 自分の投稿でない場合のみ報酬付与
        if (postOwnerId && postOwnerId !== userId) {
          const { addCoins, hasReceivedReward } = await import('@/lib/models/wallet');
          const { COIN_REWARDS, TRANSACTION_TYPES } = await import('@/lib/db/schema-economy');
          
          // この投稿へのブックマーク報酬を既に受け取っていないかチェック
          const alreadyRewarded = await hasReceivedReward(userId, TRANSACTION_TYPES.BOOKMARK_REWARD, undefined, postId);
          
          if (!alreadyRewarded) {
            await addCoins(userId, COIN_REWARDS.BOOKMARK_POST, TRANSACTION_TYPES.BOOKMARK_REWARD, 'ブックマーク報酬', undefined, postId);
          }
        }
      } catch (e) {
        console.error('Failed to add bookmark reward:', e);
      }
      return NextResponse.json({ success: true, bookmarked: true });
    }
    return NextResponse.json({ error: 'Already bookmarked' }, { status: 400 });
  } catch (error) {
    console.error('Bookmark error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    // JWTトークンから認証済みユーザーを取得
    const authUser = await verifyAccessToken(request);
    if (!authUser) {
      return NextResponse.json({ error: "認証が必要です" }, { status: 401 });
    }

    const { id } = await params;
    const postId = validateId(id);
    if (!postId) {
      return NextResponse.json({ error: 'Invalid post ID' }, { status: 400 });
    }

    // 認証済みユーザーのIDを使用
    const userId = authUser.userId;

    await removeBookmark(userId, postId);
    return NextResponse.json({ success: true, bookmarked: false });
  } catch (error) {
    console.error('Remove bookmark error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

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
    const userIdStr = searchParams.get('userId');

    if (!userIdStr) {
      return NextResponse.json({ error: 'User ID required' }, { status: 400 });
    }

    const userId = validateId(userIdStr);
    if (!userId) {
      return NextResponse.json({ error: 'Invalid user ID' }, { status: 400 });
    }

    const bookmarked = await isBookmarked(userId, postId);
    return NextResponse.json({ bookmarked });
  } catch (error) {
    console.error('Check bookmark error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
