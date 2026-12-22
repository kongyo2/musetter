import { one, toggle } from "../db";
import { createNotification } from "./notification";
import { rewardBookmark, rewardLike, rewardRepost } from "./wallet";

export const react = (action: string, u: number, id: number, add: boolean, human?: boolean) => {
  const removed =
      add &&
      action.endsWith("like") &&
      toggle(action === "like" ? "dislikes" : "likes", "post_id", u, id, false, "posts"),
    changed = toggle(
      action + "s",
      "post_id",
      u,
      id,
      add,
      action === "bookmark" ? undefined : "posts",
    ),
    { user_id, likes_count } = one("SELECT user_id, likes_count FROM posts WHERE id = ?", id) ?? {};
  if (add && changed && user_id !== u) {
    if (/^(like|retweet)$/.test(action)) createNotification(user_id, u, action, id);
    if (action === "like") rewardLike(user_id, u, id, likes_count, human);
    if (action === "retweet") rewardRepost(user_id, u, id, human);
    if (action === "bookmark" && human) rewardBookmark(u, id);
  }
  return changed || (!human && removed);
};
