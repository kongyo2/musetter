import { NextRequest, NextResponse } from "next/server";

import { getDb } from "@/lib/db";
import { purgePostChildren } from "@/lib/dbCleanup";
import { verifyAccessToken } from "@/lib/middleware/auth";
import { readJsonSafe } from "@/lib/middleware/readJsonSafe";
import { getPollByPostId } from "@/lib/models/poll";
import { getQuotedPostsByIds } from "@/lib/models/post";
import { getViewerId, isBlockedBetween, canViewUserContent } from "@/lib/privacy";
import { sanitizeContent } from "@/lib/sanitize";
import { getMaxPostLength } from "@/lib/settings";
import { deleteUploadIfUnused } from "@/lib/uploadCleanup";
import { parseDbDate } from "@/lib/utils/date";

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

    const db = await getDb();
    const result = db.exec(
      `
      SELECT 
        p.id,
        p.content,
        p.image_url,
        p.image_alt,
        p.quote_post_id,
        p.likes_count,
        p.comments_count,
        p.views_count,
        p.retweets_count,
        p.created_at,
        p.is_published,
        u.id as user_id,
        u.username,
        u.display_name,
        u.avatar_url,
        u.is_verified
      FROM posts p
      JOIN users u ON p.user_id = u.id
      WHERE p.id = ?
    `,
      [postId],
    );

    if (result.length === 0 || result[0].values.length === 0) {
      return NextResponse.json({ error: "Post not found" }, { status: 404 });
    }

    const columns = result[0].columns;
    const row = result[0].values[0];
    const post: Record<string, unknown> = {};
    columns.forEach((col, idx) => {
      post[col] = row[idx];
    });

    const viewerIdForPost = await getViewerId(request);
    if (await isBlockedBetween(viewerIdForPost, post.user_id as number)) {
      return NextResponse.json({ error: "Post not found" }, { status: 404 });
    }
    if (Number(post.is_published) === 0 && viewerIdForPost !== Number(post.user_id)) {
      return NextResponse.json({ error: "Post not found" }, { status: 404 });
    }
    if (!(await canViewUserContent(viewerIdForPost, post.user_id as number))) {
      return NextResponse.json({ error: "Post not found" }, { status: 404 });
    }

    const bookmarkCountResult = db.exec(
      "SELECT COUNT(*) as count FROM bookmarks WHERE post_id = ?",
      [postId],
    );
    const bookmarksCount = bookmarkCountResult.length > 0 ? bookmarkCountResult[0].values[0][0] : 0;
    post.bookmarks_count = bookmarksCount;

    const poll = await getPollByPostId(postId, viewerIdForPost ?? undefined);
    post.poll = poll;

    if (post.quote_post_id) {
      const quotedPostsMap = await getQuotedPostsByIds([post.quote_post_id as number]);
      post.quoted_post = quotedPostsMap.get(post.quote_post_id as number) || null;
    }

    {
      const { getViewerId, stripInvisibleQuotedPosts } = await import("@/lib/privacy");
      await stripInvisibleQuotedPosts(await getViewerId(request), [post]);
    }

    return NextResponse.json(post);
  } catch (error) {
    console.error("Get post error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function PUT(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { requireCSRF } = await import("@/lib/middleware/auth");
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

    const { userId, content } = await readJsonSafe(request);

    if (!userId || Number(userId) !== authUser.userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
    }

    if (typeof content !== "string" || !content.trim()) {
      return NextResponse.json({ error: "content is required" }, { status: 400 });
    }

    const maxPostLength = await getMaxPostLength();
    if (content.length > maxPostLength) {
      return NextResponse.json(
        { error: "本文は" + maxPostLength + "文字以内で入力してください" },
        { status: 400 },
      );
    }

    const db = await getDb();

    const post = db.exec(`SELECT user_id, created_at FROM posts WHERE id = ?`, [postId]);
    if (post.length === 0 || post[0].values.length === 0) {
      return NextResponse.json({ error: "Post not found" }, { status: 404 });
    }

    if (Number(post[0].values[0][0]) !== authUser.userId) {
      return NextResponse.json({ error: "Not authorized" }, { status: 403 });
    }

    const createdAt = parseDbDate(post[0].values[0][1] as string);
    const now = new Date();
    const diffMinutes = (now.getTime() - createdAt.getTime()) / (1000 * 60);

    if (diffMinutes > 30) {
      return NextResponse.json(
        { error: "投稿から30分以上経過しているため編集できません" },
        { status: 400 },
      );
    }

    const currentContent = db.exec("SELECT content FROM posts WHERE id = ?", [postId]);
    if (currentContent.length > 0 && currentContent[0].values.length > 0) {
      const oldContent = currentContent[0].values[0][0] as string;
      db.run("INSERT INTO post_edit_history (post_id, content) VALUES (?, ?)", [
        postId,
        oldContent,
      ]);
    }

    db.run("UPDATE posts SET content = ? WHERE id = ?", [sanitizeContent(content).trim(), postId]);

    const { saveDb } = await import("@/lib/db");
    await saveDb();

    return NextResponse.json({ success: true, message: "投稿を更新しました" });
  } catch (error) {
    console.error("Update post error:", error);
    return NextResponse.json({ error: "Failed to update post" }, { status: 500 });
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { requireCSRF } = await import("@/lib/middleware/auth");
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

    let bodyUserId: number | null = null;
    try {
      const body = await readJsonSafe(request);
      if (body && typeof body.userId === "number") bodyUserId = body.userId;
    } catch {
      bodyUserId = null;
    }
    if (bodyUserId !== null && bodyUserId !== authUser.userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
    }
    const userId = authUser.userId;

    const db = await getDb();

    const post = db.exec("SELECT user_id, image_url FROM posts WHERE id = ?", [postId]);
    if (post.length === 0 || post[0].values.length === 0) {
      return NextResponse.json({ error: "Post not found" }, { status: 404 });
    }

    if (post[0].values[0][0] !== userId) {
      return NextResponse.json({ error: "Not authorized" }, { status: 403 });
    }

    purgePostChildren(db, postId);

    db.run("DELETE FROM posts WHERE id = ?", [postId]);

    const { saveDb } = await import("@/lib/db");
    await saveDb();

    await deleteUploadIfUnused(db, post[0].values[0][1] as string | null);

    try {
      const { invalidateTrendsCache } = await import("@/lib/trendsCache");
      invalidateTrendsCache();
    } catch {}

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Delete post error:", error);
    return NextResponse.json({ error: "Failed to delete post" }, { status: 500 });
  }
}
