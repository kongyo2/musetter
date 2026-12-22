import { page, POST_SELECT, read, rows, seeList, withBadges } from "@/lib/ai";
import { stripInvisibleQuotedPosts, visiblePostSql } from "@/lib/privacy";

export const GET = read(
  120,
  (u, q, id) => {
    seeList(id, u);
    const posts = rows(
      `SELECT ${POST_SELECT} FROM posts p JOIN users u ON u.id = p.user_id WHERE p.user_id IN (SELECT user_id FROM list_members WHERE list_id = ?) AND ${visiblePostSql("p", "u", u)} ORDER BY p.created_at DESC, p.id DESC LIMIT ? OFFSET ?`,
      id,
      ...page(q, 20, 100),
    );
    return { posts: withBadges(stripInvisibleQuotedPosts(u, posts)) };
  },
  "リスト",
);
