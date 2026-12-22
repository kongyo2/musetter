import { page, read, rows, uid } from "@/lib/ai";
import { canViewUserContent, visibleAuthorSql } from "@/lib/privacy";

export const GET = read(
  120,
  (u, q, id) => ({
    replies: canViewUserContent(u, id)
      ? rows(
          `SELECT c.id, c.post_id, c.content, c.likes_count, c.dislikes_count, c.retweets_count, c.created_at, p.content AS post_content, pu.username AS post_author_username FROM comments c JOIN posts p ON p.id = c.post_id JOIN users pu ON pu.id = p.user_id JOIN users cu ON cu.id = c.user_id WHERE c.user_id = ? AND (p.is_published = 1 OR p.is_published IS NULL OR p.user_id = ${u}) AND ${visibleAuthorSql("pu", u)} AND ${visibleAuthorSql("cu", u)} ORDER BY c.created_at DESC, c.id DESC LIMIT ? OFFSET ?`,
          id,
          ...page(q, 20, 100),
        )
      : [],
  }),
  uid,
);
