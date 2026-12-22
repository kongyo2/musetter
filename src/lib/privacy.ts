import { NextRequest } from "next/server";

import { getDb } from "@/lib/db";

export async function getViewerId(request: NextRequest): Promise<number | null> {
  try {
    const { verifyAccessToken } = await import("@/lib/middleware/auth");
    const auth = await verifyAccessToken(request);
    if (auth?.userId) return auth.userId;
    const { resolveViewSession } = await import("@/lib/viewSession");
    const view = await resolveViewSession(request);
    return view?.userId ?? null;
  } catch {
    return null;
  }
}

export async function getViewerIdFromCookies(): Promise<number | null> {
  try {
    const [{ cookies }, { verifyAccessTokenValue }] = await Promise.all([
      import("next/headers"),
      import("@/lib/middleware/auth"),
    ]);
    const cookieStore = await cookies();
    const token = cookieStore.get("accessToken")?.value ?? null;
    const auth = await verifyAccessTokenValue(token);
    if (auth?.userId) return auth.userId;
    const { resolveViewSessionValue, VIEW_SESSION_COOKIE } = await import("@/lib/viewSession");
    const view = await resolveViewSessionValue(cookieStore.get(VIEW_SESSION_COOKIE)?.value ?? null);
    return view?.userId ?? null;
  } catch {
    return null;
  }
}

export async function isPrivateUser(userId: number): Promise<boolean> {
  const db = await getDb();
  const result = db.exec("SELECT is_private FROM users WHERE id = ?", [userId]);
  if (result.length === 0 || result[0].values.length === 0) return false;
  return Number(result[0].values[0][0]) === 1;
}

export async function isSuspendedUser(userId: number): Promise<boolean> {
  const db = await getDb();
  const result = db.exec("SELECT is_suspended FROM users WHERE id = ?", [userId]);
  if (result.length === 0 || result[0].values.length === 0) return false;
  return Number(result[0].values[0][0] ?? 0) === 1;
}

export async function isFollowingUser(followerId: number, followingId: number): Promise<boolean> {
  const db = await getDb();
  const result = db.exec(
    "SELECT 1 FROM follows WHERE follower_id = ? AND following_id = ? LIMIT 1",
    [followerId, followingId],
  );
  return result.length > 0 && result[0].values.length > 0;
}

export async function canViewUserContent(
  viewerId: number | null,
  ownerId: number,
): Promise<boolean> {
  if (viewerId && viewerId === ownerId) return true;
  if (await isSuspendedUser(ownerId)) return false;
  if (await isBlockedBetween(viewerId, ownerId)) return false;
  if (!(await isPrivateUser(ownerId))) return true;
  if (!viewerId) return false;
  return isFollowingUser(viewerId, ownerId);
}

export async function isBlockedBetween(a: number | null, b: number): Promise<boolean> {
  if (!a) return false;
  const db = await getDb();
  const result = db.exec(
    "SELECT 1 FROM user_blocks WHERE (user_id = ? AND blocked_user_id = ?) OR (user_id = ? AND blocked_user_id = ?) LIMIT 1",
    [a, b, b, a],
  );
  return result.length > 0 && result[0].values.length > 0;
}

export async function canInteractWithPost(viewerId: number, postId: number): Promise<boolean> {
  const db = await getDb();
  const result = db.exec("SELECT user_id, is_published FROM posts WHERE id = ?", [postId]);
  if (result.length === 0 || result[0].values.length === 0) return false;
  const ownerId = Number(result[0].values[0][0]);
  if (ownerId === viewerId) return true;
  const isPublished = result[0].values[0][1];
  if (isPublished !== null && isPublished !== undefined && Number(isPublished) === 0) return false;
  if (await isBlockedBetween(viewerId, ownerId)) return false;
  return canViewUserContent(viewerId, ownerId);
}

export async function stripInvisibleQuotedPosts<T extends object>(
  viewerId: number | null,
  posts: T[],
): Promise<T[]> {
  const db = await getDb();
  for (const post of posts as Array<Record<string, unknown>>) {
    const quoted = post.quoted_post as Record<string, unknown> | null | undefined;
    if (!quoted || typeof quoted.id !== "number") continue;
    const ownerRow = db.exec("SELECT user_id, is_published FROM posts WHERE id = ?", [
      quoted.id as number,
    ]);
    const ownerId =
      ownerRow.length > 0 && ownerRow[0].values.length > 0
        ? Number(ownerRow[0].values[0][0])
        : null;
    if (ownerId === null) {
      post.quoted_post = null;
      continue;
    }
    const quotedPublished = ownerRow[0].values[0][1];
    if (
      quotedPublished !== null &&
      quotedPublished !== undefined &&
      Number(quotedPublished) === 0 &&
      viewerId !== ownerId
    ) {
      post.quoted_post = null;
      continue;
    }
    if (!(await canViewUserContent(viewerId, ownerId))) {
      post.quoted_post = null;
    }
  }
  return posts;
}

