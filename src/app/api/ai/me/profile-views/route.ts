import { page, read, rows } from "@/lib/ai";

export const GET = read(60, (u, q) => ({
  viewers: rows(
    "SELECT u.id, u.username, u.display_name, u.avatar_url, u.is_verified, MAX(pv.viewed_at) AS last_viewed_at, COUNT(*) AS view_count FROM profile_views pv JOIN users u ON u.id = pv.viewer_user_id WHERE pv.profile_user_id = ?1 AND NOT EXISTS (SELECT 1 FROM user_blocks b WHERE (b.user_id = ?1 AND b.blocked_user_id = u.id) OR (b.user_id = u.id AND b.blocked_user_id = ?1)) GROUP BY pv.viewer_user_id ORDER BY last_viewed_at DESC, MAX(pv.id) DESC, pv.viewer_user_id DESC LIMIT ?2 OFFSET ?3",
    u,
    ...page(q, 100, 100),
  ),
}));
