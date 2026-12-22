import { NextRequest, NextResponse } from "next/server";

import { verifyAccessToken, requireCSRF } from "@/lib/middleware/auth";
import { addBookmark, removeBookmark, isBookmarked } from "@/lib/models/bookmark";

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
    const userId = authUser.userId;
    {
      const { canInteractWithPost } = await import("@/lib/privacy");
      if (!(await canInteractWithPost(userId, postId))) {
        return NextResponse.json({ error: "この投稿には反応できません" }, { status: 403 });
      }
    }

    const success = await addBookmark(userId, postId);
    if (success) {
      const { acquireKeyedLock, rewardLockKey } = await import("@/lib/locks");
      const releaseBookmarkRewardLock = await acquireKeyedLock(rewardLockKey(userId));
      try {
        const { getDb } = await import("@/lib/db");
        const db = await getDb();
        const postResult = db.exec("SELECT user_id FROM posts WHERE id = ?", [postId]);
        const postOwnerId = postResult[0]?.values[0]?.[0] as number | undefined;

        if (postOwnerId && postOwnerId !== userId) {
          const { addCoins, hasReceivedReward } = await import("@/lib/models/wallet");
          const { COIN_REWARDS, TRANSACTION_TYPES } = await import("@/lib/db/schema-economy");

          const alreadyRewarded = await hasReceivedReward(
            userId,
            TRANSACTION_TYPES.BOOKMARK_REWARD,
            undefined,
            postId,
          );

          if (!alreadyRewarded) {
            await addCoins(
              userId,
              COIN_REWARDS.BOOKMARK_POST,
              TRANSACTION_TYPES.BOOKMARK_REWARD,
              "ブックマーク報酬",
              undefined,
              postId,
              { locked: true },
            );
          }
        }
      } catch (e) {
        console.error("Failed to add bookmark reward:", e);
      } finally {
        releaseBookmarkRewardLock();
      }
      return NextResponse.json({ success: true, bookmarked: true });
    }
    return NextResponse.json({ success: true, bookmarked: true, already: true });
  } catch (error) {
    console.error("Bookmark error:", error);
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

    await removeBookmark(userId, postId);
    return NextResponse.json({ success: true, bookmarked: false });
  } catch (error) {
    console.error("Remove bookmark error:", error);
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
      return NextResponse.json({ bookmarked: false });
    }

    const bookmarked = await isBookmarked(userId, postId);
    return NextResponse.json({ bookmarked });
  } catch (error) {
    console.error("Check bookmark error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
