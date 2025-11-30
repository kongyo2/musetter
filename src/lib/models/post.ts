import { getDb, saveDb } from '../db';

export interface Post {
  id: number;
  user_id: number;
  content: string;
  image_url: string | null;
  quote_post_id: number | null;
  likes_count: number;
  dislikes_count: number;
  comments_count: number;
  views_count: number;
  retweets_count: number;
  created_at: string;
}

export interface QuotedPost {
  id: number;
  username: string;
  display_name: string;
  avatar_url: string | null;
  content: string;
  created_at: string;
}

export interface PostWithUser extends Post {
  username: string;
  display_name: string;
  avatar_url: string | null;
  is_verified?: number;
  quoted_post?: QuotedPost | null;
  // リポスト情報
  reposted_by_user_id?: number;
  reposted_by_username?: string;
  reposted_by_display_name?: string;
  reposted_at?: string;
}

export interface GetPostsOptions {
  limit?: number;
  offset?: number;
  excludeUserIds?: number[];
  followingUserIds?: number[];
  hideMirror?: boolean;
}

// 予約投稿の公開チェック（5分に1回のみ実行）
let lastScheduledCheck = 0;
const SCHEDULED_CHECK_INTERVAL = 5 * 60 * 1000;

async function publishScheduledPosts(db: any) {
  const now = Date.now();
  if (now - lastScheduledCheck < SCHEDULED_CHECK_INTERVAL) return;
  lastScheduledCheck = now;
  
  db.run(`
    UPDATE posts 
    SET is_published = 1, created_at = scheduled_at 
    WHERE is_published = 0 
    AND scheduled_at IS NOT NULL 
    AND scheduled_at <= datetime('now')
  `);
}

