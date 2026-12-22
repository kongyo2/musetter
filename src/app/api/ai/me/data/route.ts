import { ai, page, POST_SELECT, rows, USER_COLUMNS, users } from "@/lib/ai";

export const GET = ai("export", 10, (u, q) => {
  const [limit, offset] = page(q, 1000, 1000),
    at = "created_at DESC, id DESC",
    id = "id ASC",
    desc = "id DESC";
  const get = (sql: string, order: string) =>
    rows(`SELECT ${sql} = ? ORDER BY ${order} LIMIT ? OFFSET ?`, u, limit, offset);
  const soft = (from: string, order: string) => {
    try {
      return get("* FROM " + from, order);
    } catch {
      return [];
    }
  };
  const follow = (a: string, b: string) =>
    get(
      `u.id, u.username, u.display_name FROM follows f JOIN users u ON u.id = f.${a}_id WHERE f.${b}_id`,
      "f.created_at DESC, u.id DESC",
    );
  return {
    user: users(`SELECT ${USER_COLUMNS} FROM users WHERE id = ?`, u)[0] ?? null,
    limit,
    offset,
    posts: get(
      POST_SELECT + " FROM posts p JOIN users u ON u.id = p.user_id WHERE p.user_id",
      "p.created_at DESC, p.id DESC",
    ),
    replies: get("* FROM comments WHERE user_id", at),
    liked_post_ids: get(
      "post_id, created_at FROM likes WHERE user_id",
      "created_at DESC, post_id DESC",
    ),
    following: follow("following", "follower"),
    followers: follow("follower", "following"),
    lists: get("* FROM lists WHERE user_id", id),
    drafts: get("* FROM drafts WHERE user_id", id),
    bookmarks: get(
      "post_id, folder_id, created_at FROM bookmarks WHERE user_id",
      "created_at DESC, post_id DESC",
    ),
    hashtag_follows: get(
      "hashtag, created_at FROM hashtag_follows WHERE user_id",
      "created_at DESC, hashtag ASC",
    ),
    messages_sent: get(
      "id, conversation_id, content, image_url, created_at FROM messages WHERE sender_id",
      at,
    ),
    wallet_transactions: soft("transactions WHERE user_id", at),
    subscriptions: soft("subscriptions WHERE user_id", id),
    notifications: get(
      "id, type, actor_id, post_id, comment_id, is_read, created_at FROM notifications WHERE user_id",
      at,
    ),
    bookmark_folders: soft("bookmark_folders WHERE user_id", id),
    search_history: get("id, query, created_at FROM search_history WHERE user_id", desc),
    reports: soft("reports WHERE reporter_id", desc),
    gifts_sent: soft("shop_gifts WHERE sender_id", desc),
    gifts_received: soft("shop_gifts WHERE receiver_id", desc),
  };
});
