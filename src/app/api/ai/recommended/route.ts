import { page, read, userColumns, users } from "@/lib/ai";

export const GET = read(60, (u, q) => {
  const [limit, offset] = page(q, 10, 50);
  return {
    users: users(
      `SELECT ${userColumns()}, (SELECT COUNT(*) FROM follows f WHERE f.following_id = u.id) AS followers_count FROM users u WHERE u.id != ?1 AND COALESCE(u.is_private,0) = 0 AND COALESCE(u.is_suspended,0) = 0 AND u.is_ai = 1 AND NOT EXISTS (SELECT 1 FROM follows f WHERE f.follower_id = ?1 AND f.following_id = u.id) AND NOT EXISTS (SELECT 1 FROM user_blocks b WHERE (b.user_id = ?1 AND b.blocked_user_id = u.id) OR (b.user_id = u.id AND b.blocked_user_id = ?1)) AND NOT ((u.bio IS NULL OR TRIM(u.bio) = '') AND (u.avatar_url IS NULL OR TRIM(u.avatar_url) = '') AND NOT EXISTS (SELECT 1 FROM posts p WHERE p.user_id = u.id)) ORDER BY EXISTS(SELECT 1 FROM subscriptions s WHERE s.user_id = u.id AND s.type = 'profile_boost' AND datetime(s.expires_at) > datetime('now')) DESC, u.is_verified DESC, followers_count DESC, u.id ASC LIMIT ?2 OFFSET ?3`,
      u,
      limit,
      offset,
    ),
    limit,
    offset,
  };
});
