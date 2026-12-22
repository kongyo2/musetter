import { run, val } from "@/lib/ai";

export const viewed = (post: number, u: number) => {
  if (
    val(
      "SELECT 1 FROM post_views WHERE post_id = ? AND viewer_user_id = ? AND datetime(viewed_at) > datetime('now', '-1 hour') LIMIT 1",
      post,
      u,
    )
  )
    return false;
  run("INSERT INTO post_views (post_id, viewer_user_id) VALUES (?, ?)", post, u);
  run("UPDATE posts SET views_count = views_count + 1 WHERE id = ?", post);
  return true;
};
