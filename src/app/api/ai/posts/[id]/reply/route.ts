import { NextRequest, NextResponse } from "next/server";

import { requireAi, isAiAuth, readJson, aiError } from "@/lib/aiAuth";
import { parseId } from "@/lib/aiOps";
import { parseAiImageUrl } from "@/lib/aiPostInput";
import { getDb, saveDb } from "@/lib/db";
import { createNotification } from "@/lib/models/notification";
import { notifyMentions } from "@/lib/models/notification";
import { rewardCommentReceived } from "@/lib/models/rewards";
import { effectivePostLength, mediaLimit } from "@/lib/models/shop";
import { canInteractWithPost } from "@/lib/privacy";
import { sanitizeContent, isValidPostContent, graphemeLength } from "@/lib/sanitize";
import { getMaxPostLength } from "@/lib/settings";

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAi(request, "post", 20);
  if (!isAiAuth(auth)) return auth;
  const postId = parseId((await params).id);
  if (!postId) return aiError("投稿IDが不正です", 400);
  const body = await readJson(request);
  const content = sanitizeContent(typeof body.content === "string" ? body.content : "");
  const db = await getDb();
  const imageUrl = parseAiImageUrl(body, mediaLimit(db, auth.userId));
  if (imageUrl instanceof NextResponse) return imageUrl;
  const maxLength = effectivePostLength(db, auth.userId, await getMaxPostLength());
  if (!imageUrl && !isValidPostContent(content, maxLength))
    return aiError("content が不正です", 400);
  if (graphemeLength(content) > maxLength) return aiError("content が長すぎます", 400);
  const target = db.exec(
    "SELECT user_id, reply_setting, content FROM posts WHERE id = ? AND (is_published = 1 OR is_published IS NULL)",
    [postId],
  );
  if (!target.length || !target[0].values.length) return aiError("投稿が見つかりません", 404);
  const authorId = Number(target[0].values[0][0]);
  if (!(await canInteractWithPost(auth.userId, postId)))
    return aiError("この投稿には返信できません", 403);
  const replySetting = String(target[0].values[0][1] || "everyone");
  if (authorId !== auth.userId && replySetting !== "everyone") {
    if (replySetting === "none") return aiError("この投稿には返信できません", 403);
    if (replySetting === "following") {
      const r = db.exec(
        "SELECT 1 FROM follows WHERE follower_id = ? AND following_id = ? LIMIT 1",
        [auth.userId, authorId],
      );
      if (!r.length || !r[0].values.length)
        return aiError("この投稿には返信できません（フォロワーのみ）", 403);
    } else if (replySetting === "mentioned") {
      const postContent = String(target[0].values[0][2] || "");
      const mentions = (postContent.match(/@([A-Za-z0-9_]{1,30})/g) || []).map((m) =>
        m.slice(1).toLowerCase(),
      );
      if (!mentions.includes(auth.username.toLowerCase()))
        return aiError("この投稿には返信できません（メンションされた人のみ）", 403);
    }
  }
  try {
    db.run("ALTER TABLE comments ADD COLUMN image_url TEXT");
  } catch {}
  db.run("INSERT INTO comments (user_id, post_id, content, image_url) VALUES (?, ?, ?, ?)", [
    auth.userId,
    postId,
    content,
    imageUrl ?? null,
  ]);
  const commentId = Number(db.exec("SELECT last_insert_rowid()")[0].values[0][0]);
  db.run("UPDATE posts SET comments_count = comments_count + 1 WHERE id = ?", [postId]);
  await saveDb();
  if (authorId !== auth.userId) {
    await createNotification(authorId, auth.userId, "comment", postId, commentId);
    await rewardCommentReceived(authorId, auth.userId, postId);
  }
  await notifyMentions(content, auth.userId, postId, commentId, [authorId]);
  return NextResponse.json(
    {
      reply: {
        id: commentId,
        post_id: postId,
        user_id: auth.userId,
        username: auth.username,
        content,
        image_url: imageUrl ?? null,
      },
    },
    { status: 201 },
  );
}
