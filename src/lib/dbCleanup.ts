import fs from "node:fs";

import type { Database } from "sql.js";

import { refundActiveBetsSync } from "./models/wallet/betRefund";
import { isUploadReferenced, resolveUploadPaths } from "./uploadCleanup";

export function purgePostChildren(db: Database, postId: number): void {
  const commentIds: number[] = [];
  try {
    const rows = db.exec("SELECT id FROM comments WHERE post_id = ?", [postId]);
    if (rows.length > 0) {
      for (const v of rows[0].values) commentIds.push(Number(v[0]));
    }
  } catch {}

  for (const cid of commentIds) {
    for (const t of [
      "comment_likes",
      "comment_dislikes",
      "comment_retweets",
      "comment_bookmarks",
      "comment_replies",
    ]) {
      try {
        db.run(`DELETE FROM ${t} WHERE comment_id = ?`, [cid]);
      } catch {}
    }
  }

  for (const t of [
    "likes",
    "dislikes",
    "retweets",
    "bookmarks",
    "comments",
    "post_views",
    "post_edit_history",
  ]) {
    try {
      db.run(`DELETE FROM ${t} WHERE post_id = ?`, [postId]);
    } catch {}
  }

  try {
    db.run("DELETE FROM notifications WHERE post_id = ?", [postId]);
  } catch {}
  refundActiveBetsSync(db, "post_id = ?", [postId]);
  try {
    db.run("UPDATE tips SET post_id = NULL WHERE post_id = ?", [postId]);
  } catch {}

  try {
    const poll = db.exec("SELECT id FROM polls WHERE post_id = ?", [postId]);
    if (poll.length > 0) {
      for (const v of poll[0].values) {
        const pollId = Number(v[0]);
        db.run("DELETE FROM poll_votes WHERE poll_id = ?", [pollId]);
        db.run("DELETE FROM poll_options WHERE poll_id = ?", [pollId]);
        db.run("DELETE FROM polls WHERE id = ?", [pollId]);
      }
    }
  } catch {}

  try {
    db.run("UPDATE transactions SET related_post_id = NULL WHERE related_post_id = ?", [postId]);
  } catch {}
  try {
    db.run("UPDATE reports SET reported_post_id = NULL WHERE reported_post_id = ?", [postId]);
  } catch {}
  try {
    db.run("UPDATE posts SET quote_post_id = NULL WHERE quote_post_id = ?", [postId]);
  } catch {}
}

