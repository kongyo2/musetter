import { NextRequest, NextResponse } from "next/server";

import { getDb, saveDb } from "@/lib/db";
import { acquireKeyedLock, rewardLockKey } from "@/lib/locks";
import { readJsonSafe } from "@/lib/middleware/readJsonSafe";
import { createNotification } from "@/lib/models/notification";
import { parseBoundedInt } from "@/lib/queryParams";
import { sanitizeContent, isValidPostContent } from "@/lib/sanitize";
import { getMaxPostLength } from "@/lib/settings";

function validateId(id: string): number | null {
  if (!/^[0-9]+$/.test(id)) return null;
  const num = Number.parseInt(id, 10);
  if (!Number.isSafeInteger(num) || num <= 0) return null;
  return num;
}

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const postId = validateId(id);
    if (!postId) {
      return NextResponse.json({ error: "Invalid post ID" }, { status: 400 });
    }

    const { searchParams } = new URL(request.url);
    const commentLimit = parseBoundedInt(searchParams.get("limit"), 500, 1, 500);
    const commentOffset = parseBoundedInt(searchParams.get("offset"), 0, 0, 1000000);

    const db = await getDb();

    const postCheck = db.exec(
      "SELECT id, user_id, reply_setting, content FROM posts WHERE id = ?",
      [postId],
    );
    if (postCheck.length === 0 || postCheck[0].values.length === 0) {
      return NextResponse.json({ error: "Post not found" }, { status: 404 });
    }

    const { getPostVisibility, getViewerId, getBlockRelatedUserIds } =
      await import("@/lib/privacy");
    const visibility = await getPostVisibility(request, postId);
    if (!visibility.visible) {
      return NextResponse.json({ error: "Post not found" }, { status: 404 });
    }

    const viewerId = await getViewerId(request);
    const viewerForFilter = viewerId ?? -1;
    const blockedUserIds = viewerId ? await getBlockRelatedUserIds(viewerId) : [];
    const blockFilter =
      blockedUserIds.length > 0
        ? `AND c.user_id NOT IN (${blockedUserIds.map(() => "?").join(",")})`
        : "";
    const result = db.exec(
      `
      SELECT 
        c.id,
        c.content,
        c.image_url,
        c.created_at,
        c.user_id,
        c.likes_count,
        c.dislikes_count,
        c.retweets_count,
        c.views_count,
        u.username,
        u.display_name,
        u.avatar_url,
        u.is_verified
      FROM comments c
      JOIN users u ON c.user_id = u.id
      WHERE c.post_id = ?
        AND (COALESCE(u.is_suspended, 0) = 0 OR u.id = ?)
        AND (
          u.is_private = 0 OR u.is_private IS NULL OR u.id = ?
          OR EXISTS (
            SELECT 1 FROM follows f
            WHERE f.follower_id = ? AND f.following_id = u.id
          )
        )
        ${blockFilter}
      ORDER BY u.is_verified DESC, c.likes_count DESC, c.created_at ASC, c.id ASC
      LIMIT ? OFFSET ?
    `,
      [
        postId,
        viewerForFilter,
        viewerForFilter,
        viewerForFilter,
        ...blockedUserIds,
        commentLimit,
        commentOffset,
      ],
    );

    if (result.length === 0) {
      return NextResponse.json([]);
    }

    const columns = result[0].columns;
    const comments = result[0].values.map((row) => {
      const comment: Record<string, unknown> = {};
      columns.forEach((col, idx) => {
        comment[col] = row[idx];
      });
      comment.likes_count = comment.likes_count || 0;
      comment.dislikes_count = comment.dislikes_count || 0;
      comment.retweets_count = comment.retweets_count || 0;
      comment.views_count = comment.views_count || 0;
      return comment;
    });

    const stateViewerId = viewerId;
    if (stateViewerId) {
      const commentIds = comments.map((c) => c.id as number);
      if (commentIds.length > 0) {
        const placeholders = commentIds.map(() => "?").join(",");
        const params: (number | string)[] = [stateViewerId, ...commentIds];

        const likesResult = db.exec(
          `SELECT comment_id FROM comment_likes WHERE user_id = ? AND comment_id IN (${placeholders})`,
          params,
        );
        const likedCommentIds = new Set<number>(
          likesResult.length > 0 ? likesResult[0].values.map((v) => v[0] as number) : [],
        );

        const retweetsResult = db.exec(
          `SELECT comment_id FROM comment_retweets WHERE user_id = ? AND comment_id IN (${placeholders})`,
          params,
        );
        const retweetedCommentIds = new Set<number>(
          retweetsResult.length > 0 ? retweetsResult[0].values.map((v) => v[0] as number) : [],
        );

        const bookmarksResult = db.exec(
          `SELECT comment_id FROM comment_bookmarks WHERE user_id = ? AND comment_id IN (${placeholders})`,
          params,
        );
        const bookmarkedCommentIds = new Set<number>(
          bookmarksResult.length > 0 ? bookmarksResult[0].values.map((v) => v[0] as number) : [],
        );

        let dislikedCommentIds = new Set<number>();
        try {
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
            params,
          );
          dislikedCommentIds = new Set<number>(
            dislikesResult.length > 0 ? dislikesResult[0].values.map((v) => v[0] as number) : [],
          );
        } catch {}

        comments.forEach((comment) => {
          comment.isLiked = likedCommentIds.has(comment.id as number);
          comment.isDisliked = dislikedCommentIds.has(comment.id as number);
          comment.isRetweeted = retweetedCommentIds.has(comment.id as number);
          comment.isBookmarked = bookmarkedCommentIds.has(comment.id as number);
        });
      }
    }

    return NextResponse.json(comments);
  } catch (error) {
    console.error("Get comments error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { verifyAccessToken, requireCSRF } = await import("@/lib/middleware/auth");
    const { checkRateLimit, rateLimitPresets } = await import("@/lib/rateLimit");

    const csrfError = requireCSRF(request);
    if (csrfError) return csrfError;

    const authUser = await verifyAccessToken(request);
    if (!authUser) {
      return NextResponse.json({ error: "認証が必要です" }, { status: 401 });
    }

    const rateLimit = checkRateLimit(`comment:${authUser.userId}`, rateLimitPresets.post);
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: "コメントが多すぎます。しばらく待ってから再試行してください。" },
        { status: 429 },
      );
    }

    const { id } = await params;
    const postId = validateId(id);
    if (!postId) {
      return NextResponse.json({ error: "Invalid post ID" }, { status: 400 });
    }

    const body = await readJsonSafe(request);
    const { content } = body;

    const userId = authUser.userId;
    {
      const { canInteractWithPost } = await import("@/lib/privacy");
      if (!(await canInteractWithPost(userId, postId))) {
        return NextResponse.json({ error: "この投稿には反応できません" }, { status: 403 });
      }
    }

    if (!content || typeof content !== "string") {
      return NextResponse.json({ error: "Content is required" }, { status: 400 });
    }

    const sanitizedContent = sanitizeContent(content);
    const maxPostLength = await getMaxPostLength();
    if (!isValidPostContent(sanitizedContent, maxPostLength)) {
      return NextResponse.json(
        { error: "本文は1〜" + maxPostLength + "文字である必要があります" },
        { status: 400 },
      );
    }

    const db = await getDb();

    const postCheck = db.exec("SELECT id FROM posts WHERE id = ?", [postId]);
    if (postCheck.length === 0 || postCheck[0].values.length === 0) {
      return NextResponse.json({ error: "Post not found" }, { status: 404 });
    }

    const { getPostVisibility } = await import("@/lib/privacy");
    const visibility = await getPostVisibility(request, postId);
    if (!visibility.visible) {
      return NextResponse.json({ error: "この投稿には返信できません" }, { status: 403 });
    }

    const replySettingRow = db.exec("SELECT reply_setting, content FROM posts WHERE id = ?", [
      postId,
    ]);
    const replySetting = (replySettingRow[0]?.values[0]?.[0] as string) || "everyone";
    const postContentForMention = (replySettingRow[0]?.values[0]?.[1] as string) || "";
    const postOwnerIdForReply = visibility.ownerId;
    if (
      replySetting !== "everyone" &&
      postOwnerIdForReply !== null &&
      Number(userId) !== Number(postOwnerIdForReply)
    ) {
      if (replySetting === "following") {
        const followerRow = db.exec(
          "SELECT 1 FROM follows WHERE follower_id = ? AND following_id = ? LIMIT 1",
          [userId, postOwnerIdForReply],
        );
        if (followerRow.length === 0 || followerRow[0].values.length === 0) {
          return NextResponse.json(
            { error: "この投稿には返信できません（フォロワーのみ）" },
            { status: 403 },
          );
        }
      } else if (replySetting === "mentioned") {
        const nameRow = db.exec("SELECT username FROM users WHERE id = ?", [userId]);
        const myName = nameRow[0]?.values[0]?.[0] as string | undefined;
        const mentionNames = (postContentForMention.match(/@([A-Za-z0-9_]{1,30})/g) || []).map(
          (m) => m.slice(1).toLowerCase(),
        );
        const mentioned = !!myName && mentionNames.includes(myName.toLowerCase());
        if (!mentioned) {
          return NextResponse.json(
            { error: "この投稿には返信できません（メンションされた人のみ）" },
            { status: 403 },
          );
        }
      }
    }

    const userCheck = db.exec("SELECT id FROM users WHERE id = ?", [userId]);
    if (userCheck.length === 0 || userCheck[0].values.length === 0) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    db.run("INSERT INTO comments (user_id, post_id, content) VALUES (?, ?, ?)", [
      userId,
      postId,
      sanitizedContent,
    ]);

    const insertedIdRow = db.exec("SELECT last_insert_rowid()");
    const createdCommentId =
      insertedIdRow.length > 0 && insertedIdRow[0].values.length > 0
        ? Number(insertedIdRow[0].values[0][0])
        : null;

    db.run("UPDATE posts SET comments_count = comments_count + 1 WHERE id = ?", [postId]);

    const postOwnerResult = db.exec("SELECT user_id FROM posts WHERE id = ?", [postId]);
    if (postOwnerResult.length > 0 && postOwnerResult[0].values.length > 0) {
      const postOwnerId = postOwnerResult[0].values[0][0] as number;

      await createNotification(
        postOwnerId,
        userId,
        "comment",
        postId,
        createdCommentId ?? undefined,
      );
      {
        const { notifyMentions } = await import("@/lib/models/notification");
        await notifyMentions(sanitizedContent, userId, postId, createdCommentId ?? undefined, [
          postOwnerId,
        ]);
      }

      if (postOwnerId !== userId) {
        const releaseCommentRewardLock = await acquireKeyedLock(rewardLockKey(postOwnerId));
        try {
          const { addCoins, hasReceivedReward, getTodayRewardCount } =
            await import("@/lib/models/wallet");
          const { COIN_REWARDS, TRANSACTION_TYPES } = await import("@/lib/db/schema-economy");

          const alreadyRewarded = await hasReceivedReward(
            postOwnerId,
            TRANSACTION_TYPES.COMMENT_REWARD,
            userId,
            postId,
          );
          const todayCommentRewards = await getTodayRewardCount(
            postOwnerId,
            TRANSACTION_TYPES.COMMENT_REWARD,
          );
          const todayFromSameUser = await getTodayRewardCount(
            postOwnerId,
            TRANSACTION_TYPES.COMMENT_REWARD,
            userId,
          );

          if (!alreadyRewarded && todayCommentRewards < 10 && todayFromSameUser < 1) {
            await addCoins(
              postOwnerId,
              COIN_REWARDS.RECEIVED_COMMENT,
              TRANSACTION_TYPES.COMMENT_REWARD,
              "コメント報酬",
              userId,
              postId,
            );
          }
        } catch (e) {
          console.error("Failed to add comment reward:", e);
        } finally {
          releaseCommentRewardLock();
        }
      }
    }

    await saveDb();

    const result = db.exec(
      `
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
      WHERE c.id = ?
    `,
      [createdCommentId],
    );

    if (result.length === 0 || result[0].values.length === 0) {
      return NextResponse.json({ error: "Failed to create comment" }, { status: 500 });
    }

    const columns = result[0].columns;
    const row = result[0].values[0];
    const comment: Record<string, unknown> = {};
    columns.forEach((col, idx) => {
      comment[col] = row[idx];
    });

    return NextResponse.json(comment, { status: 201 });
  } catch (error) {
    console.error("Create comment error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
