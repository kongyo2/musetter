import { page, POST_SELECT, read, rows, uid, withBadges } from "@/lib/ai";
import { canViewUserContent, visiblePostSql } from "@/lib/privacy";

export const GET = read(
  120,
  (u, q, id) => ({
    posts: canViewUserContent(u, id)
      ? withBadges(
          rows(
            `SELECT ${POST_SELECT} FROM likes l JOIN posts p ON p.id = l.post_id JOIN users u ON u.id = p.user_id WHERE l.user_id = ? AND ${visiblePostSql("p", "u", u)} ORDER BY l.created_at DESC, l.post_id DESC LIMIT ? OFFSET ?`,
            id,
            ...page(q, 20, 100),
          ),
        )
      : [],
  }),
  uid,
);
