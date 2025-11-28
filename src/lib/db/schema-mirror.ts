// Twitter Mirror Schema
// Xツイートのミラーリング用テーブル

import { Database as SqlJsDatabase } from 'sql.js';

export function createMirrorTables(db: SqlJsDatabase) {
  // ミラーアカウントテーブル
  db.run(`
    CREATE TABLE IF NOT EXISTS mirror_accounts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      twitter_handle TEXT UNIQUE NOT NULL,
      twitter_user_id TEXT,
      twitter_name TEXT,
      twitter_profile_image TEXT,
      sikotter_user_id INTEGER NOT NULL,
      last_tweet_id TEXT,
      last_synced_at DATETIME,
      is_active INTEGER DEFAULT 1,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (sikotter_user_id) REFERENCES users(id) ON DELETE CASCADE
    )
  `);

  // ミラー投稿追跡テーブル
  db.run(`
    CREATE TABLE IF NOT EXISTS mirror_posts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      mirror_account_id INTEGER NOT NULL,
      twitter_tweet_id TEXT NOT NULL,
      sikotter_post_id INTEGER NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(twitter_tweet_id),
      FOREIGN KEY (mirror_account_id) REFERENCES mirror_accounts(id) ON DELETE CASCADE,
      FOREIGN KEY (sikotter_post_id) REFERENCES posts(id) ON DELETE CASCADE
    )
  `);

  // 監視対象ハンドルリストテーブル
  db.run(`
    CREATE TABLE IF NOT EXISTS mirror_handles (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      handle TEXT UNIQUE NOT NULL,
      is_active INTEGER DEFAULT 1,
      priority INTEGER DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  // インデックス作成
  try {
    db.run('CREATE INDEX IF NOT EXISTS idx_mirror_twitter_handle ON mirror_accounts(twitter_handle)');
    db.run('CREATE INDEX IF NOT EXISTS idx_mirror_sikotter_user ON mirror_accounts(sikotter_user_id)');
    db.run('CREATE INDEX IF NOT EXISTS idx_mirror_posts_tweet ON mirror_posts(twitter_tweet_id)');
    db.run('CREATE INDEX IF NOT EXISTS idx_mirror_posts_account ON mirror_posts(mirror_account_id)');
    db.run('CREATE INDEX IF NOT EXISTS idx_mirror_handles_active ON mirror_handles(is_active)');
  } catch { /* ignore */ }
}
