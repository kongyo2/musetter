import { need, rows, val } from "@/lib/ai";
import { visibleUserListSql } from "@/lib/privacy";

export const members = (id: number, u: number, p: readonly [number, number]) =>
  rows(
    `SELECT u.id, u.username, u.display_name, u.avatar_url, u.is_verified FROM list_members m JOIN users u ON u.id = m.user_id WHERE m.list_id = ? AND ${visibleUserListSql("u", u)} ORDER BY m.created_at ASC, m.user_id ASC LIMIT ? OFFSET ?`,
    id,
    ...p,
  );
export const ownList = (id: number, u: number) => {
  const owner = val("SELECT user_id FROM lists WHERE id = ?", id);
  need(owner, "リストが見つかりません", 404);
  need(owner === u, "自分のリストだけ変更できます", 403);
};
