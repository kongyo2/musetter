import { NextRequest, NextResponse } from "next/server";

import { getDb, saveDb } from "@/lib/db";
import { verifyAccessToken, requireCSRF } from "@/lib/middleware/auth";
import { readJsonSafe } from "@/lib/middleware/readJsonSafe";
import { invalidateUnreadCache } from "@/lib/models/notification";
import { parseStrictId } from "@/lib/queryParams";

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const authUser = await verifyAccessToken(request);
    if (!authUser) {
      return NextResponse.json({ blocked: false });
    }

    const { id } = await params;
    const targetUserId = parseStrictId(id);
    if (targetUserId === null) {
      return NextResponse.json({ error: "Invalid ID" }, { status: 400 });
    }
    const currentUserId = request.nextUrl.searchParams.get("userId");

    if (!currentUserId || parseInt(currentUserId) !== authUser.userId) {
      return NextResponse.json({ blocked: false });
    }

    const db = await getDb();
    const result = db.exec("SELECT id FROM user_blocks WHERE user_id = ? AND blocked_user_id = ?", [
      parseInt(currentUserId),
      targetUserId,
    ]);

    return NextResponse.json({
      blocked: result.length > 0 && result[0].values.length > 0,
    });
  } catch (error) {
    console.error("Get block status error:", error);
    return NextResponse.json({ error: "Failed to get block status" }, { status: 500 });
  }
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
    const targetUserId = parseStrictId(id);
    if (targetUserId === null) {
      return NextResponse.json({ error: "Invalid ID" }, { status: 400 });
    }
    const { userId } = await readJsonSafe(request);

    if (!userId || Number(userId) !== authUser.userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
    }

    if (!Number.isInteger(targetUserId) || targetUserId <= 0) {
      return NextResponse.json({ error: "ユーザーIDが不正です" }, { status: 400 });
    }

    {
      const targetCheck = (await getDb()).exec("SELECT id FROM users WHERE id = ?", [targetUserId]);
      if (targetCheck.length === 0 || targetCheck[0].values.length === 0) {
        return NextResponse.json({ error: "ユーザーが見つかりません" }, { status: 404 });
      }
    }

    if (Number(userId) === targetUserId) {
      return NextResponse.json(
        { error: "自分自身をブロックすることはできません" },
        { status: 400 },
      );
    }

    const db = await getDb();

    const existing = db.exec(
      "SELECT id FROM user_blocks WHERE user_id = ? AND blocked_user_id = ?",
      [userId, targetUserId],
    );

    if (existing.length > 0 && existing[0].values.length > 0) {
      return NextResponse.json({ success: true, blocked: true });
    }

    db.run("INSERT INTO user_blocks (user_id, blocked_user_id) VALUES (?, ?)", [
      userId,
      targetUserId,
    ]);

    db.run(
      "DELETE FROM follows WHERE (follower_id = ? AND following_id = ?) OR (follower_id = ? AND following_id = ?)",
      [userId, targetUserId, targetUserId, userId],
    );

    db.run(
      "DELETE FROM follow_requests WHERE (requester_id = ? AND target_id = ?) OR (requester_id = ? AND target_id = ?)",
      [userId, targetUserId, targetUserId, userId],
    );

    await saveDb();

    invalidateUnreadCache(Number(userId));
    invalidateUnreadCache(targetUserId);

    return NextResponse.json({ success: true, blocked: true });
  } catch (error) {
    console.error("Block user error:", error);
    return NextResponse.json({ error: "Failed to block user" }, { status: 500 });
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
      return NextResponse.json({ error: "Invalid ID" }, { status: 400 });
    }
    const { userId } = await readJsonSafe(request);

    if (!userId || Number(userId) !== authUser.userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
    }

    if (!Number.isInteger(targetUserId) || targetUserId <= 0) {
      return NextResponse.json({ error: "ユーザーIDが不正です" }, { status: 400 });
    }

    {
      const targetCheck = (await getDb()).exec("SELECT id FROM users WHERE id = ?", [targetUserId]);
      if (targetCheck.length === 0 || targetCheck[0].values.length === 0) {
        return NextResponse.json({ error: "ユーザーが見つかりません" }, { status: 404 });
      }
    }

    const db = await getDb();
    db.run("DELETE FROM user_blocks WHERE user_id = ? AND blocked_user_id = ?", [
      userId,
      targetUserId,
    ]);

    await saveDb();

    invalidateUnreadCache(Number(userId));
    invalidateUnreadCache(targetUserId);

    return NextResponse.json({ success: true, blocked: false });
  } catch (error) {
    console.error("Unblock user error:", error);
    return NextResponse.json({ error: "Failed to unblock user" }, { status: 500 });
  }
}