export async function getAllPosts(options?: GetPostsOptions): Promise<PostWithUser[]> {
  const db = await getDb();
  const limit = options?.limit || 100;
  const offset = options?.offset || 0;
  
  // 予約投稿の公開チェック（頻度制限付き）
  await publishScheduledPosts(db);
  
  // spam_scoreカラムが存在するか確認
  let hasSpamScore = false;
  try {
    db.exec('SELECT spam_score FROM posts LIMIT 1');
    hasSpamScore = true;
  } catch {
    try {
      db.run('ALTER TABLE posts ADD COLUMN spam_score INTEGER DEFAULT 0');
      hasSpamScore = true;
    } catch { /* ignore */ }
  }

  const spamScoreCol = hasSpamScore ? 'COALESCE(posts.spam_score, 0)' : '0';
  
  // フォロー中フィルターでリポストも含める場合はUNION ALLを使用
  if (options?.followingUserIds?.length) {
    const followingPlaceholders = options.followingUserIds.map(() => '?').join(',');
    const excludePlaceholders = options.excludeUserIds?.length 
      ? options.excludeUserIds.map(() => '?').join(',') 
      : '';
    const mirrorCondition = options.hideMirror ? "AND users.username NOT LIKE 'x_%'" : '';
    const mirrorConditionPost = options.hideMirror ? "AND post_users.username NOT LIKE 'x_%'" : '';
    const excludeCondition = excludePlaceholders ? `AND posts.user_id NOT IN (${excludePlaceholders})` : '';
    
    const params: (string | number)[] = [];
    
    // 通常投稿のパラメータ
    params.push(...options.followingUserIds);
    if (options.excludeUserIds?.length) params.push(...options.excludeUserIds);
    
    // リポストのパラメータ
    params.push(...options.followingUserIds);
    if (options.excludeUserIds?.length) params.push(...options.excludeUserIds);
    
    // LIMIT, OFFSET
    params.push(limit, offset);
    
    const result = db.exec(`
      SELECT * FROM (
        SELECT 
          posts.id, posts.user_id, posts.content, posts.image_url, posts.quote_post_id,
          posts.likes_count, posts.dislikes_count, posts.comments_count, posts.views_count, 
          posts.retweets_count, posts.created_at, ${spamScoreCol} as spam_score,
          users.username, users.display_name, users.avatar_url, users.is_verified,
          NULL as reposted_by_user_id, NULL as reposted_by_username, NULL as reposted_by_display_name,
          posts.created_at as sort_time,
          'post' as item_type
        FROM posts
        JOIN users ON posts.user_id = users.id
        WHERE (posts.is_published = 1 OR posts.is_published IS NULL)
          AND posts.user_id IN (${followingPlaceholders})
          ${excludeCondition}
          ${mirrorCondition}
        
        UNION ALL
        
        SELECT 
          posts.id, posts.user_id, posts.content, posts.image_url, posts.quote_post_id,
          posts.likes_count, posts.dislikes_count, posts.comments_count, posts.views_count, 
          posts.retweets_count, posts.created_at, ${spamScoreCol} as spam_score,
          post_users.username, post_users.display_name, post_users.avatar_url, post_users.is_verified,
          retweets.user_id as reposted_by_user_id, 
          repost_users.username as reposted_by_username, 
          repost_users.display_name as reposted_by_display_name,
          retweets.created_at as sort_time,
          'repost' as item_type
        FROM retweets
        JOIN posts ON retweets.post_id = posts.id
        JOIN users AS post_users ON posts.user_id = post_users.id
        JOIN users AS repost_users ON retweets.user_id = repost_users.id
        WHERE (posts.is_published = 1 OR posts.is_published IS NULL)
          AND retweets.user_id IN (${followingPlaceholders})
          ${excludeCondition}
          ${mirrorConditionPost}
      ) combined
      ORDER BY sort_time DESC
      LIMIT ? OFFSET ?
    `, params);
    
    if (!result.length) return [];
    
    const columns = result[0].columns;
    const allPosts: PostWithUser[] = [];
    const seenPostIds = new Set<number>();
    
    result[0].values.forEach((row: any) => {
      const post: any = {};
      columns.forEach((col: string, idx: number) => {
        post[col] = row[idx];
      });
      
      // リポストの場合は同じ投稿IDでも追加（リポストユーザーが異なる）
      // 通常投稿の場合は重複を避ける
      const isRepost = post.item_type === 'repost';
      if (isRepost) {
        post.reposted_at = post.sort_time;
        allPosts.push(post as PostWithUser);
      } else if (!seenPostIds.has(post.id)) {
        seenPostIds.add(post.id);
        allPosts.push(post as PostWithUser);
      }
    });
    
    // 引用投稿のデータを取得
    const quotePostIds = allPosts
      .filter(p => p.quote_post_id)
      .map(p => p.quote_post_id as number);
    
    if (quotePostIds.length > 0) {
      const quotedPostsMap = await getQuotedPostsByIds(quotePostIds);
      allPosts.forEach(post => {
        if (post.quote_post_id) {
          post.quoted_post = quotedPostsMap.get(post.quote_post_id) || null;
        }
      });
    }
    
    return allPosts;
  }
  
  // フォロー中フィルターでない場合は通常の投稿のみ
  const conditions: string[] = ['(posts.is_published = 1 OR posts.is_published IS NULL)'];
  const params: (string | number)[] = [];
  
  if (options?.excludeUserIds?.length) {
    conditions.push(`posts.user_id NOT IN (${options.excludeUserIds.map(() => '?').join(',')})`);
    params.push(...options.excludeUserIds);
  }
  
  if (options?.hideMirror) {
    conditions.push(`users.username NOT LIKE 'x_%'`);
  }
  
  const whereClause = conditions.join(' AND ');
  
  const postsResult = db.exec(`
    SELECT 
      posts.id, posts.user_id, posts.content, posts.image_url, posts.quote_post_id,
      posts.likes_count, posts.dislikes_count, posts.comments_count, posts.views_count, 
      posts.retweets_count, posts.created_at, ${spamScoreCol} as spam_score,
      users.username, users.display_name, users.avatar_url, users.is_verified,
      NULL as reposted_by_user_id, NULL as reposted_by_username, NULL as reposted_by_display_name,
      posts.created_at as sort_time
    FROM posts
    JOIN users ON posts.user_id = users.id
    WHERE ${whereClause}
    ORDER BY posts.created_at DESC
    LIMIT ? OFFSET ?
  `, [...params, limit, offset]);
  
  if (!postsResult.length) return [];
  
  const columns = postsResult[0].columns;
  const allPosts: PostWithUser[] = postsResult[0].values.map((row: any) => {
    const post: any = {};
    columns.forEach((col: string, idx: number) => {
      post[col] = row[idx];
    });
    return post as PostWithUser;
  });

  // 引用投稿のデータを取得
  const quotePostIds = allPosts
    .filter(p => p.quote_post_id)
    .map(p => p.quote_post_id as number);
  
  if (quotePostIds.length > 0) {
    const quotedPostsMap = await getQuotedPostsByIds(quotePostIds);
    allPosts.forEach(post => {
      if (post.quote_post_id) {
        post.quoted_post = quotedPostsMap.get(post.quote_post_id) || null;
      }
    });
  }

  return allPosts;
}

