import { api, page, rows } from "@/lib/open";
import { openSql } from "@/lib/privacy";

import { profile } from "../profile";

export const GET = api(
  "Get user likes error:",
  async (r, p, q) => {
    const [id, v] = await profile(r, p);
    return rows(
      `SELECT p.id, p.user_id, p.content, p.image_url, p.image_alt, p.created_at, p.likes_count, p.comments_count, p.views_count, p.retweets_count, p.quote_post_id, u.username, u.display_name, u.avatar_url FROM likes l JOIN posts p ON l.post_id = p.id JOIN users u ON p.user_id = u.id WHERE l.user_id = ? AND (p.is_published = 1 OR p.is_published IS NULL) AND ${openSql("u", v)} ORDER BY l.created_at DESC, p.id DESC LIMIT ? OFFSET ?`,
      id,
      ...page(q, 500, 500),
    );
  },
  "Failed to get likes",
);
