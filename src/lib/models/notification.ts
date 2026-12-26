import { evict } from "../cache";
import { one, rows, run, saveDb, val, type Row } from "../db";
import { isBlockedBetween } from "../privacy";
import { sendPushToUser } from "../push";

const BODY: Record<string, string> = {
  like: "さんがあなたのポストにいいねしました",
  retweet: "さんがあなたのポストをリポストしました",
  comment: "さんがあなたのポストに返信しました",
  reply: "さんがあなたに返信しました",
  follow: "さんがあなたをフォローしました",
  mention: "さんがあなたをメンションしました",
  tip: "さんがあなたにチップを送りました",
  quote: "さんがあなたのポストを引用しました",
  gift: "さんがあなたにギフトを贈りました",
  comment_like: "さんがあなたのコメントにいいねしました",
  comment_retweet: "さんがあなたのコメントをリポストしました",
  handle_sale: "さんがあなたのハンドルを購入しました",
  transfer: "さんから送金を受け取りました",
  dm: "さんからDMが届きました",
  bet_result: "ベット結果が確定しました",
  poll_ended: "あなたの投票が終了しました",
  bounty: "バウンティの状態が更新されました",
};
const unread = new Map<number, { count: number; at: number }>();
export const invalidateUnreadCache = (u: number) => {
  unread.delete(u);
};

export const createNotification = (
  u: number,
  actor: number,
  type: string,
  post?: number | null,
  comment?: number | null,
  data?: Row,
) => {
  const self = type === "bet_result" || type === "poll_ended" || type === "bounty",
    event = self || /^(gift|tip|transfer|handle_sale)$/.test(type),
    column =
      type === "bounty"
        ? "transfers"
        : /^(comment|reply)$/.test(type)
          ? "replies"
          : type + (type === "poll_ended" ? "" : "s"),
    room = (type === "dm" && data?.conversation_id) || null;
  if (
    (!self &&
      (u === actor ||
        val("SELECT 1 FROM user_mutes WHERE user_id = ? AND muted_user_id = ?", u, actor))) ||
    isBlockedBetween(u, actor) ||
    val(`SELECT ${column} FROM notification_settings WHERE user_id = ?`, u) === 0
  )
    return;
  const recent = !!val(
    `SELECT 1 FROM notifications WHERE user_id = ?1 AND actor_id = ?2 AND type = ?3 AND ${event ? "created_at > datetime('now', '-1 minute')" : "post_id IS ?4 AND comment_id IS ?5 AND (?6 IS NULL OR CAST(json_extract(data, '$.conversation_id') AS INTEGER) = ?6) AND created_at > datetime('now', '-1 hour')"} LIMIT 1`,
    u,
    actor,
    type,
    ...(event ? [] : [post || null, comment || null, room]),
  );
  if (recent && !event) return;
  run(
    "INSERT INTO notifications (user_id, actor_id, type, post_id, comment_id, data) VALUES (?, ?, ?, ?, ?, ?)",
    u,
    actor,
    type,
    post || null,
    comment || null,
    data ? JSON.stringify(data) : null,
  );
  invalidateUnreadCache(u);
  saveDb();
  if (recent) return;
  const a = one("SELECT display_name, username FROM users WHERE id = ?", actor);
  void sendPushToUser(u, {
    title: "Musetter",
    body: (self ? "" : a?.display_name || a?.username || "ユーザー") + BODY[type],
    url:
      type === "bounty"
        ? "/bounties"
        : type === "dm"
          ? "/messages"
          : /^(follow|transfer|handle_sale|bet_result)$/.test(type) || (!comment && !post)
            ? "/notifications"
            : comment
              ? `/comment/${comment}`
              : `/post/${post}`,
  });
};

export const getUnreadCount = (u: number) => {
  const at = Date.now(),
    c = unread.get(u);
  if (c && at - c.at < 15000) return c.count;
  const count: number = val(
    "SELECT COUNT(*) FROM notifications n JOIN users u ON n.actor_id = u.id WHERE n.user_id = ? AND n.is_read = 0 AND NOT EXISTS (SELECT 1 FROM user_blocks b WHERE (b.user_id = n.user_id AND b.blocked_user_id = n.actor_id) OR (b.user_id = n.actor_id AND b.blocked_user_id = n.user_id)) AND NOT EXISTS (SELECT 1 FROM user_mutes m WHERE m.user_id = n.user_id AND m.muted_user_id = n.actor_id)",
    u,
  );
  unread.set(u, { count, at });
  evict(unread, 100);
  return count;
};

export const mentions = (s: string) => [
  ...new Set((s.match(/@\w{1,30}/g) ?? []).map((m) => m.slice(1).toLowerCase())),
];
export const notifyMentions = (
  content: string,
  actor: number,
  post: number,
  comment?: number,
  skip: number[] = [],
  old = "",
) => {
  const before = mentions(old);
  for (const name of mentions(content)
    .filter((n) => !before.includes(n))
    .slice(0, 10)) {
    const id = val("SELECT id FROM users WHERE lower(username) = ? LIMIT 1", name);
    if (id && id !== actor && !skip.includes(id))
      createNotification(id, actor, "mention", post, comment);
  }
};

export const sweepEndedPolls = () => {
  const polls = rows(
    "SELECT p.id, p.post_id, po.user_id FROM polls p JOIN posts po ON po.id = p.post_id WHERE p.notified_at IS NULL AND datetime(p.ends_at) <= datetime('now') AND (po.is_published = 1 OR po.is_published IS NULL) ORDER BY p.id ASC LIMIT 100",
  );
  for (const { id, post_id, user_id } of polls) {
    run("UPDATE polls SET notified_at = CURRENT_TIMESTAMP WHERE id = ?", id);
    const options = rows(
      "SELECT option_text, votes_count FROM poll_options WHERE poll_id = ? ORDER BY votes_count DESC, id ASC",
      id,
    );
    createNotification(user_id, user_id, "poll_ended", post_id, undefined, {
      poll_id: id,
      total_votes: options.reduce((a, o) => a + o.votes_count, 0),
      options,
    });
  }
  if (polls.length) saveDb();
  return polls.length;
};
