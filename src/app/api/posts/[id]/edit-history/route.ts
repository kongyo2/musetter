import { api, one } from "@/lib/open";

import { history, visible } from "../history";

export const GET = api("Get edit history error:", async (r, p) => {
  const id = await visible(r, p),
    list = history(id);
  return {
    current: { ...one("SELECT content, created_at FROM posts WHERE id = ?", id), isCurrent: true },
    history: list,
    editCount: list.length,
  };
});
