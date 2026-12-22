import { getDb } from "@/lib/db";
import { COIN_REWARDS, TRANSACTION_TYPES } from "@/lib/db/schema-economy";
import { acquireKeyedLock, rewardLockKey } from "@/lib/locks";

import { addCoins, getTodayRewardCount, hasReceivedReward } from "./wallet";

async function grant(
  userId: number,
  amount: number,
  type: string,
  description: string,
  relatedUserId?: number,
  relatedPostId?: number,
  opts?: {
    oncePerRelated?: boolean;
    onceEver?: boolean;
    dailyCap?: number;
    oncePerRelatedUserToday?: boolean;
    locked?: boolean;
  },
): Promise<void> {
  const release = await acquireKeyedLock(rewardLockKey(userId));
  try {
    if (opts?.onceEver && (await hasReceivedReward(userId, type))) return;
    if (
      opts?.oncePerRelated &&
      (await hasReceivedReward(userId, type, relatedUserId, relatedPostId))
    )
      return;
    if (opts?.dailyCap && (await getTodayRewardCount(userId, type)) >= opts.dailyCap) return;
    if (
      opts?.oncePerRelatedUserToday &&
      relatedUserId !== undefined &&
      (await getTodayRewardCount(userId, type, relatedUserId)) >= 1
    )
      return;
    await addCoins(userId, amount, type, description, relatedUserId, relatedPostId, {
      locked: opts?.locked,
    });
  } catch {
  } finally {
    release();
  }
}

async function rewardFirstPostOfDay(userId: number, postId: number): Promise<void> {
  await grant(
    userId,
    COIN_REWARDS.FIRST_POST_OF_DAY,
    TRANSACTION_TYPES.FIRST_POST_BONUS,
    "1日最初の投稿ボーナス",
    undefined,
    postId,
    {
      dailyCap: 1,
      locked: true,
    },
  );
}

export async function rewardProfileComplete(userId: number): Promise<void> {
  try {
    const db = await getDb();
    const result = db.exec(
      "SELECT display_name, bio, avatar_url, header_url FROM users WHERE id = ?",
      [userId],
    );
    if (!result.length || !result[0].values.length) return;
    const complete = result[0].values[0].every((v) => typeof v === "string" && v.trim().length > 0);
    if (!complete) return;
  } catch {
    return;
  }
  await grant(
    userId,
    COIN_REWARDS.PROFILE_COMPLETE,
    TRANSACTION_TYPES.PROFILE_COMPLETE,
    "プロフィール完成ボーナス",
    undefined,
    undefined,
    {
      onceEver: true,
      locked: true,
    },
  );
}

export async function rewardPostCreated(
  userId: number,
  postId: number,
  hasPoll: boolean,
): Promise<void> {
  await rewardFirstPostOfDay(userId, postId);
  await grant(
    userId,
    COIN_REWARDS.POST_CREATED,
    TRANSACTION_TYPES.POST_REWARD,
    "投稿作成報酬",
    undefined,
    postId,
    {
      oncePerRelated: true,
      dailyCap: 5,
      locked: true,
    },
  );
  if (hasPoll) {
    await grant(
      userId,
      COIN_REWARDS.POLL_CREATED,
      TRANSACTION_TYPES.POLL_CREATED_REWARD,
      "投票作成報酬",
      undefined,
      postId,
      {
        oncePerRelated: true,
        dailyCap: 3,
        locked: true,
      },
    );
  }
}

export async function rewardLikeReceived(
  authorId: number,
  likerId: number,
  postId: number,
  likesCountAfter: number,
): Promise<void> {
  await grant(
    authorId,
    COIN_REWARDS.RECEIVED_LIKE,
    TRANSACTION_TYPES.LIKE_REWARD,
    "いいね報酬",
    likerId,
    postId,
    {
      oncePerRelated: true,
      dailyCap: 10,
    },
  );
  const milestones = [
    {
      threshold: 1,
      type: TRANSACTION_TYPES.FIRST_LIKE_BONUS,
      amount: COIN_REWARDS.FIRST_LIKE,
      description: "初いいねボーナス",
    },
    {
      threshold: 10,
      type: TRANSACTION_TYPES.VIRAL_POST_BONUS,
      amount: COIN_REWARDS.VIRAL_POST_10,
      description: "10いいね達成ボーナス",
    },
    {
      threshold: 50,
      type: "viral_50_bonus",
      amount: COIN_REWARDS.VIRAL_POST_50,
      description: "50いいね達成ボーナス",
    },
    {
      threshold: 100,
      type: "viral_100_bonus",
      amount: COIN_REWARDS.VIRAL_POST_100,
      description: "100いいね達成ボーナス",
    },
  ];
  for (const m of milestones) {
    if (likesCountAfter >= m.threshold) {
      await grant(authorId, m.amount, m.type, m.description, undefined, postId, {
        oncePerRelated: true,
        locked: true,
      });
    }
  }
}

export async function rewardRepostReceived(
  authorId: number,
  reposterId: number,
  postId: number,
): Promise<void> {
  await grant(
    authorId,
    COIN_REWARDS.RECEIVED_RETWEET,
    TRANSACTION_TYPES.RETWEET_REWARD,
    "リポスト報酬",
    reposterId,
    postId,
    {
      oncePerRelated: true,
      dailyCap: 10,
    },
  );
}

export async function rewardCommentReceived(
  authorId: number,
  commenterId: number,
  postId: number,
): Promise<void> {
  await grant(
    authorId,
    COIN_REWARDS.RECEIVED_COMMENT,
    TRANSACTION_TYPES.COMMENT_REWARD,
    "コメント報酬",
    commenterId,
    postId,
    {
      dailyCap: 10,
      oncePerRelatedUserToday: true,
    },
  );
}

export async function rewardFollow(followerId: number, targetId: number): Promise<void> {
  const already = await hasReceivedReward(
    followerId,
    TRANSACTION_TYPES.FOLLOWING_REWARD,
    targetId,
  ).catch(() => true);
  if (already) return;
  await grant(
    targetId,
    COIN_REWARDS.RECEIVED_FOLLOW,
    TRANSACTION_TYPES.FOLLOW_REWARD,
    "フォロー報酬",
    followerId,
    undefined,
    {
      oncePerRelated: true,
      dailyCap: 10,
    },
  );
  await grant(
    followerId,
    COIN_REWARDS.FOLLOW_USER,
    TRANSACTION_TYPES.FOLLOWING_REWARD,
    "フォロー報酬",
    targetId,
    undefined,
    {
      oncePerRelated: true,
      locked: true,
    },
  );
}
