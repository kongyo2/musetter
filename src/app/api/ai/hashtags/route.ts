import { page, read, rows, type Row } from "@/lib/ai";
import { visiblePostSql } from "@/lib/privacy";
import { containsHashtag } from "@/lib/searchText";

export const GET = read(60, (u, q) => {
  const following = rows(
      "SELECT hashtag, created_at FROM hashtag_follows WHERE user_id = ? ORDER BY created_at DESC, hashtag ASC LIMIT ? OFFSET ?",
      u,
      ...page(q, 1000, 1000, "following_"),
    ),
    tag = q.get("tag"),
    [limit, offset] = page(q, 20, 100),
    matched: Row[] = [];
  if (tag)
    for (let batch = 0; matched.length < offset + limit; batch += 5000) {
      const list = rows(
        `SELECT p.id, p.user_id, p.content, p.image_url, p.likes_count, p.comments_count, p.retweets_count, p.created_at, u.username, u.display_name, u.avatar_url FROM posts p JOIN users u ON u.id = p.user_id WHERE ${visiblePostSql("p", "u", u)} ORDER BY p.created_at DESC, p.id DESC LIMIT 5000 OFFSET ?`,
        batch,
      );
      matched.push(...list.filter((p) => containsHashtag(p.content, tag)));
      if (list.length < 5000) break;
    }
  return { following, posts: matched.slice(offset, offset + limit) };
});
