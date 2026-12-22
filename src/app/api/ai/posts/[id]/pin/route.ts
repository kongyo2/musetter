import { ownPost, run, saveDb, toggles } from "@/lib/ai";
import { pinPost } from "@/lib/models/post";
import { pinLimit } from "@/lib/models/shop";

export const { POST, DELETE } = toggles(
  (u, post_id, pinned) => {
    ownPost(post_id, u, "自分の投稿だけピン留めできます");
    if (pinned) return { post_id, ...pinPost(u, post_id) };
    run("UPDATE posts SET is_pinned = 0 WHERE id = ?", post_id);
    saveDb();
    return { post_id, pinned, pin_limit: pinLimit(u), unpinned_post_ids: [] };
  },
  "投稿",
  "write",
  30,
);