export function purgeUserData(db: Database, userId: number): void {
  const userMedia: Array<string | null> = [];
  try {
    const rows = db.exec("SELECT avatar_url, header_url FROM users WHERE id = ?", [userId]);
    if (rows.length > 0) {
      for (const v of rows[0].values[0]) userMedia.push(typeof v === "string" ? v : null);
    }
  } catch {}
  try {
    db.run("UPDATE users SET avatar_url = NULL, header_url = NULL WHERE id = ?", [userId]);
  } catch {}
  try {
    const rows = db.exec("SELECT id FROM lists WHERE user_id = ?", [userId]);
    const listIds = rows.length > 0 ? rows[0].values.map((v) => Number(v[0])) : [];
    if (listIds.length > 0) {
      const inClause = listIds.map(() => "?").join(",");
      for (const t of ["list_followers", "list_members", "list_pins"]) {
        try {
          db.run("DELETE FROM " + t + " WHERE list_id IN (" + inClause + ")", listIds);
        } catch {}
      }
    }
  } catch {}
  const postCounterDec: Array<[string, string, string]> = [
    ["likes", "user_id", "likes_count"],
    ["dislikes", "user_id", "dislikes_count"],
    ["retweets", "user_id", "retweets_count"],
    ["post_views", "viewer_user_id", "views_count"],
    ["comments", "user_id", "comments_count"],
  ];
  for (const [t, ucol, col] of postCounterDec) {
    try {
      db.run(
        `UPDATE posts SET ${col} = MAX(${col} - (SELECT COUNT(*) FROM ${t} WHERE ${t}.post_id = posts.id AND ${t}.${ucol} = ?), 0) WHERE id IN (SELECT post_id FROM ${t} WHERE ${ucol} = ?)`,
        [userId, userId],
      );
    } catch {}
  }
  const commentCounterDec: Array<[string, string]> = [
    ["comment_likes", "likes_count"],
    ["comment_dislikes", "dislikes_count"],
    ["comment_retweets", "retweets_count"],
  ];
  for (const [t, col] of commentCounterDec) {
    try {
      db.run(
        `UPDATE comments SET ${col} = MAX(${col} - (SELECT COUNT(*) FROM ${t} WHERE ${t}.comment_id = comments.id AND ${t}.user_id = ?), 0) WHERE id IN (SELECT comment_id FROM ${t} WHERE user_id = ?)`,
        [userId, userId],
      );
    } catch {}
  }
  try {
    db.run(
      "UPDATE poll_options SET votes_count = MAX(votes_count - (SELECT COUNT(*) FROM poll_votes WHERE user_id = ? AND option_id = poll_options.id), 0) WHERE id IN (SELECT option_id FROM poll_votes WHERE user_id = ?)",
      [userId, userId],
    );
  } catch {}
  const simple = [
    "sessions",
    "push_subscriptions",
    "login_history",
    "drafts",
    "search_history",
    "bookmarks",
    "bookmark_folders",
    "likes",
    "dislikes",
    "retweets",
    "comment_likes",
    "comment_dislikes",
    "comment_retweets",
    "comment_bookmarks",
    "comment_replies",
    "message_reactions",
    "conversation_participants",
    "list_members",
    "list_followers",
    "list_pins",
    "lists",
    "hashtag_follows",
    "daily_bonuses",
    "bets",
    "poll_votes",
    "ads",
    "wallets",
    "notification_settings",
    "subscriptions",
    "user_verifications",
    "oauth_accounts",
  ];
  for (const t of simple) {
    try {
      db.run(`DELETE FROM ${t} WHERE user_id = ?`, [userId]);
    } catch {}
  }
  const byColumn: Array<[string, string[]]> = [
    ["shop_gifts", ["sender_id", "receiver_id"]],
    ["idempotency_keys", ["user_id"]],
    ["ad_clicks", ["user_id"]],
    ["tips", ["sender_id", "receiver_id"]],
    ["transfers", ["sender_id", "receiver_id"]],
    ["coin_transfer_idempotency", ["sender_id", "receiver_id"]],
    ["transactions", ["user_id"]],
    ["handle_listings", ["seller_id"]],
    ["profile_views", ["profile_user_id", "viewer_user_id"]],
    ["post_views", ["viewer_user_id"]],
    ["reports", ["reporter_id", "reported_user_id"]],
    ["audit_logs", ["user_id", "target_user_id"]],
    ["follow_requests", ["requester_id", "target_id"]],
    ["user_blocks", ["user_id", "blocked_user_id"]],
    ["user_mutes", ["user_id", "muted_user_id"]],
  ];
  try {
    db.run("UPDATE transactions SET related_user_id = NULL WHERE related_user_id = ?", [userId]);
  } catch {}
  try {
    db.run("UPDATE handle_listings SET buyer_id = NULL WHERE buyer_id = ?", [userId]);
  } catch {}
  for (const [t, cols] of byColumn) {
    for (const col of cols) {
      try {
        db.run(`DELETE FROM ${t} WHERE ${col} = ?`, [userId]);
      } catch {}
    }
  }
  try {
    db.run("DELETE FROM follows WHERE follower_id = ? OR following_id = ?", [userId, userId]);
  } catch {}
  try {
    db.run("DELETE FROM notifications WHERE user_id = ? OR actor_id = ?", [userId, userId]);
  } catch {}
  try {
    db.run(
      "DELETE FROM message_reactions WHERE message_id IN (SELECT id FROM messages WHERE sender_id = ?)",
      [userId],
    );
  } catch {}
  try {
    db.run("DELETE FROM messages WHERE sender_id = ?", [userId]);
  } catch {}
  try {
    db.run(
      "DELETE FROM message_reactions WHERE message_id IN (SELECT id FROM messages WHERE conversation_id NOT IN (SELECT conversation_id FROM conversation_participants))",
    );
    db.run(
      "DELETE FROM messages WHERE conversation_id NOT IN (SELECT conversation_id FROM conversation_participants)",
    );
    db.run(
      "DELETE FROM conversations WHERE id NOT IN (SELECT conversation_id FROM conversation_participants)",
    );
  } catch {}

  try {
    const orphanConversation = `SELECT c.id FROM conversations c
      WHERE (SELECT COUNT(*) FROM conversation_participants cp WHERE cp.conversation_id = c.id) < 2`;
    db.run(
      `DELETE FROM message_reactions WHERE message_id IN (SELECT id FROM messages WHERE conversation_id IN (${orphanConversation}))`,
    );
    db.run(`DELETE FROM messages WHERE conversation_id IN (${orphanConversation})`);
    db.run(
      `DELETE FROM conversation_participants WHERE conversation_id IN (${orphanConversation})`,
    );
    db.run(`DELETE FROM conversations WHERE id IN (${orphanConversation})`);
  } catch {}
  try {
    const rows = db.exec("SELECT id FROM posts WHERE user_id = ?", [userId]);
    if (rows.length > 0) {
      for (const v of rows[0].values) purgePostChildren(db, Number(v[0]));
    }
  } catch {}
  try {
    const rows = db.exec("SELECT id FROM comments WHERE user_id = ?", [userId]);
    const commentIds = rows.length > 0 ? rows[0].values.map((v) => Number(v[0])) : [];
    if (commentIds.length > 0) {
      const inClause = commentIds.map(() => "?").join(",");
      for (const t of [
        "comment_likes",
        "comment_dislikes",
        "comment_retweets",
        "comment_bookmarks",
        "comment_replies",
      ]) {
        try {
          db.run("DELETE FROM " + t + " WHERE comment_id IN (" + inClause + ")", commentIds);
        } catch {}
      }
      try {
        db.run("DELETE FROM notifications WHERE comment_id IN (" + inClause + ")", commentIds);
      } catch {}
    }
  } catch {}
  try {
    db.run("DELETE FROM comments WHERE user_id = ?", [userId]);
  } catch {}
  try {
    db.run("DELETE FROM posts WHERE user_id = ?", [userId]);
  } catch {}
  for (const url of userMedia) {
    if (!url) continue;
    try {
      if (isUploadReferenced(db, url)) continue;
      for (const resolved of resolveUploadPaths(url)) {
        try {
          fs.unlinkSync(resolved.absolutePath);
        } catch {}
        if (resolved.ledger) {
          try {
            db.run("DELETE FROM upload_files WHERE path = ?", [resolved.rel]);
          } catch {}
        }
      }
    } catch {}
  }
}
