import { NextRequest, NextResponse } from "next/server";

import { getDb } from "@/lib/db";
import { acquireKeyedLock, rewardLockKey } from "@/lib/locks";
import { verifyAccessToken, requireCSRF } from "@/lib/middleware/auth";
import { createNotification } from "@/lib/models/notification";
import { addRetweet, removeRetweet, hasUserRetweeted } from "@/lib/models/retweet";
import { checkRateLimit, rateLimitPresets } from "@/lib/rateLimit";

function validateId(id: string): number | null {
  if (!/^[0-9]+$/.test(id)) return null;
  const num = Number.parseInt(id, 10);
  if (!Number.isSafeInteger(num) || num <= 0) return null;
  return num;
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const csrfError = requireCSRF(request);
    if (csrfError) return csrfError;

    const authUser = await verifyAccessToken(request);
    if (!authUser) {
      return NextResponse.json({ error: "認証が必要です" }, { status: 401 });
    }

    const { id } = await params;
    const postId = validateId(id);
    if (!postId) {
      return NextResponse.json({ error: "Invalid post ID" }, { status: 400 });
    }

    {
      const { getDb: getDbGuard } = await import("@/lib/db");
      const dbGuard = await getDbGuard();
      const guardResult = dbGuard.exec("SELECT 1 FROM posts WHERE id = ? LIMIT 1", [postId]);
      if (guardResult.length === 0 || guardResult[0].values.length === 0) {
        return NextResponse.json({ error: "Post not found" }, { status: 404 });
      }
    }
    const rateLimit = checkRateLimit(`retweet:${authUser.userId}`, rateLimitPresets.engagement);
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: "操作が多すぎます。しばらく待ってから再試行してください。" },
        { status: 429 },
      );
    }

    const userId = authUser.userId;
    {
      const { canInteractWithPost } = await import("@/lib/privacy");
      if (!(await canInteractWithPost(userId, postId))) {
        return NextResponse.json({ error: "この投稿には反応できません" }, { status: 403 });
      }
    }

    const success = await addRetweet(userId, postId);

    if (!success) {
      return NextResponse.json({ success: true, retweeted: true, already: true });
    }

    const db = await getDb();
    const postResult = db.exec("SELECT user_id FROM posts WHERE id = ?", [postId]);
    if (postResult.length > 0 && postResult[0].values.length > 0) {
      const postOwnerId = postResult[0].values[0][0] as number;
      await createNotification(postOwnerId, userId, "retweet", postId);

      if (postOwnerId !== userId) {
        const releaseRetweetRewardLock = await acquireKeyedLock(rewardLockKey(postOwnerId));
        try {
          const { addCoins, hasReceivedReward, getTodayRewardCount } =
            await import("@/lib/models/wallet");
          const { COIN_REWARDS, TRANSACTION_TYPES } = await import("@/lib/db/schema-economy");

          const alreadyRewarded = await hasReceivedReward(
            postOwnerId,
            TRANSACTION_TYPES.RETWEET_REWARD,
            userId,
            postId,
          );

          if (
            !alreadyRewarded &&
            (await getTodayRewardCount(postOwnerId, TRANSACTION_TYPES.RETWEET_REWARD)) < 10
          ) {
            await addCoins(
              postOwnerId,
              COIN_REWARDS.RECEIVED_RETWEET,
              TRANSACTION_TYPES.RETWEET_REWARD,
              "リツイート報酬",
              userId,
              postId,
            );
          }
        } catch (e) {
          console.error("Failed to add retweet reward:", e);
        } finally {
          releaseRetweetRewardLock();
        }
      }
    }

    return NextResponse.json({ success: true, retweeted: true });
  } catch (error) {
    console.error("Retweet error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const csrfError = requireCSRF(request);
    if (csrfError) return csrfError;

    const authUser = await verifyAccessToken(request);
    if (!authUser) {
      return NextResponse.json({ error: "認証が必要です" }, { status: 401 });
    }

    const { id } = await params;
    const postId = validateId(id);
    if (!postId) {
      return NextResponse.json({ error: "Invalid post ID" }, { status: 400 });
    }

    const userId = authUser.userId;

    const success = await removeRetweet(userId, postId);

    if (!success) {
      return NextResponse.json({ success: true, retweeted: false, already: true });
    }

    return NextResponse.json({ success: true, retweeted: false });
  } catch (error) {
    console.error("Unretweet error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const postId = validateId(id);
    if (!postId) {
      return NextResponse.json({ error: "Invalid post ID" }, { status: 400 });
    }

    const { getViewerId } = await import("@/lib/privacy");
    const userId = await getViewerId(request);
    if (!userId) {
      return NextResponse.json({ retweeted: false });
    }

    const retweeted = await hasUserRetweeted(userId, postId);

    return NextResponse.json({ retweeted });
  } catch (error) {
    console.error("Get retweet status error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
