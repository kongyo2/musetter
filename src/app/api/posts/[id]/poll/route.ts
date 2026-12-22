import { NextRequest, NextResponse } from "next/server";

import { getDb, saveDb } from "@/lib/db";
import { acquireKeyedLock, rewardLockKey } from "@/lib/locks";
import { verifyAccessToken, requireCSRF } from "@/lib/middleware/auth";
import { readJsonSafe } from "@/lib/middleware/readJsonSafe";
import { getPollByPostId } from "@/lib/models/poll";
import { parseStrictId } from "@/lib/queryParams";
import { parseDbDate } from "@/lib/utils/date";

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    {
      const csrfError = requireCSRF(request);
      if (csrfError) return csrfError;
    }
    const authUser = await verifyAccessToken(request);
    if (!authUser) {
      return NextResponse.json({ error: "認証が必要です" }, { status: 401 });
    }

    const { id } = await params;
    const postId = parseStrictId(id);
    if (postId === null) {
      return NextResponse.json({ error: "Invalid ID" }, { status: 400 });
    }
    const { optionId } = await readJsonSafe(request);

    const userId = authUser.userId;
    {
      const { canInteractWithPost } = await import("@/lib/privacy");
      if (!(await canInteractWithPost(userId, postId))) {
        return NextResponse.json({ error: "この投稿には反応できません" }, { status: 403 });
      }
    }

    if (typeof optionId !== "number" || !Number.isInteger(optionId) || optionId <= 0) {
      return NextResponse.json({ error: "optionId が不正です" }, { status: 400 });
    }

    const db = await getDb();

    const pollResult = db.exec("SELECT id, ends_at FROM polls WHERE post_id = ?", [postId]);

    if (pollResult.length === 0 || pollResult[0].values.length === 0) {
      return NextResponse.json({ error: "Poll not found" }, { status: 404 });
    }

    const pollId = pollResult[0].values[0][0] as number;
    const endsAt = parseDbDate(pollResult[0].values[0][1] as string);

    if (new Date() > endsAt) {
      return NextResponse.json({ error: "Poll has ended" }, { status: 400 });
    }

    const optionResult = db.exec("SELECT id FROM poll_options WHERE id = ? AND poll_id = ?", [
      optionId,
      pollId,
    ]);

    if (optionResult.length === 0 || optionResult[0].values.length === 0) {
      return NextResponse.json({ error: "Invalid option" }, { status: 400 });
    }

    const releasePollVoteLock = await acquireKeyedLock("poll-vote:" + pollId + ":" + userId);
    try {
      const insertedVote = db.exec(
        "INSERT INTO poll_votes (poll_id, option_id, user_id) VALUES (?, ?, ?) ON CONFLICT(poll_id, user_id) DO NOTHING RETURNING id",
        [pollId, optionId, userId],
      );

      if (insertedVote.length === 0 || insertedVote[0].values.length === 0) {
        return NextResponse.json({ error: "Already voted" }, { status: 400 });
      }

      db.run("UPDATE poll_options SET votes_count = votes_count + 1 WHERE id = ?", [optionId]);

      try {
        const postResult = db.exec("SELECT user_id FROM posts WHERE id = ?", [postId]);
        const postOwnerId = postResult[0]?.values[0]?.[0] as number | undefined;

        if (postOwnerId && postOwnerId !== userId) {
          const releasePollRewardLock = await acquireKeyedLock(rewardLockKey(userId));
          try {
            const { addCoins } = await import("@/lib/models/wallet");
            const { COIN_REWARDS, TRANSACTION_TYPES } = await import("@/lib/db/schema-economy");
            await addCoins(
              userId,
              COIN_REWARDS.POLL_VOTE,
              TRANSACTION_TYPES.POLL_VOTE_REWARD,
              "投票参加報酬",
              undefined,
              postId,
              { locked: true },
            );
          } finally {
            releasePollRewardLock();
          }
        }
      } catch (e) {
        console.error("Failed to add poll vote reward:", e);
      }

      await saveDb();
    } finally {
      releasePollVoteLock();
    }

    const updatedPoll = await getPollByPostId(postId, userId);
    return NextResponse.json({ success: true, poll: updatedPoll });
  } catch (error) {
    console.error("Error voting:", error);
    return NextResponse.json({ error: "Failed to vote" }, { status: 500 });
  }
}