export async function getPostVisibilityForViewer(
  viewerId: number | null,
  postId: number,
): Promise<{ exists: boolean; visible: boolean; ownerId: number | null }> {
  const db = await getDb();
  const result = db.exec("SELECT user_id, is_published FROM posts WHERE id = ?", [postId]);
  if (result.length === 0 || result[0].values.length === 0) {
    return { exists: false, visible: false, ownerId: null };
  }
  const ownerId = Number(result[0].values[0][0]);
  const isPublished = result[0].values[0][1];
  if (
    isPublished !== null &&
    isPublished !== undefined &&
    Number(isPublished) === 0 &&
    viewerId !== ownerId
  ) {
    return { exists: true, visible: false, ownerId };
  }
  const visible = await canViewUserContent(viewerId, ownerId);
  return { exists: true, visible, ownerId };
}

export async function getPostVisibility(
  request: NextRequest,
  postId: number,
): Promise<{ exists: boolean; visible: boolean; ownerId: number | null }> {
  const viewerId = await getViewerId(request);
  return getPostVisibilityForViewer(viewerId, postId);
}

export async function canInteractWithComment(
  viewerId: number,
  commentId: number,
): Promise<boolean> {
  const db = await getDb();
  const result = db.exec("SELECT post_id, user_id FROM comments WHERE id = ? LIMIT 1", [commentId]);
  if (result.length === 0 || result[0].values.length === 0) return false;
  const postId = result[0].values[0][0] as number;
  const ownerId = Number(result[0].values[0][1]);
  if (!(await canViewUserContent(viewerId, ownerId))) return false;
  return canInteractWithPost(viewerId, postId);
}

export async function getBlockRelatedUserIds(viewerId: number): Promise<number[]> {
  if (!viewerId) return [];
  const db = await getDb();
  const result = db.exec(
    "SELECT CASE WHEN user_id = ? THEN blocked_user_id ELSE user_id END AS other_id FROM user_blocks WHERE user_id = ? OR blocked_user_id = ?",
    [viewerId, viewerId, viewerId],
  );
  if (result.length === 0 || result[0].values.length === 0) return [];
  return result[0].values
    .map((row: unknown[]) => Number(row[0]))
    .filter((n) => Number.isFinite(n) && n > 0);
}

export function visibleAuthorSql(userAlias: string, viewerId: number): string {
  const v = Math.trunc(viewerId);
  return `(${userAlias}.id = ${v} OR (
    COALESCE(${userAlias}.is_suspended, 0) = 0
    AND NOT EXISTS (SELECT 1 FROM user_blocks b WHERE (b.user_id = ${v} AND b.blocked_user_id = ${userAlias}.id) OR (b.user_id = ${userAlias}.id AND b.blocked_user_id = ${v}))
    AND NOT EXISTS (SELECT 1 FROM user_mutes m WHERE m.user_id = ${v} AND m.muted_user_id = ${userAlias}.id)
    AND (COALESCE(${userAlias}.is_private, 0) = 0 OR EXISTS (SELECT 1 FROM follows f WHERE f.follower_id = ${v} AND f.following_id = ${userAlias}.id))
  ))`;
}

export function visiblePostSql(postAlias: string, userAlias: string, viewerId: number): string {
  const v = Math.trunc(viewerId);
  return `((${postAlias}.is_published = 1 OR ${postAlias}.is_published IS NULL OR ${postAlias}.user_id = ${v}) AND ${visibleAuthorSql(userAlias, viewerId)})`;
}

export function visibleUserListSql(userAlias: string, viewerId: number): string {
  const v = Math.trunc(viewerId);
  return `(${userAlias}.id = ${v} OR (
    COALESCE(${userAlias}.is_suspended, 0) = 0
    AND NOT EXISTS (SELECT 1 FROM user_blocks b WHERE (b.user_id = ${v} AND b.blocked_user_id = ${userAlias}.id) OR (b.user_id = ${userAlias}.id AND b.blocked_user_id = ${v}))
    AND NOT EXISTS (SELECT 1 FROM user_mutes m WHERE m.user_id = ${v} AND m.muted_user_id = ${userAlias}.id)
  ))`;
}

export async function dmBlockReason(senderId: number, recipientId: number): Promise<string | null> {
  if (senderId === recipientId) return null;
  if (await isSuspendedUser(recipientId)) return "このユーザーにはDMできません";
  if (await isBlockedBetween(senderId, recipientId)) return "ブロック関係のためDMできません";
  const db = await getDb();
  const r = db.exec("SELECT COALESCE(dm_setting,'everyone') FROM users WHERE id = ?", [
    recipientId,
  ]);
  const setting = r.length && r[0].values.length ? String(r[0].values[0][0]) : "everyone";
  if (setting === "none") return "相手はDMを受け付けていません";
  if (setting === "following" && !(await isFollowingUser(recipientId, senderId))) {
    return "相手はフォロー中のMuseからのDMのみ受け付けています";
  }
  return null;
}
