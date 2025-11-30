import { getDb, saveDb } from "../db";

export type NotificationType = "like" | "retweet" | "reply" | "follow" | "mention" | "tip" | "quote";

export async function createNotification(
  userId: number,
  actorId: number,
  type: NotificationType,
  postId?: number,
  commentId?: number
): Promise<void> {
  // 自分自身への通知は作成しない
  if (userId === actorId) return;

  const db = await getDb();
  
  // 重複チェック（同じ通知が既にある場合はスキップ）
  const existing = db.exec(`
    SELECT id FROM notifications 
    WHERE user_id = ? AND actor_id = ? AND type = ? 
    AND (post_id = ? OR (post_id IS NULL AND ? IS NULL))
    AND (comment_id = ? OR (comment_id IS NULL AND ? IS NULL))
    AND created_at > datetime('now', '-1 hour')
  `, [userId, actorId, type, postId || null, postId || null, commentId || null, commentId || null]);

  if (existing.length > 0 && existing[0].values.length > 0) {
    return; // 既に同じ通知がある
  }

  db.run(`
    INSERT INTO notifications (user_id, actor_id, type, post_id, comment_id)
    VALUES (?, ?, ?, ?, ?)
  `, [userId, actorId, type, postId || null, commentId || null]);

  // キャッシュを無効化
  invalidateUnreadCache(userId);

  await saveDb();
}

// 未読数キャッシュ（15秒間有効）
const unreadCountCache = new Map<number, { count: number; timestamp: number }>();
const UNREAD_CACHE_TTL = 15 * 1000;

export async function getUnreadCount(userId: number): Promise<number> {
  const now = Date.now();
  const cached = unreadCountCache.get(userId);
  if (cached && now - cached.timestamp < UNREAD_CACHE_TTL) {
    return cached.count;
  }

  const db = await getDb();
  // actor_idが存在するユーザーの通知のみカウント
  const result = db.exec(
    `SELECT COUNT(*) as count FROM notifications n
     INNER JOIN users u ON n.actor_id = u.id
     WHERE n.user_id = ? AND n.is_read = 0`,
    [userId]
  );
  
  const count = result.length === 0 ? 0 : result[0].values[0][0] as number;
  
  // キャッシュを更新
  unreadCountCache.set(userId, { count, timestamp: now });
  
  // 古いキャッシュをクリーンアップ
  if (unreadCountCache.size > 100) {
    const entries = Array.from(unreadCountCache.entries());
    entries.sort((a, b) => a[1].timestamp - b[1].timestamp);
    entries.slice(0, 50).forEach(([key]) => unreadCountCache.delete(key));
  }
  
  return count;
}

// 通知作成時にキャッシュを無効化
export function invalidateUnreadCache(userId: number): void {
  unreadCountCache.delete(userId);
}
