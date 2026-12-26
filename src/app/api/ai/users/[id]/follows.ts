import { page, read, uid, userColumns, users } from "@/lib/ai";
import { canViewUserContent, visibleUserListSql } from "@/lib/privacy";

export const followList = (join: string, filter: string) =>
  read(
    120,
    (u, q, id) => {
      const list = canViewUserContent(u, id)
        ? users(
            `SELECT ${userColumns(true)} FROM follows f JOIN users u ON u.id = f.${join}_id WHERE f.${filter}_id = ? AND ${visibleUserListSql("u", u)} ORDER BY f.created_at DESC, f.${join}_id DESC LIMIT ? OFFSET ?`,
            id,
            ...page(q, 50, 200),
          )
        : [];
      return { users: list, count: list.length };
    },
    uid,
  );