export async function getQuotedPostsByIds(ids: number[]): Promise<Map<number, QuotedPost>> {
  if (ids.length === 0) return new Map();
  
  const db = await getDb();
  const placeholders = ids.map(() => '?').join(',');
  const result = db.exec(`
    SELECT 
      posts.id,
      posts.content,
      posts.created_at,
      users.username,
      users.display_name,
      users.avatar_url
    FROM posts
    JOIN users ON posts.user_id = users.id
    WHERE posts.id IN (${placeholders})
  `, ids);
  
  const map = new Map<number, QuotedPost>();
  if (result.length === 0) return map;
  
  const columns = result[0].columns;
  result[0].values.forEach((row: any) => {
    const post: any = {};
    columns.forEach((col: string, idx: number) => {
      post[col] = row[idx];
    });
    map.set(post.id, post as QuotedPost);
  });
  
  return map;
}

export async function getPostById(id: number): Promise<PostWithUser | undefined> {
  const db = await getDb();
  const result = db.exec(`
    SELECT 
      posts.*,
      users.username,
      users.display_name,
      users.avatar_url,
      users.is_verified
    FROM posts
    JOIN users ON posts.user_id = users.id
    WHERE posts.id = ?
  `, [id]);
  
  if (result.length === 0 || result[0].values.length === 0) return undefined;
  
  const columns = result[0].columns;
  const row = result[0].values[0];
  const post: any = {};
  columns.forEach((col: string, idx: number) => {
    post[col] = row[idx];
  });
  
  // 引用投稿のデータを取得
  if (post.quote_post_id) {
    const quotedPostsMap = await getQuotedPostsByIds([post.quote_post_id]);
    post.quoted_post = quotedPostsMap.get(post.quote_post_id) || null;
  }
  
  return post as PostWithUser;
}

interface PollData {
  options: string[];
  duration: number;
}

// 投稿作成のロック（並行処理での重複防止）
// このロックはミラー投稿と通常投稿の両方で共有される
let postCreationLock: Promise<void> | null = null;

// ロックを取得する関数（外部からも使用可能）
export async function acquirePostCreationLock(): Promise<() => void> {
  // 他の投稿作成処理が完了するまで待機
  while (postCreationLock) {
    await postCreationLock;
  }
  
  // 新しいロックを作成
  let releaseLock: () => void;
  postCreationLock = new Promise<void>((resolve) => {
    releaseLock = resolve;
  });
  
  // ロック解放関数を返す
  return () => {
    postCreationLock = null;
    releaseLock!();
  };
}

