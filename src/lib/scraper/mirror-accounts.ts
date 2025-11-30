// ミラーアカウント管理
// Xアカウントに対応するSikotterアカウントを自動作成・管理

import { getDb, saveDb } from '../db';
import { MirrorAccount, TweetData } from './types';
import { acquirePostCreationLock } from '../locks';
import crypto from 'crypto';

// ミラーアカウント用テーブル作成
export async function createMirrorAccountsTable(): Promise<void> {
  const db = await getDb();
  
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
  
  // インデックス作成
  try {
    db.run('CREATE INDEX IF NOT EXISTS idx_mirror_twitter_handle ON mirror_accounts(twitter_handle)');
    db.run('CREATE INDEX IF NOT EXISTS idx_mirror_sikotter_user ON mirror_accounts(sikotter_user_id)');
  } catch { /* ignore */ }
  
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
  
  try {
    db.run('CREATE INDEX IF NOT EXISTS idx_mirror_posts_tweet ON mirror_posts(twitter_tweet_id)');
  } catch { /* ignore */ }
  
  await saveDb();
}

// ミラーアカウントを取得または作成
export async function getOrCreateMirrorAccount(
  twitterHandle: string,
  twitterName: string,
  twitterProfileImage: string,
  twitterUserId?: string
): Promise<MirrorAccount> {
  const db = await getDb();
  const handle = twitterHandle.replace('@', '').toLowerCase();
  
  // 既存のミラーアカウントを検索
  const existing = db.exec(
    'SELECT * FROM mirror_accounts WHERE twitter_handle = ?',
    [handle]
  );
  
  if (existing.length > 0 && existing[0].values.length > 0) {
    const row = existing[0].values[0];
    const account: MirrorAccount = {
      id: row[0] as number,
      twitter_handle: row[1] as string,
      twitter_user_id: row[2] as string,
      twitter_name: row[3] as string,
      twitter_profile_image: row[4] as string,
      sikotter_user_id: row[5] as number,
      last_tweet_id: row[6] as string | null,
      last_synced_at: row[7] as string | null,
      is_active: row[8] === 1,
      created_at: row[9] as string,
    };
    
    // プロフィール情報を更新
    const validNewProfileImage = twitterProfileImage && twitterProfileImage !== 'N/A' && twitterProfileImage.startsWith('http')
      ? twitterProfileImage
      : null;
    
    if (twitterName !== account.twitter_name || (validNewProfileImage && validNewProfileImage !== account.twitter_profile_image)) {
      db.run(
        'UPDATE mirror_accounts SET twitter_name = ?, twitter_profile_image = ? WHERE id = ?',
        [twitterName, validNewProfileImage || account.twitter_profile_image, account.id]
      );
      
      // Sikotterユーザーも更新（有効な画像URLがある場合のみ）
      if (validNewProfileImage) {
        db.run(
          'UPDATE users SET display_name = ?, avatar_url = ? WHERE id = ?',
          [twitterName, validNewProfileImage, account.sikotter_user_id]
        );
      } else {
        db.run(
          'UPDATE users SET display_name = ? WHERE id = ?',
          [twitterName, account.sikotter_user_id]
        );
      }
      
      await saveDb();
    }
    
    return account;
  }
  
  // 新しいSikotterユーザーを作成
  const username = `x_${handle}`;
  const email = `${handle}@x.mirror.sikotter.local`;
  const password = crypto.randomBytes(32).toString('hex');
  const hashedPassword = crypto.createHash('sha256').update(password).digest('hex');
  
  // プロフィール画像URLを正規化（N/Aや空の場合はデフォルトを使用）
  const validProfileImage = twitterProfileImage && twitterProfileImage !== 'N/A' && twitterProfileImage.startsWith('http')
    ? twitterProfileImage
    : '/default-avatar.png';

  db.run(
    `INSERT INTO users (username, display_name, avatar_url, email, password, email_verified, bio)
     VALUES (?, ?, ?, ?, ?, 1, ?)`,
    [
      username,
      twitterName || handle,
      validProfileImage,
      email,
      hashedPassword,
      `🔄 X (@${handle}) のミラーアカウント\n自動転載されたツイートを表示しています。`,
    ]
  );
  
  const userResult = db.exec('SELECT last_insert_rowid()');
  const sikotterUserId = userResult[0].values[0][0] as number;
  
  // ミラーアカウントを作成
  db.run(
    `INSERT INTO mirror_accounts (twitter_handle, twitter_user_id, twitter_name, twitter_profile_image, sikotter_user_id)
     VALUES (?, ?, ?, ?, ?)`,
    [handle, twitterUserId || '', twitterName, twitterProfileImage, sikotterUserId]
  );
  
  const mirrorResult = db.exec('SELECT last_insert_rowid()');
  const mirrorId = mirrorResult[0].values[0][0] as number;
  
  await saveDb();
  
  return {
    id: mirrorId,
    twitter_handle: handle,
    twitter_user_id: twitterUserId || '',
    twitter_name: twitterName,
    twitter_profile_image: twitterProfileImage,
    sikotter_user_id: sikotterUserId,
    last_tweet_id: null,
    last_synced_at: null,
    is_active: true,
    created_at: new Date().toISOString(),
  };
}

