import { NextRequest, NextResponse } from "next/server";
import { addLike, removeLike, hasUserLiked } from "@/lib/models/like";
import { createNotification } from "@/lib/models/notification";
import { getDb } from "@/lib/db";
import { verifyAccessToken } from "@/lib/middleware/auth";
import { checkRateLimit, rateLimitPresets } from "@/lib/rateLimit";

// 数値IDの検証ヘルパー
function validateId(id: string): number | null {
  const num = parseInt(id);
  if (isNaN(num) || num <= 0) return null;
  return num;
}

// いいねを追加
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
      return NextResponse.json({ error: "Invalid post ID" }, { status: 400 });
    }

    // レート制限チェック
    const rateLimit = checkRateLimit(`like:${authUser.userId}`, rateLimitPresets.engagement);
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: "操作が多すぎます。しばらく待ってから再試行してください。" },
        { status: 429 }
      );
    }

    // 認証済みユーザーのIDを使用
    const userId = authUser.userId;

    // タタナイしている場合は削除
    const db = await getDb();
    const dislikeExists = db.exec(
      "SELECT id FROM dislikes WHERE user_id = ? AND post_id = ?",
      [userId, postId]
    );
    if (dislikeExists.length > 0 && dislikeExists[0].values.length > 0) {
      db.run("DELETE FROM dislikes WHERE user_id = ? AND post_id = ?", [userId, postId]);
      db.run("UPDATE posts SET dislikes_count = dislikes_count - 1 WHERE id = ? AND dislikes_count > 0", [postId]);
      const { saveDb } = await import('@/lib/db');
      await saveDb();
    }

    const success = await addLike(userId, postId);

    if (!success) {
      return NextResponse.json(
        { error: "Already liked", liked: true },
        { status: 400 }
      );
    }

    // 投稿者に通知を送る & コイン報酬を付与
    const postResult = db.exec("SELECT user_id, likes_count FROM posts WHERE id = ?", [postId]);
    if (postResult.length > 0 && postResult[0].values.length > 0) {
      const postOwnerId = postResult[0].values[0][0] as number;
      const likesCount = (postResult[0].values[0][1] as number) || 0;
      await createNotification(postOwnerId, userId, "like", postId);
      
      // 投稿者にいいね報酬を付与（自分自身へのいいねは除外、同じ投稿への重複報酬も除外）
      if (postOwnerId !== userId) {
        try {
          const { addCoins, hasReceivedReward } = await import('@/lib/models/wallet');
          const { COIN_REWARDS, TRANSACTION_TYPES } = await import('@/lib/db/schema-economy');
          
          // この投稿に対してこのユーザーからの報酬を既に受け取っていないかチェック
          const alreadyRewarded = await hasReceivedReward(postOwnerId, TRANSACTION_TYPES.LIKE_REWARD, userId, postId);
          
          if (!alreadyRewarded) {
            await addCoins(postOwnerId, COIN_REWARDS.RECEIVED_LIKE, TRANSACTION_TYPES.LIKE_REWARD, 'いいね報酬', userId, postId);
          }
          
          // バズボーナス（マイルストーン達成時）- これは1回のみなのでチェック
          const newLikesCount = likesCount + 1;
          if (newLikesCount === 1) {
            const hasFirst = await hasReceivedReward(postOwnerId, TRANSACTION_TYPES.FIRST_LIKE_BONUS, undefined, postId);
            if (!hasFirst) {
              await addCoins(postOwnerId, COIN_REWARDS.FIRST_LIKE, TRANSACTION_TYPES.FIRST_LIKE_BONUS, '🎉 初いいねボーナス！', undefined, postId);
            }
          } else if (newLikesCount === 10) {
            const has10 = await hasReceivedReward(postOwnerId, TRANSACTION_TYPES.VIRAL_POST_BONUS, undefined, postId);
            if (!has10) {
              await addCoins(postOwnerId, COIN_REWARDS.VIRAL_POST_10, TRANSACTION_TYPES.VIRAL_POST_BONUS, '🔥 10いいね達成ボーナス！', undefined, postId);
            }
          } else if (newLikesCount === 50) {
            // 50いいねボーナスは別のタイプで管理
            const has50 = await hasReceivedReward(postOwnerId, 'viral_50_bonus', undefined, postId);
            if (!has50) {
              await addCoins(postOwnerId, COIN_REWARDS.VIRAL_POST_50, 'viral_50_bonus', '💥 50いいね達成ボーナス！', undefined, postId);
            }
          } else if (newLikesCount === 100) {
            const has100 = await hasReceivedReward(postOwnerId, 'viral_100_bonus', undefined, postId);
            if (!has100) {
              await addCoins(postOwnerId, COIN_REWARDS.VIRAL_POST_100, 'viral_100_bonus', '🚀 100いいね達成ボーナス！', undefined, postId);
            }
          }
        } catch (e) {
          console.error('Failed to add like reward:', e);
        }
      }
    }

    return NextResponse.json({ success: true, liked: true });
  } catch (error) {
    console.error("Like error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

// いいねを削除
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
      return NextResponse.json({ error: "Invalid post ID" }, { status: 400 });
    }

    // 認証済みユーザーのIDを使用
    const userId = authUser.userId;

    const success = await removeLike(userId, postId);

    if (!success) {
      return NextResponse.json(
        { error: "Not liked", liked: false },
        { status: 400 }
      );
    }

    return NextResponse.json({ success: true, liked: false });
  } catch (error) {
    console.error("Unlike error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

// いいね状態を取得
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
    const userIdStr = searchParams.get("userId");

    if (!userIdStr) {
      return NextResponse.json({ error: "userId is required" }, { status: 400 });
    }

    const userId = validateId(userIdStr);
    if (!userId) {
      return NextResponse.json({ error: "Invalid user ID" }, { status: 400 });
    }

    const liked = await hasUserLiked(userId, postId);

    return NextResponse.json({ liked });
  } catch (error) {
    console.error("Get like status error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
