import { NextRequest, NextResponse } from "next/server";

import { getDb, saveDb } from "@/lib/db";
import { verifyAccessToken, requireCSRF } from "@/lib/middleware/auth";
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
    const rateLimit = checkRateLimit(`dislike:${authUser.userId}`, rateLimitPresets.engagement);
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
    const db = await getDb();

    const existing = db.exec("SELECT id FROM dislikes WHERE user_id = ? AND post_id = ?", [
      userId,
      postId,
    ]);
    if (existing.length > 0 && existing[0].values.length > 0) {
      return NextResponse.json({ success: true, disliked: true, already: true });
    }

    const likeExists = db.exec("SELECT id FROM likes WHERE user_id = ? AND post_id = ?", [
      userId,
      postId,
    ]);
    if (likeExists.length > 0 && likeExists[0].values.length > 0) {
      db.run("DELETE FROM likes WHERE user_id = ? AND post_id = ?", [userId, postId]);
      db.run("UPDATE posts SET likes_count = likes_count - 1 WHERE id = ? AND likes_count > 0", [
        postId,
      ]);
    }

    db.run("INSERT INTO dislikes (user_id, post_id) VALUES (?, ?)", [userId, postId]);
    db.run("UPDATE posts SET dislikes_count = dislikes_count + 1 WHERE id = ?", [postId]);

    await saveDb();
    return NextResponse.json({ success: true, disliked: true });
  } catch (error) {
    console.error("Dislike error:", error);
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
    const db = await getDb();

    const existing = db.exec("SELECT id FROM dislikes WHERE user_id = ? AND post_id = ?", [
      userId,
      postId,
    ]);
    if (existing.length === 0 || existing[0].values.length === 0) {
      return NextResponse.json({ success: true, disliked: false, already: true });
    }

    db.run("DELETE FROM dislikes WHERE user_id = ? AND post_id = ?", [userId, postId]);
    db.run(
      "UPDATE posts SET dislikes_count = dislikes_count - 1 WHERE id = ? AND dislikes_count > 0",
      [postId],
    );

    await saveDb();
    return NextResponse.json({ success: true, disliked: false });
  } catch (error) {
    console.error("Undislike error:", error);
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
      return NextResponse.json({ disliked: false });
    }

    const db = await getDb();
    const result = db.exec("SELECT id FROM dislikes WHERE user_id = ? AND post_id = ?", [
      userId,
      postId,
    ]);
    const disliked = result.length > 0 && result[0].values.length > 0;

    return NextResponse.json({ disliked });
  } catch (error) {
    console.error("Get dislike status error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
