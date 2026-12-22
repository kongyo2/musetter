import { getDb, saveDb } from "./db";
import { refundActiveBetsSync } from "./models/wallet/betRefund";
import { collectUserUploadUrls, purgeUserUploads } from "./uploadCleanup";

export async function deleteUserCascade(userId: number): Promise<void> {
  const db = await getDb();
  const uid = userId;
  const uploadUrls = collectUserUploadUrls(db, uid);
  const ownPosts = "(SELECT id FROM posts WHERE user_id = ?)";
  const ownComments = "(SELECT id FROM comments WHERE user_id = ? OR post_id IN " + ownPosts + ")";
  const ownLists = "(SELECT id FROM lists WHERE user_id = ?)";
  const ownPolls = "(SELECT id FROM polls WHERE post_id IN " + ownPosts + ")";
  refundActiveBetsSync(db, `post_id IN ${ownPosts}`, [uid], uid, "アカウント削除に伴うベット返金");
  const statements: Array<[string, unknown[]]> = [
    [`DELETE FROM poll_votes WHERE poll_id IN ${ownPolls} OR user_id = ?`, [uid, uid]],
    [`DELETE FROM poll_options WHERE poll_id IN ${ownPolls}`, [uid]],
    [`DELETE FROM polls WHERE post_id IN ${ownPosts}`, [uid]],
    [`DELETE FROM post_edit_history WHERE post_id IN ${ownPosts}`, [uid]],
    [`DELETE FROM post_views WHERE post_id IN ${ownPosts} OR viewer_user_id = ?`, [uid, uid]],
    [`DELETE FROM likes WHERE post_id IN ${ownPosts} OR user_id = ?`, [uid, uid]],
    [`DELETE FROM dislikes WHERE post_id IN ${ownPosts} OR user_id = ?`, [uid, uid]],
    [`DELETE FROM retweets WHERE post_id IN ${ownPosts} OR user_id = ?`, [uid, uid]],
    [`DELETE FROM bookmarks WHERE post_id IN ${ownPosts} OR user_id = ?`, [uid, uid]],
    [`DELETE FROM bets WHERE post_id IN ${ownPosts} OR user_id = ?`, [uid, uid]],
    [
      `DELETE FROM comment_likes WHERE comment_id IN ${ownComments} OR user_id = ?`,
      [uid, uid, uid],
    ],
    [
      `DELETE FROM comment_dislikes WHERE comment_id IN ${ownComments} OR user_id = ?`,
      [uid, uid, uid],
    ],
    [
      `DELETE FROM comment_bookmarks WHERE comment_id IN ${ownComments} OR user_id = ?`,
      [uid, uid, uid],
    ],
    [
      `DELETE FROM comment_retweets WHERE comment_id IN ${ownComments} OR user_id = ?`,
      [uid, uid, uid],
    ],
    [
      `DELETE FROM comment_replies WHERE comment_id IN ${ownComments} OR user_id = ?`,
      [uid, uid, uid],
    ],
    [`DELETE FROM comments WHERE user_id = ? OR post_id IN ${ownPosts}`, [uid, uid]],
    ["DELETE FROM notifications WHERE user_id = ? OR actor_id = ?", [uid, uid]],
    ["DELETE FROM reports WHERE reporter_id = ? OR reported_user_id = ?", [uid, uid]],
    ["DELETE FROM follows WHERE follower_id = ? OR following_id = ?", [uid, uid]],
    ["DELETE FROM follow_requests WHERE requester_id = ? OR target_id = ?", [uid, uid]],
    ["DELETE FROM user_blocks WHERE user_id = ? OR blocked_user_id = ?", [uid, uid]],
    ["DELETE FROM user_mutes WHERE user_id = ? OR muted_user_id = ?", [uid, uid]],
    ["DELETE FROM hashtag_follows WHERE user_id = ?", [uid]],
    [`DELETE FROM list_members WHERE list_id IN ${ownLists} OR user_id = ?`, [uid, uid]],
    [`DELETE FROM list_followers WHERE list_id IN ${ownLists} OR user_id = ?`, [uid, uid]],
    [`DELETE FROM list_pins WHERE list_id IN ${ownLists} OR user_id = ?`, [uid, uid]],
    ["DELETE FROM lists WHERE user_id = ?", [uid]],
    [
      "DELETE FROM message_reactions WHERE user_id = ? OR message_id IN (SELECT id FROM messages WHERE sender_id = ?)",
      [uid, uid],
    ],
    ["DELETE FROM messages WHERE sender_id = ?", [uid]],
    ["DELETE FROM conversation_participants WHERE user_id = ?", [uid]],
    [
      "DELETE FROM conversations WHERE id NOT IN (SELECT conversation_id FROM conversation_participants)",
      [],
    ],
    ["DELETE FROM shop_gifts WHERE sender_id = ? OR receiver_id = ?", [uid, uid]],
    ["DELETE FROM idempotency_keys WHERE user_id = ?", [uid]],
    ["DELETE FROM ad_clicks WHERE user_id = ?", [uid]],
    ["DELETE FROM transfers WHERE sender_id = ? OR receiver_id = ?", [uid, uid]],
    ["DELETE FROM tips WHERE sender_id = ? OR receiver_id = ?", [uid, uid]],
    ["DELETE FROM coin_transfer_idempotency WHERE sender_id = ? OR receiver_id = ?", [uid, uid]],
    ["UPDATE transactions SET related_user_id = NULL WHERE related_user_id = ?", [uid]],
    ["DELETE FROM transactions WHERE user_id = ?", [uid]],
    ["DELETE FROM wallets WHERE user_id = ?", [uid]],
    ["DELETE FROM daily_bonuses WHERE user_id = ?", [uid]],
    ["DELETE FROM subscriptions WHERE user_id = ?", [uid]],
    ["DELETE FROM ads WHERE user_id = ?", [uid]],
    ["UPDATE handle_listings SET buyer_id = NULL WHERE buyer_id = ?", [uid]],
    ["DELETE FROM handle_listings WHERE seller_id = ?", [uid]],
    ["DELETE FROM bookmark_folders WHERE user_id = ?", [uid]],
    ["DELETE FROM drafts WHERE user_id = ?", [uid]],
    ["DELETE FROM search_history WHERE user_id = ?", [uid]],
    ["DELETE FROM notification_settings WHERE user_id = ?", [uid]],
    ["DELETE FROM push_subscriptions WHERE user_id = ?", [uid]],
    ["DELETE FROM profile_views WHERE profile_user_id = ? OR viewer_user_id = ?", [uid, uid]],
    ["DELETE FROM sessions WHERE user_id = ?", [uid]],
    ["DELETE FROM login_history WHERE user_id = ?", [uid]],
    ["DELETE FROM oauth_accounts WHERE user_id = ?", [uid]],
    ["DELETE FROM user_verifications WHERE user_id = ?", [uid]],
    ["DELETE FROM upload_files WHERE user_id = ?", [uid]],
    ["DELETE FROM audit_logs WHERE user_id = ? OR target_user_id = ?", [uid, uid]],
    ["DELETE FROM view_sessions WHERE user_id = ?", [uid]],
    ["DELETE FROM ai_token_claims WHERE user_id = ?", [uid]],
    ["DELETE FROM ai_tokens WHERE user_id = ?", [uid]],
    ["DELETE FROM posts WHERE user_id = ?", [uid]],
    ["DELETE FROM users WHERE id = ?", [uid]],
  ];
  for (const [sql, params] of statements) {
    try {
      db.run(sql, params as never[]);
    } catch {}
  }
  await saveDb();
  try {
    await purgeUserUploads(db, uid, uploadUrls);
  } catch {}
}
