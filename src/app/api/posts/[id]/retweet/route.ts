import { NextRequest, NextResponse } from "next/server";
import {
  addRetweet,
  removeRetweet,
  hasUserRetweeted,
} from "@/lib/models/retweet";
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

// リツイートを追加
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
    const rateLimit = checkRateLimit(`retweet:${authUser.userId}`, rateLimitPresets.engagement);
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: "操作が多すぎます。しばらく待ってから再試行してください。" },
        { status: 429 }
      );
    }

    // 認証済みユーザーのIDを使用
    const userId = authUser.userId;

    const success = await addRetweet(userId, postId);

    if (!success) {
      return NextResponse.json(
        { error: "Already retweeted", retweeted: true },
        { status: 400 }
      );
    }

    // 投稿者に通知を送る & コイン報酬を付与
    const db = await getDb();
    const postResult = db.exec("SELECT user_id FROM posts WHERE id = ?", [postId]);
    if (postResult.length > 0 && postResult[0].values.length > 0) {
      const postOwnerId = postResult[0].values[0][0] as number;
      await createNotification(postOwnerId, userId, "retweet", postId);
      
      // 投稿者にリツイート報酬を付与（自分自身へのリツイートは除外、同じ投稿への重複報酬も除外）
      if (postOwnerId !== userId) {
        try {
          const { addCoins, hasReceivedReward } = await import('@/lib/models/wallet');
          const { COIN_REWARDS, TRANSACTION_TYPES } = await import('@/lib/db/schema-economy');
          
          // この投稿に対してこのユーザーからの報酬を既に受け取っていないかチェック
          const alreadyRewarded = await hasReceivedReward(postOwnerId, TRANSACTION_TYPES.RETWEET_REWARD, userId, postId);
          
          if (!alreadyRewarded) {
            await addCoins(postOwnerId, COIN_REWARDS.RECEIVED_RETWEET, TRANSACTION_TYPES.RETWEET_REWARD, 'リツイート報酬', userId, postId);
          }
        } catch (e) {
          console.error('Failed to add retweet reward:', e);
        }
      }
    }

    return NextResponse.json({ success: true, retweeted: true });
  } catch (error) {
    console.error("Retweet error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

// リツイートを削除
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

    const success = await removeRetweet(userId, postId);

    if (!success) {
      return NextResponse.json(
        { error: "Not retweeted", retweeted: false },
        { status: 400 }
      );
    }

    return NextResponse.json({ success: true, retweeted: false });
  } catch (error) {
    console.error("Unretweet error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

// リツイート状態を取得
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

    const retweeted = await hasUserRetweeted(userId, postId);

    return NextResponse.json({ retweeted });
  } catch (error) {
    console.error("Get retweet status error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
