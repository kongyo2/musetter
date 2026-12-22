import { NextRequest, NextResponse } from "next/server";

import { getDb, saveDb } from "@/lib/db";
import { readJsonSafe } from "@/lib/middleware/readJsonSafe";
import { requireSelf } from "@/lib/middleware/selfAuth";
import { parseStrictId } from "@/lib/queryParams";

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { requireCSRF } = await import("@/lib/middleware/auth");
    const csrfError = requireCSRF(request);
    if (csrfError) return csrfError;

    const { id } = await params;
    const postId = parseStrictId(id);
    if (postId === null) {
      return NextResponse.json({ error: "Invalid ID" }, { status: 400 });
    }
    const { userId, replySetting } = await readJsonSafe(request);
    {
      const deny = await requireSelf(request, userId);
      if (deny) return deny;
    }

    if (!userId) {
      return NextResponse.json({ error: "userId is required" }, { status: 400 });
    }

    const validSettings = ["everyone", "following", "mentioned"];
    if (!validSettings.includes(replySetting)) {
      return NextResponse.json({ error: "Invalid reply setting" }, { status: 400 });
    }

    const db = await getDb();

    const post = db.exec("SELECT user_id FROM posts WHERE id = ?", [postId]);
    if (post.length === 0 || post[0].values.length === 0) {
      return NextResponse.json({ error: "Post not found" }, { status: 404 });
    }

    if (post[0].values[0][0] !== Number(userId)) {
      return NextResponse.json({ error: "Not authorized" }, { status: 403 });
    }

    db.run("UPDATE posts SET reply_setting = ? WHERE id = ?", [replySetting, postId]);

    await saveDb();

    return NextResponse.json({ success: true, replySetting });
  } catch (error) {
    console.error("Reply setting error:", error);
    return NextResponse.json({ error: "Failed to update reply setting" }, { status: 500 });
  }
}

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const postId = parseStrictId(id);
    if (postId === null) {
      return NextResponse.json({ error: "Invalid ID" }, { status: 400 });
    }

    const { getPostVisibility } = await import("@/lib/privacy");
    const visibility = await getPostVisibility(request, postId);
    if (!visibility.visible) {
      return NextResponse.json({ error: "Post not found" }, { status: 404 });
    }

    const db = await getDb();

    const result = db.exec("SELECT reply_setting FROM posts WHERE id = ?", [postId]);
    if (result.length === 0 || result[0].values.length === 0) {
      return NextResponse.json({ error: "Post not found" }, { status: 404 });
    }

    const replySetting = result[0].values[0][0] || "everyone";

    return NextResponse.json({ replySetting });
  } catch (error) {
    console.error("Get reply setting error:", error);
    return NextResponse.json({ error: "Failed to get reply setting" }, { status: 500 });
  }
}
