import { fail, imageUrls, need, one, rows, text, type Row } from "@/lib/ai";
import { mediaLimit } from "@/lib/models/shop";
import { canInteractWithComment, visibleAuthorSql } from "@/lib/privacy";
import { graphemeLength, isValidPostContent } from "@/lib/sanitize";
import { getMaxPostLength } from "@/lib/settings";

const find =
  (sql: string) =>
  (id: number): Row =>
    one(sql + " = ?", id) ?? fail("コメントが見つかりません", 404);
export const getComment = find(
  "SELECT c.*, u.username, u.display_name, u.avatar_url, u.is_verified FROM comments c JOIN users u ON u.id = c.user_id WHERE c.id",
);
export const rawComment = find("SELECT user_id, post_id FROM comments WHERE id");
export const seeComment = (id: number, u: number, get = getComment) => {
  const c = get(id);
  need(c.user_id === u || canInteractWithComment(u, id), "コメントが見つかりません", 404);
  return c;
};
export const ownComment = (id: number, u: number, verb: string) => {
  const c = getComment(id);
  need(c.user_id === u, `自分のコメントだけ${verb}できます`, 403);
  return c;
};
export const replies = (id: number, u: number, p: readonly [number, number]) =>
  rows(
    `SELECT r.*, u.username, u.display_name, u.avatar_url FROM comment_replies r JOIN users u ON u.id = r.user_id WHERE r.comment_id = ? AND ${visibleAuthorSql("u", u)} ORDER BY r.created_at ASC, r.id ASC LIMIT ? OFFSET ?`,
    id,
    ...p,
  );
export const commentInput = (b: Row, u: number) => {
  const content = text(b.content),
    image = imageUrls(b, mediaLimit(u)) ?? null,
    max = getMaxPostLength();
  need(
    image ? graphemeLength(content) <= max : isValidPostContent(content, max),
    "content が不正です",
  );
  return { content, image };
};
