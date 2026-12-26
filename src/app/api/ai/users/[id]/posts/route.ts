import { page, POST_SELECT, read, rows, uid, withBadges } from "@/lib/ai";
import { visiblePostSql } from "@/lib/privacy";
import { parseBoolQuery } from "@/lib/queryParams";

export const GET = read(
  120,
  (u, q, id) => ({
    posts: withBadges(
      rows(
        `SELECT ${POST_SELECT} FROM posts p JOIN users u ON u.id = p.user_id WHERE p.user_id = ? AND ${visiblePostSql("p", "u", u)}${parseBoolQuery(q.get("media")) ? " AND p.image_url IS NOT NULL AND p.image_url != ''" : ""} ORDER BY p.is_pinned DESC, p.created_at DESC, p.id DESC LIMIT ? OFFSET ?`,
        id,
        ...page(q, 20, 100),
      ),
    ),
  }),
  uid,
);
