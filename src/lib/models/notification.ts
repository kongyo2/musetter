import { getDb, saveDb } from "../db";
import { sendPushToUser } from "../push";

export type NotificationType =
  | "like"
  | "retweet"
  | "comment"
  | "reply"
  | "follow"
  | "mention"
  | "tip"
  | "quote"
  | "gift"
  | "comment_like"
  | "comment_retweet"
  | "handle_sale"
  | "transfer"
  | "dm"
  | "bet_result"
  | "poll_ended";

const EVENT_TYPES = new Set<NotificationType>([
  "gift",
  "tip",
  "transfer",
  "handle_sale",
  "bet_result",
  "poll_ended",
]);

export interface NotificationOptions {
  data?: Record<string, unknown>;
  allowSelf?: boolean;
}

export async function createNotification(
  userId: number,
  actorId: number,
  type: NotificationType,
  postId?: number,
  commentId?: number,
  options?: NotificationOptions,
): Promise<void> {
  if (userId === actorId && !options?.allowSelf) return;

  const db = await getDb();

  const blocked = db.exec(
    "SELECT 1 FROM user_blocks WHERE (user_id = ? AND blocked_user_id = ?) OR (user_id = ? AND blocked_user_id = ?) LIMIT 1",
    [userId, actorId, actorId, userId],
  );
  if (blocked.length > 0 && blocked[0].values.length > 0) return;

  if (!options?.allowSelf) {
    try {
      const muted = db.exec(
        "SELECT 1 FROM user_mutes WHERE user_id = ? AND muted_user_id = ? LIMIT 1",
        [userId, actorId],
      );
      if (muted.length > 0 && muted[0].values.length > 0) return;
    } catch {}
  }

  const settingColumn: Record<string, string> = {
    like: "likes",
    retweet: "retweets",
    comment: "replies",
    reply: "replies",
    follow: "follows",
    mention: "mentions",
    comment_like: "comment_likes",
    comment_retweet: "comment_retweets",
    tip: "tips",
    quote: "quotes",
    gift: "gifts",
    handle_sale: "handle_sales",
    transfer: "transfers",
    dm: "dms",
    bet_result: "bet_results",
    poll_ended: "poll_ended",
  };
  const settingCol = settingColumn[type];
  if (settingCol) {
    let settingRow: ReturnType<typeof db.exec> = [];
    try {
      settingRow = db.exec(`SELECT ${settingCol} FROM notification_settings WHERE user_id = ?`, [
        userId,
      ]);
    } catch {}
    if (
      settingRow.length > 0 &&
      settingRow[0].values.length > 0 &&
      Number(settingRow[0].values[0][0]) === 0
    ) {
      return;
    }
  }

  const rawConversationId = type === "dm" ? Number(options?.data?.conversation_id) : NaN;
  const conversationId =
    Number.isSafeInteger(rawConversationId) && rawConversationId > 0 ? rawConversationId : null;
  try {
    db.run("ALTER TABLE notifications ADD COLUMN data TEXT");
  } catch {}
  const existing = EVENT_TYPES.has(type)
    ? []
    : db.exec(
        `
    SELECT id FROM notifications 
    WHERE user_id = ? AND actor_id = ? AND type = ? 
    AND (post_id = ? OR (post_id IS NULL AND ? IS NULL))
    AND (comment_id = ? OR (comment_id IS NULL AND ? IS NULL))
    AND (? IS NULL OR CAST(json_extract(data, '$.conversation_id') AS INTEGER) = ?)
    AND created_at > datetime('now', '-1 hour')
  `,
        [
          userId,
          actorId,
          type,
          postId || null,
          postId || null,
          commentId || null,
          commentId || null,
          conversationId,
          conversationId,
        ],
      );

  if (existing.length > 0 && existing[0].values.length > 0) {
    return;
  }

  try {
    db.run("ALTER TABLE notifications ADD COLUMN data TEXT");
  } catch {}
  db.run(
    `
    INSERT INTO notifications (user_id, actor_id, type, post_id, comment_id, data)
    VALUES (?, ?, ?, ?, ?, ?)
  `,
    [
      userId,
      actorId,
      type,
      postId || null,
      commentId || null,
      options?.data ? JSON.stringify(options.data) : null,
    ],
  );
  const insertedId = Number(db.exec("SELECT last_insert_rowid()")[0].values[0][0]);
  let suppressPush = false;
  if (EVENT_TYPES.has(type)) {
    const recent = db.exec(
      "SELECT id FROM notifications WHERE user_id = ? AND actor_id = ? AND type = ? AND id != ? AND created_at > datetime('now', '-1 minute') LIMIT 1",
      [userId, actorId, type, insertedId],
    );
    suppressPush = recent.length > 0 && recent[0].values.length > 0;
  }

  invalidateUnreadCache(userId);

  await saveDb();

  try {
    const actorRows = db.exec("SELECT display_name, username FROM users WHERE id = ?", [actorId]);
    const actor =
      actorRows.length > 0 && actorRows[0].values.length > 0
        ? String(actorRows[0].values[0][0] || actorRows[0].values[0][1] || "ユーザー")
        : "ユーザー";
    const bodyByType: Record<NotificationType, string> = {
      like: `${actor}さんがあなたのポストにいいねしました`,
      retweet: `${actor}さんがあなたのポストをリポストしました`,
      comment: `${actor}さんがあなたのポストに返信しました`,
      reply: `${actor}さんがあなたに返信しました`,
      follow: `${actor}さんがあなたをフォローしました`,
      mention: `${actor}さんがあなたをメンションしました`,
      tip: `${actor}さんがあなたにチップを送りました`,
      quote: `${actor}さんがあなたのポストを引用しました`,
      gift: `${actor}さんがあなたにギフトを贈りました`,
      comment_like: `${actor}さんがあなたのコメントにいいねしました`,
      comment_retweet: `${actor}さんがあなたのコメントをリポストしました`,
      handle_sale: `${actor}さんがあなたのハンドルを購入しました`,
      transfer: `${actor}さんから送金を受け取りました`,
      dm: `${actor}さんからDMが届きました`,
      bet_result: `ベット結果が確定しました`,
      poll_ended: `あなたの投票が終了しました`,
    };
    const url =
      type === "dm"
        ? "/messages"
        : type === "follow" ||
            type === "transfer" ||
            type === "handle_sale" ||
            type === "bet_result"
          ? "/notifications"
          : commentId
            ? `/comment/${commentId}`
            : postId
              ? `/post/${postId}`
              : "/notifications";
    if (!suppressPush)
      void sendPushToUser(db, userId, { title: "Musetter", body: bodyByType[type], url });
  } catch {}
}

