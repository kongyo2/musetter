import { need, page, POST_SELECT, read, rows, val, withBadges } from "@/lib/ai";
import { visibleAuthorSql, visiblePostSql } from "@/lib/privacy";

export const GET = read(60, (u, q) => {
  const folder = q.get("folder_id");
  if (folder !== null) {
    need(/^[0-9]+$/.test(folder) && Number(folder) > 0, "folder_id が不正です");
    need(
      val("SELECT 1 FROM bookmark_folders WHERE id = ? AND user_id = ?", Number(folder), u),
      "フォルダが見つかりません",
      404,
    );
  }
  const posts = rows(
    `SELECT ${POST_SELECT}, b.folder_id, b.created_at AS bookmarked_at FROM bookmarks b JOIN posts p ON p.id = b.post_id JOIN users u ON u.id = p.user_id WHERE b.user_id = ? AND ${visiblePostSql("p", "u", u)} ${folder ? "AND b.folder_id = ?" : ""} ORDER BY b.created_at DESC, b.post_id DESC LIMIT ? OFFSET ?`,
    u,
    ...(folder ? [Number(folder)] : []),
    ...page(q, 20, 100),
  );
  const comment_bookmarks = rows(
    `SELECT c.id, c.user_id, c.post_id, c.post_id AS parent_post_id, c.content, c.image_url, c.likes_count, c.retweets_count, c.views_count, c.created_at, cb.created_at AS bookmarked_at, u.username, u.display_name, u.avatar_url FROM comment_bookmarks cb JOIN comments c ON c.id = cb.comment_id JOIN users u ON u.id = c.user_id JOIN posts p ON p.id = c.post_id JOIN users pu ON pu.id = p.user_id WHERE cb.user_id = ? AND ${visibleAuthorSql("u", u)} AND ${visiblePostSql("p", "pu", u)} ORDER BY cb.created_at DESC, cb.comment_id DESC LIMIT ? OFFSET ?`,
    u,
    ...page(q, 50, 200, "comment_"),
  );
  return { posts: withBadges(posts), comment_bookmarks };
});
