import { ai, need, saveDb, val } from "@/lib/ai";
import { canInteractWithPost } from "@/lib/privacy";

import { viewed } from "../viewed";

export const POST = ai("read", 60, (u, b) => {
  const given = Array.isArray(b.post_ids) ? b.post_ids : [];
  need(given.length <= 100, "post_ids は最大100件です");
  const ids = [...new Set(given.filter((v) => Number.isInteger(v) && v > 0))];
  need(ids.length, "post_ids が必要です");
  let recorded = 0;
  for (const id of ids) {
    const owner = val("SELECT user_id FROM posts WHERE id = ?", id);
    if (owner && owner !== u && canInteractWithPost(u, id) && viewed(id, u)) recorded++;
  }
  if (recorded) saveDb();
  return { recorded, requested: ids.length };
});