export async function createPost(
  userId: number,
  content: string,
  imageUrl?: string,
  pollData?: PollData,
  quotePostId?: number,
  scheduledAt?: string,
  imageAlt?: string,
  silentQuote?: boolean,
  spamScore?: number
): Promise<PostWithUser> {
  // 共有ロックを取得（ミラー投稿と競合しないように）
  const releaseLock = await acquirePostCreationLock();
  
  try {
    return await doCreatePost(userId, content, imageUrl, pollData, quotePostId, scheduledAt, imageAlt, silentQuote, spamScore);
  } finally {
    // ロックを解放
    releaseLock();
  }
}

async function doCreatePost(
  userId: number,
  content: string,
  imageUrl?: string,
  pollData?: PollData,
  quotePostId?: number,
  scheduledAt?: string,
  imageAlt?: string,
  silentQuote?: boolean,
  spamScore?: number
): Promise<PostWithUser> {
  const db = await getDb();
  
  // ユーザーが存在するか確認
  const userCheck = db.exec('SELECT id FROM users WHERE id = ?', [userId]);
  
  if (userCheck.length === 0 || userCheck[0].values.length === 0) {
    throw new Error(`User with id ${userId} not found`);
  }
  
  // 引用元の投稿が存在するか確認
  if (quotePostId) {
    const quoteCheck = db.exec('SELECT id FROM posts WHERE id = ?', [quotePostId]);
    if (quoteCheck.length === 0 || quoteCheck[0].values.length === 0) {
      throw new Error(`Quote post with id ${quotePostId} not found`);
    }
  }
  
  // 予約投稿かどうか
  const isPublished = scheduledAt ? 0 : 1;
  
  // spam_scoreカラムが存在するか確認し、なければ追加
  try {
    db.exec('SELECT spam_score FROM posts LIMIT 1');
  } catch {
    db.run('ALTER TABLE posts ADD COLUMN spam_score INTEGER DEFAULT 0');
  }
  
  // トランザクションを使用して、INSERTとID取得をアトミックに行う
  // RETURNING句を使用して、INSERTと同時にIDを取得（last_insert_rowid()の競合を回避）
  db.run('BEGIN EXCLUSIVE');
  
  let postId: number;
  
  try {
    // 投稿を作成（RETURNING句でIDを直接取得）
    const insertResult = db.exec(
      'INSERT INTO posts (user_id, content, image_url, image_alt, quote_post_id, scheduled_at, is_published, silent_quote, spam_score) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id',
      [userId, content, imageUrl || null, imageAlt || null, quotePostId || null, scheduledAt || null, isPublished, silentQuote ? 1 : 0, spamScore || 0]
    );
    
    // RETURNING句から直接IDを取得（他のINSERTの影響を受けない）
    postId = insertResult[0]?.values[0]?.[0] as number;
    
    if (!postId) {
      throw new Error('Failed to get post ID from INSERT');
    }
    
    // 投票データがある場合は投票を作成
    if (pollData && pollData.options.length >= 2) {
      const endsAt = new Date();
      endsAt.setMinutes(endsAt.getMinutes() + pollData.duration);
      
      // RETURNING句でIDを直接取得
      const pollIdResult = db.exec(
        'INSERT INTO polls (post_id, duration_minutes, ends_at) VALUES (?, ?, ?) RETURNING id',
        [postId, pollData.duration, endsAt.toISOString()]
      );
      const pollId = pollIdResult[0]?.values[0]?.[0] as number;
      
      // 投票選択肢を作成
      for (const option of pollData.options) {
        db.run(
          'INSERT INTO poll_options (poll_id, option_text) VALUES (?, ?)',
          [pollId, option]
        );
      }
    }
    
    db.run('COMMIT');
  } catch (error) {
    db.run('ROLLBACK');
    throw error;
  }
  
  await saveDb();
  
  const post = await getPostById(postId);
  
  if (!post) {
    throw new Error(`Failed to retrieve created post with id ${postId}`);
  }
  
  return JSON.parse(JSON.stringify(post));
}