const unreadCountCache = new Map<number, { count: number; timestamp: number }>();
const UNREAD_CACHE_TTL = 15 * 1000;

export async function getUnreadCount(userId: number): Promise<number> {
  const now = Date.now();
  const cached = unreadCountCache.get(userId);
  if (cached && now - cached.timestamp < UNREAD_CACHE_TTL) {
    return cached.count;
  }

  const db = await getDb();
  const result = db.exec(
    `SELECT COUNT(*) as count FROM notifications n
     INNER JOIN users u ON n.actor_id = u.id
     WHERE n.user_id = ? AND n.is_read = 0
       AND NOT EXISTS (
         SELECT 1 FROM user_blocks b
         WHERE (b.user_id = n.user_id AND b.blocked_user_id = n.actor_id)
            OR (b.user_id = n.actor_id AND b.blocked_user_id = n.user_id)
       )
       AND NOT EXISTS (
         SELECT 1 FROM user_mutes m
         WHERE m.user_id = n.user_id AND m.muted_user_id = n.actor_id
       )`,
    [userId],
  );

  const count = result.length === 0 ? 0 : (result[0].values[0][0] as number);

  unreadCountCache.set(userId, { count, timestamp: now });

  if (unreadCountCache.size > 100) {
    const entries = Array.from(unreadCountCache.entries());
    entries.sort((a, b) => a[1].timestamp - b[1].timestamp);
    entries.slice(0, 50).forEach(([key]) => unreadCountCache.delete(key));
  }

  return count;
}

