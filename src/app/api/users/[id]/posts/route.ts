import { getPollsByPostIds } from "@/lib/models/poll";
import { getPostsByUserId } from "@/lib/models/post";
import { api, did, page } from "@/lib/open";
import { canViewUserContent, stripInvisibleQuotedPosts } from "@/lib/privacy";

import { profile } from "../profile";

export const GET = api(
  "Error fetching user posts:",
  async (r, p, q) => {
    const [id, v] = await profile(r, p, "Invalid user ID"),
      [limit, offset] = page(q, 500, 500),
      posts = stripInvisibleQuotedPosts(
        v,
        getPostsByUserId(id, limit, Math.min(offset, 10000)).filter((x) =>
          canViewUserContent(v, x.user_id),
        ),
      ),
      polls = getPollsByPostIds(
        posts.map((x) => x.id),
        v,
      );
    return posts.map((x) => ({
      ...x,
      ...(v
        ? {
            isLiked: did(v, "like", x.id),
            isBookmarked: did(v, "bookmark", x.id),
            isRetweeted: did(v, "retweet", x.id),
          }
        : {}),
      poll: polls.get(x.id) || null,
    }));
  },
  "Failed to fetch posts",
);
