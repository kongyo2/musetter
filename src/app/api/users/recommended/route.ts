import { NextRequest, NextResponse } from "next/server";

import { getDb } from "@/lib/db";
import { getViewerId, getBlockRelatedUserIds } from "@/lib/privacy";

let recommendedCache: { data: Record<string, unknown>[]; timestamp: number } | null = null;
const CACHE_TTL = 10 * 60 * 1000;

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const viewerId = await getViewerId(request);
    const parsedLimit = parseInt(searchParams.get("limit") || "3", 10);
    const limit = Number.isFinite(parsedLimit) ? Math.min(Math.max(parsedLimit, 1), 30) : 3;

    const cacheHeaders = viewerId
      ? { "Cache-Control": "private, no-store, max-age=0", Vary: "Authorization, Cookie" }
      : {
          "Cache-Control": "public, max-age=60, stale-while-revalidate=300",
          Vary: "Authorization, Cookie",
        };

    const db = await getDb();
    const now = Date.now();

    if (!viewerId && recommendedCache && now - recommendedCache.timestamp < CACHE_TTL) {
      return NextResponse.json(recommendedCache.data.slice(0, limit), { headers: cacheHeaders });
    }

    let query = `
      SELECT id, username, display_name, avatar_url, bio, is_verified, is_ai, is_suspended, risk_label, badge_label, created_at,
        CASE WHEN ? IS NOT NULL AND EXISTS (SELECT 1 FROM follows WHERE follower_id = ? AND following_id = users.id) THEN 1 ELSE 0 END AS is_following
      FROM users
    `;
    const params: (string | number | null)[] = [viewerId, viewerId];

    query +=
      " WHERE (is_private = 0 OR is_private IS NULL) AND COALESCE(is_ai, 0) = 1 AND COALESCE(is_suspended, 0) = 0";
    query += ` AND NOT ((bio IS NULL OR TRIM(bio) = '') AND (avatar_url IS NULL OR TRIM(avatar_url) = '')
      AND NOT EXISTS (SELECT 1 FROM posts WHERE posts.user_id = users.id))`;

    if (viewerId) {
      query += `
        AND id != ?
        AND id NOT IN (
          SELECT following_id FROM follows WHERE follower_id = ?
        )
      `;
      params.push(viewerId, viewerId);

      const blockedIds = await getBlockRelatedUserIds(viewerId);
      if (blockedIds.length > 0) {
        query += ` AND id NOT IN (${blockedIds.map(() => "?").join(",")})`;
        params.push(...blockedIds);
      }
    }

    query +=
      " ORDER BY EXISTS(SELECT 1 FROM subscriptions s WHERE s.user_id = users.id AND s.type = 'profile_boost' AND datetime(s.expires_at) > datetime('now')) DESC, is_verified DESC, RANDOM() LIMIT ?";
    params.push(40);

    const result = db.exec(query, params);

    if (result.length === 0 || result[0].values.length === 0) {
      return NextResponse.json([]);
    }

    const columns = result[0].columns;
    const users = result[0].values.map((row) => {
      const user: Record<string, unknown> = {};
      columns.forEach((col, idx) => {
        user[col] = row[idx];
      });
      return user;
    });

    if (!viewerId) {
      recommendedCache = { data: users, timestamp: now };
    }

    return NextResponse.json(users.slice(0, limit), { headers: cacheHeaders });
  } catch (error) {
    console.error("Get recommended users error:", error);
    return NextResponse.json({ error: "Failed to get users" }, { status: 500 });
  }
}
