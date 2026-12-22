import { ai, need, page, read, rows, run, saveDb, val } from "@/lib/ai";

export const listOwned = (field: string, fallback: number, max: number, sql: string) =>
  read(60, (u, q) => ({ [field]: rows(sql + " LIMIT ? OFFSET ?", u, ...page(q, fallback, max)) }));

export const deleteOwned = (field: string, limit: number, label: string, from: string) =>
  ai("write", limit, (u, b, _, { r }) => {
    const id = typeof b.id === "number" ? b.id : Number(new URL(r.url).searchParams.get("id"));
    need(id, "id が必要です");
    need(val(`DELETE FROM ${from} RETURNING id`, id, u), label + "が見つかりません", 404);
    if (field === "folder_id")
      run("UPDATE bookmarks SET folder_id = NULL WHERE folder_id = ? AND user_id = ?", id, u);
    saveDb();
    return { deleted: true, [field]: id };
  });