// ツイートが既に転載済みかチェック
export async function isTweetMirrored(tweetId: string): Promise<boolean> {
  const db = await getDb();
  const result = db.exec(
    'SELECT 1 FROM mirror_posts WHERE twitter_tweet_id = ?',
    [tweetId]
  );
  return result.length > 0 && result[0].values.length > 0;
}

// 処理中のツイートIDを追跡（並行処理での重複防止）
// Map操作は同期的なので、getとsetの間に他の処理が入ることはない
const processingTweets = new Map<string, Promise<number | null>>();

// ツイートをSikotterに転載
export async function mirrorTweet(
  mirrorAccount: MirrorAccount,
  tweet: TweetData
): Promise<number | null> {
  // 既に処理中の場合は、その処理の完了を待つ
  // 注意: この関数は同期的に実行されるため、getとsetの間に他の呼び出しが入ることはない
  const existingProcess = processingTweets.get(tweet.id);
  if (existingProcess) {
    return existingProcess;
  }
  
  // 処理をPromiseとして登録（同期的にsetするので競合しない）
  let resolvePromise: (value: number | null) => void;
  const processPromise = new Promise<number | null>((resolve) => {
    resolvePromise = resolve;
  });
  processingTweets.set(tweet.id, processPromise);
  
  try {
    const result = await doMirrorTweet(mirrorAccount, tweet);
    resolvePromise!(result);
    return result;
  } catch (error) {
    resolvePromise!(null);
    throw error;
  } finally {
    // 処理完了後にマップから削除
    processingTweets.delete(tweet.id);
  }
}

// 実際の転載処理（内部関数）
// グローバルロックを使用して競合を防止
async function doMirrorTweet(
  mirrorAccount: MirrorAccount,
  tweet: TweetData
): Promise<number | null> {
  // グローバルロックを取得（通常投稿と共有）
  const releaseLock = await acquirePostCreationLock();
  
  try {
    return await executeDoMirrorTweet(mirrorAccount, tweet);
  } finally {
    // ロックを解放
    releaseLock();
  }
}

