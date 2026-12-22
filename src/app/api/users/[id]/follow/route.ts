import { NextRequest, NextResponse } from "next/server";

import { acquireKeyedLock, rewardLockKey } from "@/lib/locks";
import { verifyAccessToken, requireCSRF } from "@/lib/middleware/auth";
import { followUser, unfollowUser, isFollowing, getFollowStats } from "@/lib/models/follow";
import { createNotification } from "@/lib/models/notification";
import { getUserById } from "@/lib/models/user";
import { getViewerId } from "@/lib/privacy";
import { parseStrictId } from "@/lib/queryParams";
import { checkRateLimit, rateLimitPresets } from "@/lib/rateLimit";

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const targetUserId = parseStrictId(id);

    if (targetUserId === null) {
      return NextResponse.json({ error: "Invalid user ID" }, { status: 400 });
    }

    const viewerId = await getViewerId(request);

    const stats = await getFollowStats(targetUserId);

    let isFollowingUser = false;
    let isFollowedByUser = false;
    if (viewerId !== null) {
      isFollowingUser = await isFollowing(viewerId, targetUserId);
      isFollowedByUser = await isFollowing(targetUserId, viewerId);
    }

    return NextResponse.json({
      ...stats,
      isFollowing: isFollowingUser,
      isFollowedBy: isFollowedByUser,
    });
  } catch (error) {
    console.error("Failed to get follow status:", error);
    return NextResponse.json({ error: "Failed to get follow status" }, { status: 500 });
  }
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const csrfError = requireCSRF(request);
    if (csrfError) return csrfError;

    const authUser = await verifyAccessToken(request);
    if (!authUser) {
      console.log("Follow API: 認証失敗 - トークンなしまたは無効");
      return NextResponse.json({ error: "認証が必要です" }, { status: 401 });
    }

    const { id } = await params;
    const targetUserId = parseStrictId(id);

    if (targetUserId === null) {
      return NextResponse.json({ error: "Invalid user ID" }, { status: 400 });
    }

    const rateLimit = checkRateLimit(`follow:${authUser.userId}`, rateLimitPresets.engagement);
    if (!rateLimit.allowed) {
      console.log("Follow API: レート制限 - userId:", authUser.userId);
      return NextResponse.json(
        { error: "操作が多すぎます。しばらく待ってから再試行してください。" },
        { status: 429 },
      );
    }

    const followerId = authUser.userId;

    const targetUser = await getUserById(targetUserId);
    if (!targetUser) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    if (followerId === targetUserId) {
      return NextResponse.json(
        { error: "自分自身をフォローすることはできません" },
        { status: 400 },
      );
    }

    const { isBlockedBetween, isSuspendedUser } = await import("@/lib/privacy");
    if (await isSuspendedUser(targetUserId)) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }
    if (await isBlockedBetween(followerId, targetUserId)) {
      return NextResponse.json(
        { error: "ブロック関係にあるためフォローできません" },
        { status: 403 },
      );
    }

    const { isPrivateUser } = await import("@/lib/privacy");
    if (await isPrivateUser(targetUserId)) {
      const { sendFollowRequest } = await import("@/lib/models/follow");
      const sent = await sendFollowRequest(followerId, targetUserId);
      if (sent) {
        await createNotification(targetUserId, followerId, "follow");
      }
      return NextResponse.json({
        success: true,
        status: "pending",
        isFollowing: false,
        message: sent ? "フォローリクエストを送信しました" : "既にフォローリクエストを送信済みです",
      });
    }

    const result = await followUser(followerId, targetUserId);
    console.log(
      "Follow API: followUser result:",
      result,
      "follower:",
      followerId,
      "target:",
      targetUserId,
    );

    if (!result) {
      const stats = await getFollowStats(targetUserId);
      return NextResponse.json({
        success: true,
        ...stats,
        isFollowing: true,
        message: "既にフォロー済みです",
      });
    }

    await createNotification(targetUserId, followerId, "follow");

    const rewardLockIds = [followerId, targetUserId].sort((x, y) => x - y);
    const releaseRewardLock1 = await acquireKeyedLock(rewardLockKey(rewardLockIds[0]));
    const releaseRewardLock2 =
      rewardLockIds[1] !== rewardLockIds[0]
        ? await acquireKeyedLock(rewardLockKey(rewardLockIds[1]))
        : null;
    try {
      const { addCoins, hasReceivedReward, getTodayRewardCount } =
        await import("@/lib/models/wallet");
      const { COIN_REWARDS, TRANSACTION_TYPES } = await import("@/lib/db/schema-economy");

      const alreadyRewarded = await hasReceivedReward(
        followerId,
        TRANSACTION_TYPES.FOLLOWING_REWARD,
        targetUserId,
      );

      if (!alreadyRewarded) {
        if ((await getTodayRewardCount(targetUserId, TRANSACTION_TYPES.FOLLOW_REWARD)) < 10) {
          await addCoins(
            targetUserId,
            COIN_REWARDS.RECEIVED_FOLLOW,
            TRANSACTION_TYPES.FOLLOW_REWARD,
            "フォロー報酬",
            followerId,
          );
        }

        await addCoins(
          followerId,
          COIN_REWARDS.FOLLOW_USER,
          TRANSACTION_TYPES.FOLLOWING_REWARD,
          "フォロー報酬",
          targetUserId,
          undefined,
          { locked: true },
        );
      }
    } catch (e) {
      console.error("Failed to add follow reward:", e);
    } finally {
      releaseRewardLock2?.();
      releaseRewardLock1();
    }

    const stats = await getFollowStats(targetUserId);

    return NextResponse.json({
      success: true,
      ...stats,
      isFollowing: true,
    });
  } catch (error) {
    console.error("Failed to follow user:", error);
    return NextResponse.json({ error: "フォロー処理に失敗しました" }, { status: 500 });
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
    const targetUserId = parseStrictId(id);

    if (targetUserId === null) {
      return NextResponse.json({ error: "Invalid user ID" }, { status: 400 });
    }

    const followerId = authUser.userId;

    await unfollowUser(followerId, targetUserId);
    try {
      const { rejectFollowRequest } = await import("@/lib/models/follow");
      await rejectFollowRequest(followerId, targetUserId);
    } catch {}
    const stats = await getFollowStats(targetUserId);

    return NextResponse.json({
      success: true,
      ...stats,
      isFollowing: false,
    });
  } catch (error) {
    console.error("Failed to unfollow user:", error);
    return NextResponse.json({ error: "Failed to unfollow user" }, { status: 500 });
  }
}
