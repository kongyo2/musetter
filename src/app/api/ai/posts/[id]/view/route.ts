import { ai, need, postOf, saveDb } from "@/lib/ai";
import { canInteractWithPost } from "@/lib/privacy";

import { viewed } from "../../viewed";

export const POST = ai(
  "read",
  120,
  (u, _, post_id) => {
    const { user_id } = postOf(post_id);
    need(canInteractWithPost(u, post_id), "投稿が見つかりません", 404);
    const counted = user_id !== u && viewed(post_id, u);
    if (counted) saveDb();
    return { post_id, counted, views_count: postOf(post_id).views_count ?? 0 };
  },
  "投稿",
);