export async function incrementLikes(postId: number): Promise<void> {
  const db = await getDb();
  db.run('UPDATE posts SET likes_count = likes_count + 1 WHERE id = ?', [postId]);
  await saveDb();
}

export async function incrementComments(postId: number): Promise<void> {
  const db = await getDb();
  db.run('UPDATE posts SET comments_count = comments_count + 1 WHERE id = ?', [postId]);
  await saveDb();
}

export async function incrementViews(postId: number): Promise<void> {
  const db = await getDb();
  db.run('UPDATE posts SET views_count = views_count + 1 WHERE id = ?', [postId]);
  await saveDb();
}

export async function incrementViewsBatch(postIds: number[]): Promise<void> {
  if (postIds.length === 0) return;
  const db = await getDb();
  const placeholders = postIds.map(() => '?').join(',');
  db.run(`UPDATE posts SET views_count = views_count + 1 WHERE id IN (${placeholders})`, postIds);
  await saveDb();
}


// ユーザー別の投稿を取得（リポストも含む）
export async function getPostsByUserId(userId: number): Promise<PostWithUser[]> {
  const db = await getDb();
  
  // ユーザーの投稿を取得
  const postsResult = db.exec(`
    SELECT 
      posts.*,
      users.username,
      users.display_name,
      users.avatar_url,
      users.is_verified,
      NULL as reposted_by_user_id,
      NULL as reposted_by_username,
      NULL as reposted_by_display_name,
      posts.created_at as sort_time
    FROM posts
    JOIN users ON posts.user_id = users.id
    WHERE posts.user_id = ? AND (posts.is_published = 1 OR posts.is_published IS NULL)
  `, [userId]);
  
  // ユーザーのリポストを取得
  const repostsResult = db.exec(`
    SELECT 
      posts.*,
      post_users.username,
      post_users.display_name,
      post_users.avatar_url,
      post_users.is_verified,
      retweets.user_id as reposted_by_user_id,
      repost_users.username as reposted_by_username,
      repost_users.display_name as reposted_by_display_name,
      retweets.created_at as sort_time
    FROM retweets
    JOIN posts ON retweets.post_id = posts.id
    JOIN users AS post_users ON posts.user_id = post_users.id
    JOIN users AS repost_users ON retweets.user_id = repost_users.id
    WHERE retweets.user_id = ? AND (posts.is_published = 1 OR posts.is_published IS NULL)
  `, [userId]);
  
  const allPosts: PostWithUser[] = [];
  
  // 通常の投稿を追加
  if (postsResult.length > 0) {
    const columns = postsResult[0].columns;
    postsResult[0].values.forEach((row: any) => {
      const post: any = {};
      columns.forEach((col: string, idx: number) => {
        post[col] = row[idx];
      });
      allPosts.push(post as PostWithUser);
    });
  }
  
  // リポストを追加
  if (repostsResult.length > 0) {
    const columns = repostsResult[0].columns;
    repostsResult[0].values.forEach((row: any) => {
      const post: any = {};
      columns.forEach((col: string, idx: number) => {
        post[col] = row[idx];
      });
      post.reposted_at = post.sort_time;
      allPosts.push(post as PostWithUser);
    });
  }
  
  // sort_timeでソート（新しい順）
  allPosts.sort((a: any, b: any) => {
    const timeA = new Date(a.sort_time || a.created_at).getTime();
    const timeB = new Date(b.sort_time || b.created_at).getTime();
    return timeB - timeA;
  });

  // 引用投稿のデータを取得
  const quotePostIds = allPosts
    .filter(p => p.quote_post_id)
    .map(p => p.quote_post_id as number);
  
  if (quotePostIds.length > 0) {
    const quotedPostsMap = await getQuotedPostsByIds(quotePostIds);
    allPosts.forEach(post => {
      if (post.quote_post_id) {
        post.quoted_post = quotedPostsMap.get(post.quote_post_id) || null;
      }
    });
  }

  return allPosts;
}
