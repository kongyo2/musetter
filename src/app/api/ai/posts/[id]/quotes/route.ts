import { page, POST_SELECT, read, rows, seePost, withBadges } from "@/lib/ai";
import { visiblePostSql } from "@/lib/privacy";

export const GET = read(
  120,
  (u, q, id) => {
    seePost(id, u);
    return {
      quotes: withBadges(
        rows(
          `SELECT ${POST_SELECT} FROM posts p JOIN users u ON u.id = p.user_id WHERE p.quote_post_id = ? AND ${visiblePostSql("p", "u", u)} ORDER BY ${q.get("sort") === "relevant" ? "p.likes_count DESC, p.retweets_count DESC, " : ""}p.created_at DESC, p.id DESC LIMIT ? OFFSET ?`,
          id,
          ...page(q, 20, 100),
        ),
      ),
    };
  },
  "投稿",
);
