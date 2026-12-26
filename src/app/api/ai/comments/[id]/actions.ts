import { need, one, status, toggle, toggles } from "@/lib/ai";
import { createNotification } from "@/lib/models/notification";
import { canInteractWithComment } from "@/lib/privacy";

import { rawComment } from "./comment";

export const commentActions = (
  action: "like" | "dislike" | "retweet" | "bookmark",
  flag: string,
) => {
  const table = `comment_${action}s`,
    count = action === "bookmark" ? undefined : "comments",
    notify = action === "like" || action === "retweet";
  return {
    GET: status(`${table} WHERE user_id = ? AND comment_id`, "comment_id", flag),
    ...toggles((u, comment_id, active) => {
      const c = rawComment(comment_id),
        visible = canInteractWithComment(u, comment_id);
      need(!active || visible, "このコメントには反応できません", 403);
      const other = action === "like" ? "dislike" : "like";
      const removed =
        active &&
        /like/.test(action) &&
        toggle(`comment_${other}s`, "comment_id", u, comment_id, false, "comments");
      const own = toggle(table, "comment_id", u, comment_id, active, count),
        base = { comment_id, active, changed: own || removed };
      if (!count) return base;
      if (notify && active && own && c.user_id !== u)
        createNotification(
          c.user_id,
          u,
          action === "like" ? "comment_like" : "comment_retweet",
          c.post_id,
          comment_id,
        );
      const n = one(
          "SELECT likes_count, dislikes_count, retweets_count FROM comments WHERE id = ?",
          comment_id,
        )!,
        get = (k: string) => (visible ? (n[k + "s_count"] ?? 0) : null);
      return {
        ...base,
        count: get(action),
        ...(action === "retweet"
          ? {}
          : { likes_count: get("like"), dislikes_count: get("dislike") }),
      };
    }, "コメント"),
  };
};
