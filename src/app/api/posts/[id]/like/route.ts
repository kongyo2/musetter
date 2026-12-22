import { NextRequest, NextResponse } from "next/server";

import { getDb } from "@/lib/db";
import { acquireKeyedLock, rewardLockKey } from "@/lib/locks";
import { verifyAccessToken, requireCSRF } from "@/lib/middleware/auth";
import { addLike, removeLike, hasUserLiked } from "@/lib/models/like";
import { createNotification } from "@/lib/models/notification";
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
    const rateLimit = checkRateLimit(`like:${authUser.userId}`, rateLimitPresets.engagement);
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

    {
      const { hasActiveBetOnPost } = await import("@/lib/models/wallet/betting");
      if (await hasActiveBetOnPost(userId, postId)) {
        return NextResponse.json(
          { error: "ベット中の投稿にはいいねできません。ベットの確定後に操作してください。" },
          { status: 409 },
        );
      }
    }

    const db = await getDb();
    const dislikeExists = db.exec("SELECT id FROM dislikes WHERE user_id = ? AND post_id = ?", [
      userId,
      postId,
    ]);
    if (dislikeExists.length > 0 && dislikeExists[0].values.length > 0) {
      db.run("DELETE FROM dislikes WHERE user_id = ? AND post_id = ?", [userId, postId]);
      db.run(
        "UPDATE posts SET dislikes_count = dislikes_count - 1 WHERE id = ? AND dislikes_count > 0",
        [postId],
      );
      const { saveDb } = await import("@/lib/db");
      await saveDb();
    }

    const success = await addLike(userId, postId);

    if (!success) {
      return NextResponse.json({ success: true, liked: true, already: true });
    }

    const postResult = db.exec("SELECT user_id, likes_count FROM posts WHERE id = ?", [postId]);
    const likeRewardOwnerId =
      postResult.length > 0 && postResult[0].values.length > 0
        ? (postResult[0].values[0][0] as number)
        : null;
    const releaseLikeRewardLock =
      likeRewardOwnerId !== null ? await acquireKeyedLock(rewardLockKey(likeRewardOwnerId)) : null;
    try {
      if (postResult.length > 0 && postResult[0].values.length > 0) {
        const postOwnerId = postResult[0].values[0][0] as number;
        const likesCount = (postResult[0].values[0][1] as number) || 0;
        await createNotification(postOwnerId, userId, "like", postId);

        if (postOwnerId !== userId) {
          try {
            const { addCoins, hasReceivedReward, getTodayRewardCount } =
              await import("@/lib/models/wallet");
            const { COIN_REWARDS, TRANSACTION_TYPES } = await import("@/lib/db/schema-economy");

            const alreadyRewarded = await hasReceivedReward(
              postOwnerId,
              TRANSACTION_TYPES.LIKE_REWARD,
              userId,
              postId,
            );
            const todayLikeRewards = await getTodayRewardCount(
              postOwnerId,
              TRANSACTION_TYPES.LIKE_REWARD,
            );

            if (!alreadyRewarded && todayLikeRewards < 10) {
              await addCoins(
                postOwnerId,
                COIN_REWARDS.RECEIVED_LIKE,
                TRANSACTION_TYPES.LIKE_REWARD,
                "いいね報酬",
                userId,
                postId,
              );
            }

            const newLikesCount = likesCount;
            const milestones = [
              {
                threshold: 1,
                type: TRANSACTION_TYPES.FIRST_LIKE_BONUS,
                amount: COIN_REWARDS.FIRST_LIKE,
                description: "🎉 初いいねボーナス！",
              },
              {
                threshold: 10,
                type: TRANSACTION_TYPES.VIRAL_POST_BONUS,
                amount: COIN_REWARDS.VIRAL_POST_10,
                description: "🔥 10いいね達成ボーナス！",
              },
              {
                threshold: 50,
                type: "viral_50_bonus",
                amount: COIN_REWARDS.VIRAL_POST_50,
                description: "💥 50いいね達成ボーナス！",
              },
              {
                threshold: 100,
                type: "viral_100_bonus",
                amount: COIN_REWARDS.VIRAL_POST_100,
                description: "🚀 100いいね達成ボーナス！",
              },
            ];
            for (const milestone of milestones) {
              if (newLikesCount < milestone.threshold) continue;
              const already = await hasReceivedReward(
                postOwnerId,
                milestone.type,
                undefined,
                postId,
              );
              if (!already) {
                await addCoins(
                  postOwnerId,
                  milestone.amount,
                  milestone.type,
                  milestone.description,
                  undefined,
                  postId,
                  { locked: true },
                );
              }
            }
          } catch (e) {
            console.error("Failed to add like reward:", e);
          }
        }
      }
    } finally {
      releaseLikeRewardLock?.();
    }

    return NextResponse.json({ success: true, liked: true });
  } catch (error) {
    console.error("Like error:", error);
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

    {
      const { hasActiveBetOnPost } = await import("@/lib/models/wallet/betting");
      if (await hasActiveBetOnPost(userId, postId)) {
        return NextResponse.json(
          { error: "ベット中の投稿にはいいねを解除できません。ベットの確定後に操作してください。" },
          { status: 409 },
        );
      }
    }

    const success = await removeLike(userId, postId);

    if (!success) {
      return NextResponse.json({ success: true, liked: false, already: true });
    }

    return NextResponse.json({ success: true, liked: false });
  } catch (error) {
    console.error("Unlike error:", error);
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
      return NextResponse.json({ liked: false });
    }

    const liked = await hasUserLiked(userId, postId);

    return NextResponse.json({ liked });
  } catch (error) {
    console.error("Get like status error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
