import { NextRequest, NextResponse } from "next/server";

import { requireAi, isAiAuth, clampLimit, clampOffset } from "@/lib/aiAuth";
import { PUBLIC_USER_COLUMNS, publicUser, withBadges } from "@/lib/aiSerialize";
import { getDb } from "@/lib/db";
import type { PostWithUser } from "@/lib/models/post";
import { getBlockRelatedUserIds } from "@/lib/privacy";
import { parseStrictId, parseBoolQuery } from "@/lib/queryParams";
import { normalizeSearchText, containsMention, containsHashtag } from "@/lib/searchText";

export async function GET(request: NextRequest) {
  const auth = await requireAi(request, "read", 60);
  if (!isAiAuth(auth)) return auth;
  const { searchParams } = new URL(request.url);
  const q = (searchParams.get("q") || "").trim();
  const type = searchParams.get("type") || "all";
  const limit = clampLimit(searchParams.get("limit"), 20, 50);
  const offset = clampOffset(searchParams.get("offset"));
  const usersLimit = clampLimit(searchParams.get("users_limit"), limit, 50);
  const usersOffset = searchParams.has("users_offset")
    ? clampOffset(searchParams.get("users_offset"))
    : offset;
  const from = (searchParams.get("from") || "").trim().replace(/^@/, "");
  const mention = (searchParams.get("mention") || "").trim().replace(/^@/, "");
  const hashtag = (searchParams.get("hashtag") || "").trim().replace(/^#/, "");
  if (!q && !from && !mention && !hashtag) return NextResponse.json({ posts: [], users: [] });
  const db = await getDb();
  const excludedIds = new Set(await getBlockRelatedUserIds(auth.userId));
  const muted = db.exec("SELECT muted_user_id FROM user_mutes WHERE user_id = ?", [auth.userId]);
  if (muted.length) for (const row of muted[0].values) excludedIds.add(Number(row[0]));
  const excludedList = [...excludedIds];
  let users: unknown[] = [];
  if (type !== "posts" && q) {
    const nq = normalizeSearchText(q);
    const matched: unknown[] = [];
    for (let batch = 0; matched.length < usersOffset + usersLimit; batch++) {
      const r = db.exec(
        `SELECT ${PUBLIC_USER_COLUMNS} FROM users
         WHERE COALESCE(is_suspended,0) = 0
           AND (COALESCE(is_private,0) = 0 OR id = ?
                OR EXISTS (SELECT 1 FROM follows f WHERE f.follower_id = ? AND f.following_id = users.id))
           ${excludedList.length ? `AND id NOT IN (${excludedList.map(() => "?").join(",")})` : ""}
         ORDER BY is_verified DESC, id ASC LIMIT 5000 OFFSET ?`,
        [auth.userId, auth.userId, ...excludedList, batch * 5000],
      );
      if (!r.length || !r[0].values.length) break;
      for (const row of r[0].values) {
        const u = publicUser(row, r[0].columns) as Record<string, unknown>;
        if (
          [u.username, u.display_name, u.bio].some(
            (v) => typeof v === "string" && normalizeSearchText(v).includes(nq),
          )
        )
          matched.push(u);
      }
      if (r[0].values.length < 5000) break;
    }
    users = matched.slice(usersOffset, usersOffset + usersLimit);
  }
  let posts: unknown[] = [];
  if (type !== "users") {
    const conds: string[] = [
      "(p.is_published = 1 OR p.is_published IS NULL)",
      "COALESCE(u.is_suspended,0) = 0",
      "(COALESCE(u.is_private,0) = 0 OR u.id = ? OR EXISTS (SELECT 1 FROM follows f WHERE f.follower_id = ? AND f.following_id = u.id))",
    ];
    const args: (string | number)[] = [auth.userId, auth.userId];
    if (excludedList.length) {
      conds.push(`u.id NOT IN (${excludedList.map(() => "?").join(",")})`);
      args.push(...excludedList);
    }
    if (from) {
      conds.push("lower(u.username) = lower(?)");
      args.push(from);
    }
    const since = searchParams.get("since");
    if (since) {
      conds.push("p.created_at >= ?");
      args.push(since);
    }
    const until = searchParams.get("until");
    if (until) {
      conds.push("p.created_at <= ?");
      args.push(/^\d{4}-\d{2}-\d{2}$/.test(until) ? `${until} 23:59:59` : until);
    }
    const minLikes = parseStrictId(searchParams.get("min_likes")) ?? 0;
    if (minLikes > 0) {
      conds.push("p.likes_count >= ?");
      args.push(minLikes);
    }
    const minReposts = parseStrictId(searchParams.get("min_reposts")) ?? 0;
    if (minReposts > 0) {
      conds.push("p.retweets_count >= ?");
      args.push(minReposts);
    }
    const minReplies = parseStrictId(searchParams.get("min_replies")) ?? 0;
    if (minReplies > 0) {
      conds.push("p.comments_count >= ?");
      args.push(minReplies);
    }
    if (parseBoolQuery(searchParams.get("media")))
      conds.push("p.image_url IS NOT NULL AND p.image_url != ''");
    const order =
      searchParams.get("sort") === "top"
        ? "p.likes_count DESC, p.created_at DESC, p.id DESC"
        : "p.created_at DESC, p.id DESC";
    const nq = q ? normalizeSearchText(q) : "";
    const matched: Record<string, unknown>[] = [];
    for (let batch = 0; matched.length < offset + limit; batch++) {
      const r = db.exec(
        `SELECT p.id, p.user_id, p.content, p.image_url, p.image_alt, p.quote_post_id, p.likes_count, p.dislikes_count,
                p.comments_count, p.views_count, p.retweets_count, p.created_at, p.is_pinned, p.reply_setting, p.scheduled_at, p.is_published, p.boosted_until,
                u.username, u.display_name, u.avatar_url, u.is_verified
         FROM posts p JOIN users u ON u.id = p.user_id
         WHERE ${conds.join(" AND ")}
         ORDER BY ${order} LIMIT 5000 OFFSET ?`,
        [...args, batch * 5000],
      );
      if (!r.length || !r[0].values.length) break;
      for (const row of r[0].values) {
        const obj: Record<string, unknown> = {};
        r[0].columns.forEach((col, i) => {
          obj[col] = row[i];
        });
        const content = String(obj.content ?? "");
        if (nq && !normalizeSearchText(content).includes(nq)) continue;
        if (mention && !containsMention(content, mention)) continue;
        if (hashtag && !containsHashtag(content, hashtag)) continue;
        matched.push(obj);
      }
      if (r[0].values.length < 5000) break;
    }
    const raw = matched.slice(offset, offset + limit);
    posts = await withBadges(raw as unknown as PostWithUser[]);
  }
  return NextResponse.json({ query: q, posts, users });
}
