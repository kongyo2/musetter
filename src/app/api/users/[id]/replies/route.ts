import { api, one, page, rows } from "@/lib/open";
import { openSql } from "@/lib/privacy";

import { profile } from "../profile";

const AUTHOR = "u.username, u.display_name, u.avatar_url",
  count = (t: string, ...names: string[]) =>
    names.map((n) => `COALESCE(${t}.${n}_count, 0) ${n}_count, `).join("");

export const GET = api(
  "Get user replies error:",
  async (r, p, q) => {
    const [id, v] = await profile(r, p, undefined, "このアカウントは非公開です");
    return rows(
      `SELECT c.id, c.post_id, c.user_id, c.content, c.image_url, c.created_at, ${count("c", "likes", "dislikes", "retweets", "views")}${AUTHOR} FROM comments c JOIN users u ON c.user_id = u.id JOIN posts p ON c.post_id = p.id JOIN users pu ON p.user_id = pu.id WHERE c.user_id = ? AND (p.is_published = 1 OR p.is_published IS NULL) AND ${openSql("pu", v)} ORDER BY c.created_at DESC, c.id DESC LIMIT ? OFFSET ?`,
      id,
      ...page(q, 500, 500),
    ).map((c) => ({
      ...c,
      parent_post: one(
        `SELECT p.id, p.user_id, p.content, p.image_url, p.image_alt, p.created_at, ${count("p", "likes", "comments", "views", "retweets")}${AUTHOR} FROM posts p JOIN users u ON p.user_id = u.id WHERE p.id = ?`,
        c.post_id,
      ),
    }));
  },
  "Failed to get replies",
);