export function invalidateUnreadCache(userId: number): void {
  unreadCountCache.delete(userId);
}

export async function notifyNewMentions(
  oldContent: string,
  newContent: string,
  actorId: number,
  postId: number,
  commentId?: number,
): Promise<void> {
  const oldNames = new Set(
    (oldContent.match(/@([A-Za-z0-9_]{1,30})/g) || []).map((m) => m.slice(1).toLowerCase()),
  );
  const newNames = [
    ...new Set(
      (newContent.match(/@([A-Za-z0-9_]{1,30})/g) || []).map((m) => m.slice(1).toLowerCase()),
    ),
  ]
    .filter((n) => !oldNames.has(n))
    .slice(0, 10);
  if (!newNames.length) return;
  const db = await getDb();
  for (const name of newNames) {
    const r = db.exec("SELECT id FROM users WHERE lower(username) = ? LIMIT 1", [name]);
    if (!r.length || !r[0].values.length) continue;
    const target = Number(r[0].values[0][0]);
    if (target === actorId) continue;
    await createNotification(target, actorId, "mention", postId, commentId);
  }
}

export async function notifyMentions(
  content: string,
  actorId: number,
  postId: number,
  commentId?: number,
  excludeIds: number[] = [],
): Promise<void> {
  const names = [
    ...new Set(
      (content.match(/@([A-Za-z0-9_]{1,30})/g) || []).map((m) => m.slice(1).toLowerCase()),
    ),
  ].slice(0, 10);
  if (!names.length) return;
  const db = await getDb();
  for (const name of names) {
    const r = db.exec("SELECT id FROM users WHERE lower(username) = ? LIMIT 1", [name]);
    if (!r.length || !r[0].values.length) continue;
    const target = Number(r[0].values[0][0]);
    if (target === actorId || excludeIds.includes(target)) continue;
    await createNotification(target, actorId, "mention", postId, commentId);
  }
}

export async function sweepEndedPolls(): Promise<number> {
  const db = await getDb();
  try {
    db.run("ALTER TABLE polls ADD COLUMN notified_at DATETIME");
  } catch {}
  const r = db.exec(
    `SELECT p.id, p.post_id, po.user_id FROM polls p JOIN posts po ON po.id = p.post_id
     WHERE p.notified_at IS NULL AND datetime(p.ends_at) <= datetime('now')
       AND (po.is_published = 1 OR po.is_published IS NULL)
     ORDER BY p.id ASC LIMIT 100`,
  );
  if (!r.length || !r[0].values.length) return 0;
  let sent = 0;
  for (const row of r[0].values) {
    const pollId = Number(row[0]);
    const postId = Number(row[1]);
    const ownerId = Number(row[2]);
    const claimed = db.exec(
      "UPDATE polls SET notified_at = CURRENT_TIMESTAMP WHERE id = ? AND notified_at IS NULL RETURNING id",
      [pollId],
    );
    if (!claimed.length || !claimed[0].values.length) continue;
    const opts = db.exec(
      "SELECT option_text, votes_count FROM poll_options WHERE poll_id = ? ORDER BY votes_count DESC, id ASC",
      [pollId],
    );
    const options = opts.length
      ? opts[0].values.map((v) => ({ option_text: String(v[0]), votes_count: Number(v[1] ?? 0) }))
      : [];
    const totalVotes = options.reduce((a, o) => a + o.votes_count, 0);
    await createNotification(ownerId, ownerId, "poll_ended", postId, undefined, {
      allowSelf: true,
      data: { poll_id: pollId, total_votes: totalVotes, options },
    });
    sent++;
  }
  if (sent > 0) await saveDb();
  return sent;
}
