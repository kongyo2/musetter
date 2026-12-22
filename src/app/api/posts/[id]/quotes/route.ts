import { withQuotes } from "@/lib/models/post";
import { api, did, need, page, rows } from "@/lib/open";
import {
  canInteractWithPost,
  getViewerId,
  openSql,
  stripInvisibleQuotedPosts,
} from "@/lib/privacy";

import { idOf } from "../history";

export const GET = api("Get quotes error:", async (r, p, q) => {
  const id = idOf(p),
    v = await getViewerId(r);
  need(canInteractWithPost(v, id), "Post not found", 404);
  return stripInvisibleQuotedPosts(
    v,
    withQuotes(
      rows(
        `SELECT p.id, p.content, p.image_url, p.image_alt, p.quote_post_id, p.likes_count, p.comments_count, p.views_count, p.retweets_count, p.created_at, u.username, u.display_name, u.avatar_url FROM posts p JOIN users u ON p.user_id = u.id WHERE p.quote_post_id = ? AND (p.is_published = 1 OR p.is_published IS NULL) AND ${openSql("u", v)} ORDER BY ${q.get("sort") === "latest" ? "" : "(p.likes_count + p.retweets_count + p.comments_count) DESC, "}p.created_at DESC, p.id DESC LIMIT ? OFFSET ?`,
        id,
        ...page(q, 100, 100),
      ),
    ),
  ).map((x) =>
    v
      ? {
          ...x,
          isLiked: did(v, "like", x.id),
          isBookmarked: did(v, "bookmark", x.id),
          isRetweeted: did(v, "retweet", x.id),
        }
      : x,
  );
});