// 実際のDB操作（ロック内で実行）
async function executeDoMirrorTweet(
  mirrorAccount: MirrorAccount,
  tweet: TweetData
): Promise<number | null> {
  const db = await getDb();
  
  // 既に転載済みかチェック
  if (await isTweetMirrored(tweet.id)) {
    return null;
  }
  
  // 投稿内容を作成
  let content = tweet.displayText;
  
  // 元ツイートへのリンクを追加
  content += `\n\n🔗 元ツイート: https://x.com/${tweet.userId}/status/${tweet.id}`;
  
  // メディアURLを抽出（image_urlカラムに保存）
  let imageUrl: string | null = null;
  if (tweet.media && tweet.media.length > 0) {
    // mediaUrl または thumbnailImageUrl を使用
    const mediaUrls: string[] = [];
    for (const m of tweet.media) {
      const url = m.mediaUrl || m.thumbnailImageUrl || m.url;
      if (url && url.startsWith('http')) {
        mediaUrls.push(url);
      }
    }
    
    if (mediaUrls.length > 0) {
      // 複数画像はカンマ区切りで保存
      imageUrl = mediaUrls.join(',');
    }
  }
  
  // 投稿を作成
  const createdAt = tweet.createdDateTime 
    ? tweet.createdDateTime.toISOString() 
    : new Date().toISOString();
  
  // トランザクションを使用（EXCLUSIVEで排他ロック）
  db.run('BEGIN EXCLUSIVE');
  
  try {
    // 再度チェック（トランザクション内で）
    const alreadyExists = db.exec(
      'SELECT sikotter_post_id FROM mirror_posts WHERE twitter_tweet_id = ?',
      [tweet.id]
    );
    
    if (alreadyExists.length > 0 && alreadyExists[0].values.length > 0) {
      db.run('ROLLBACK');
      const existingPostId = alreadyExists[0].values[0][0] as number;
      return existingPostId > 0 ? existingPostId : null;
    }
    
    // 投稿を作成（RETURNING句でIDを直接取得し、last_insert_rowid()の競合を回避）
    const postResult = db.exec(
      `INSERT INTO posts (user_id, content, image_url, created_at, is_published)
       VALUES (?, ?, ?, ?, 1) RETURNING id`,
      [mirrorAccount.sikotter_user_id, content, imageUrl, createdAt]
    );
    
    if (postResult.length === 0 || postResult[0].values.length === 0) {
      throw new Error('Failed to retrieve created post ID');
    }
    
    const postId = postResult[0].values[0][0] as number;
    
    if (!postId) {
      throw new Error('Failed to get post ID from INSERT');
    }
    
    // mirror_postsにレコードを挿入（投稿IDが確定してから）
    // twitter_tweet_idにUNIQUE制約があるため、重複は自動的に防がれる
    db.run(
      `INSERT INTO mirror_posts (mirror_account_id, twitter_tweet_id, sikotter_post_id)
       VALUES (?, ?, ?)`,
      [mirrorAccount.id, tweet.id, postId]
    );
    
    // 最終同期情報を更新
    db.run(
      `UPDATE mirror_accounts SET last_tweet_id = ?, last_synced_at = CURRENT_TIMESTAMP WHERE id = ?`,
      [tweet.id, mirrorAccount.id]
    );
    
    db.run('COMMIT');
    
    await saveDb();
    
    return postId;
  } catch (error) {
    db.run('ROLLBACK');
    throw error;
  }
}

// 全ミラーアカウントを取得（管理画面用：無効含む全件）
export async function getAllMirrorAccounts(includeInactive = true): Promise<MirrorAccount[]> {
  const db = await getDb();
  const query = includeInactive 
    ? 'SELECT * FROM mirror_accounts ORDER BY is_active DESC, twitter_handle ASC'
    : 'SELECT * FROM mirror_accounts WHERE is_active = 1';
  const result = db.exec(query);
  
  if (result.length === 0) return [];
  
  return result[0].values.map(row => ({
    id: row[0] as number,
    twitter_handle: row[1] as string,
    twitter_user_id: row[2] as string,
    twitter_name: row[3] as string,
    twitter_profile_image: row[4] as string,
    sikotter_user_id: row[5] as number,
    last_tweet_id: row[6] as string | null,
    last_synced_at: row[7] as string | null,
    is_active: row[8] === 1,
    created_at: row[9] as string,
  }));
}

// 有効なミラーアカウントのみ取得（同期用）
export async function getActiveMirrorAccounts(): Promise<MirrorAccount[]> {
  return getAllMirrorAccounts(false);
}

// ハンドルリストを取得
export async function getHandleList(): Promise<string[]> {
  const db = await getDb();
  
  // データベースからハンドルリストを取得
  try {
    const result = db.exec('SELECT handle FROM mirror_handles WHERE is_active = 1 ORDER BY priority DESC, handle ASC');
    if (result.length > 0 && result[0].values.length > 0) {
      return result[0].values.map(row => row[0] as string);
    }
  } catch {
    // テーブルが存在しない場合は無視
  }
  
  // デフォルトのハンドルリストを使用
  const { DEFAULT_HANDLES } = await import('./default-handles');
  return DEFAULT_HANDLES;
}
