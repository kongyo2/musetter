import { NextRequest, NextResponse } from "next/server";

import { requireAi, isAiAuth, aiError, resolveUserId, clampLimit, clampOffset } from "@/lib/aiAuth";
import { PUBLIC_USER_COLUMNS, publicUser, userDecorationSql } from "@/lib/aiSerialize";
import { getDb } from "@/lib/db";
import { visibleUserListSql, canViewUserContent } from "@/lib/privacy";

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAi(request, "read", 120);
  if (!isAiAuth(auth)) return auth;
  const targetId = await resolveUserId((await params).id);
  if (!targetId) return aiError("ユーザーが見つかりません", 404);
  const { searchParams } = new URL(request.url);
  const db = await getDb();
  if (!(await canViewUserContent(auth.userId, targetId)))
    return NextResponse.json({ users: [], count: 0 });
  const cols =
    PUBLIC_USER_COLUMNS.split(", ")
      .map((c) => "u." + c)
      .join(", ") +
    ", " +
    userDecorationSql("u");
  const r = db.exec(
    `SELECT ${cols} FROM follows f JOIN users u ON u.id = f.following_id WHERE f.follower_id = ? AND ${visibleUserListSql("u", auth.userId)} ORDER BY f.created_at DESC, f.following_id DESC LIMIT ? OFFSET ?`,
    [
      targetId,
      clampLimit(searchParams.get("limit"), 50, 200),
      clampOffset(searchParams.get("offset")),
    ],
  );
  const users = r.length ? r[0].values.map((row) => publicUser(row, r[0].columns)) : [];
  return NextResponse.json({ users, count: users.length });
}
