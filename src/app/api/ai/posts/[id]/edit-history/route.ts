import { page, read, rows, seePost, val } from "@/lib/ai";

export const GET = read(
  120,
  (u, q, post_id) => {
    seePost(post_id, u);
    const history = rows(
        "SELECT id, content, edited_at FROM post_edit_history WHERE post_id = ? ORDER BY edited_at ASC, id ASC LIMIT ? OFFSET ?",
        post_id,
        ...page(q, 100, 500),
      ),
      count = val("SELECT COUNT(*) FROM post_edit_history WHERE post_id = ?", post_id);
    return { post_id, history, count, total_count: count, page_count: history.length };
  },
  "投稿",
);
