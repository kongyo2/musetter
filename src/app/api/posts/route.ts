import { NextRequest, NextResponse } from 'next/server';
import { getAllPosts, createPost, PostWithUser } from '@/lib/models/post';
import { getDb } from '@/lib/db';
import { sanitizeContent, isValidPostContent } from '@/lib/sanitize';
import { getPollsByPostIds } from '@/lib/models/poll';
import { checkRateLimit, rateLimitPresets } from '@/lib/rateLimit';

// 投稿キャッシュ（60秒間有効）- 頻繁なリクエストを軽減
let postsCache: { data: PostWithUser[]; timestamp: number; key: string } | null = null;
const POSTS_CACHE_TTL = 60 * 1000;

// ユーザー状態キャッシュ（いいね/ブックマーク等）- 10秒間有効
const userStatusCache = new Map<string, { data: any; timestamp: number }>();
const USER_STATUS_CACHE_TTL = 10 * 1000;

// 超軽量スコア計算（インライン）
function quickScore(post: PostWithUser, now: number, seenIds: Set<number>): number {
  const ageHours = Math.max((now - new Date(post.created_at).getTime()) / 3600000, 0.1);
  const engagement = (post.likes_count || 0) + (post.comments_count || 0) * 2 + (post.retweets_count || 0);
  const timeDecay = 1 / (1 + ageHours / 12); // 12時間で半減
  const isMirror = post.username?.startsWith('x_');
  const mirrorPenalty = isMirror ? 0.02 : (ageHours < 1 ? 3 : ageHours < 2 ? 2 : 1);
  const seenPenalty = seenIds.has(post.id) ? 0.3 : 1;
  return (engagement + 1) * timeDecay * mirrorPenalty * seenPenalty;
}

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const userId = searchParams.get('userId');
    const filter = searchParams.get('filter');
    const algorithm = searchParams.get('algorithm') || 'unified';
    const page = parseInt(searchParams.get('page') || '1');
    const limit = parseInt(searchParams.get('limit') || '20');
    const userIdNum = userId ? parseInt(userId) : undefined;
    const hideMirror = searchParams.get('hideMirror') === 'true';
    
    // キャッシュキー生成
    const cacheKey = `${filter || 'all'}-${hideMirror}-${userIdNum || 'anon'}`;
    const now = Date.now();
    
    const db = await getDb();
    
    // ミュート/ブロック/フォロー情報を1クエリで取得
    let excludeUserIds: number[] = [];
    let followingUserIds: number[] | undefined;
    
    if (userIdNum) {
      // 1クエリで全ての関係を取得
      const relationsResult = db.exec(`
        SELECT 'muted' as type, muted_user_id as user_id FROM user_mutes WHERE user_id = ?
        UNION ALL
        SELECT 'blocked' as type, blocked_user_id FROM user_blocks WHERE user_id = ?
        UNION ALL
        SELECT 'blocked_by' as type, user_id FROM user_blocks WHERE blocked_user_id = ?
        ${filter === 'following' ? `UNION ALL SELECT 'following' as type, following_id FROM follows WHERE follower_id = ?` : ''}
      `, filter === 'following' ? [userIdNum, userIdNum, userIdNum, userIdNum] : [userIdNum, userIdNum, userIdNum]);
      
      if (relationsResult.length > 0) {
        const followingIds: number[] = [];
        relationsResult[0].values.forEach((row: any) => {
          const [type, userId] = row;
          if (type === 'following') {
            followingIds.push(userId);
          } else {
            excludeUserIds.push(userId);
          }
        });
        
        if (filter === 'following') {
          followingUserIds = [...followingIds, userIdNum];
        }
      } else if (filter === 'following') {
        followingUserIds = [userIdNum];
      }
    }
    
    // キャッシュチェック（同じ条件のリクエストは10秒間キャッシュ）
    let posts: PostWithUser[];
    if (postsCache && postsCache.key === cacheKey && now - postsCache.timestamp < POSTS_CACHE_TTL && page === 1) {
      posts = postsCache.data;
    } else {
      // SQLレベルでフィルタリングして投稿を取得（必要な分だけ）
      posts = await getAllPosts({
        limit: limit * 3, // ページネーション用に少し多めに
        excludeUserIds: excludeUserIds.length > 0 ? excludeUserIds : undefined,
        followingUserIds,
        hideMirror,
      });
      
      // 1ページ目のみキャッシュ
      if (page === 1) {
        postsCache = { data: posts, timestamp: now, key: cacheKey };
      }
    }
    
    // 閲覧済み投稿ID
    const seenIdsParam = searchParams.get('seenIds');
    const seenPostIds = seenIdsParam 
      ? new Set(seenIdsParam.split(',').map(id => parseInt(id)).filter(id => !isNaN(id)))
      : new Set<number>();
    
    // ソート
    let sortedPosts: PostWithUser[];
    
    if (algorithm === 'chronological') {
      sortedPosts = posts;
    } else {
      // 軽量スコア計算でソート
      const now = Date.now();
      const scored = posts.map(p => ({ post: p, score: quickScore(p, now, seenPostIds) }));
      scored.sort((a, b) => b.score - a.score);
      sortedPosts = scored.map(s => s.post);
    }
    
    const postIds = sortedPosts.map(p => p.id);
    
    // 投票データを取得
    const pollsMap = await getPollsByPostIds(postIds, userIdNum);
    
    // ユーザーIDがある場合、いいね・ブックマーク状態を取得（キャッシュ付き）
    if (userId && userIdNum && !isNaN(userIdNum) && userIdNum > 0) {
      const postIdsStr = postIds.join(',');
      const statusCacheKey = `${userIdNum}-${postIdsStr.slice(0, 100)}`;
      const cachedStatus = userStatusCache.get(statusCacheKey);
      
      let likedPostIds: Set<number>;
      let bookmarkedPostIds: Set<number>;
      let retweetedPostIds: Set<number>;
      let dislikedPostIds: Set<number>;
      
      if (cachedStatus && now - cachedStatus.timestamp < USER_STATUS_CACHE_TTL) {
        // キャッシュから取得
        likedPostIds = cachedStatus.data.liked;
        bookmarkedPostIds = cachedStatus.data.bookmarked;
        retweetedPostIds = cachedStatus.data.retweeted;
        dislikedPostIds = cachedStatus.data.disliked;
      } else {
        // 1クエリで全ての状態を取得
        const statusResult = db.exec(`
          SELECT 
            'like' as type, post_id FROM likes WHERE user_id = ? AND post_id IN (${postIdsStr})
          UNION ALL
          SELECT 'bookmark' as type, post_id FROM bookmarks WHERE user_id = ? AND post_id IN (${postIdsStr})
          UNION ALL
          SELECT 'retweet' as type, post_id FROM retweets WHERE user_id = ? AND post_id IN (${postIdsStr})
          UNION ALL
          SELECT 'dislike' as type, post_id FROM dislikes WHERE user_id = ? AND post_id IN (${postIdsStr})
        `, [userIdNum, userIdNum, userIdNum, userIdNum]);
        
        likedPostIds = new Set<number>();
        bookmarkedPostIds = new Set<number>();
        retweetedPostIds = new Set<number>();
        dislikedPostIds = new Set<number>();
        
        if (statusResult.length > 0) {
          statusResult[0].values.forEach((row: any) => {
            const [type, postId] = row;
            if (type === 'like') likedPostIds.add(postId);
            else if (type === 'bookmark') bookmarkedPostIds.add(postId);
            else if (type === 'retweet') retweetedPostIds.add(postId);
            else if (type === 'dislike') dislikedPostIds.add(postId);
          });
        }
        
        // キャッシュに保存
        userStatusCache.set(statusCacheKey, {
          data: { liked: likedPostIds, bookmarked: bookmarkedPostIds, retweeted: retweetedPostIds, disliked: dislikedPostIds },
          timestamp: now,
        });
        
        // 古いキャッシュを削除（100件以上になったら）
        if (userStatusCache.size > 100) {
          const oldestKey = userStatusCache.keys().next().value;
          if (oldestKey) userStatusCache.delete(oldestKey);
        }
      }
      
      const postsWithStatus = sortedPosts.map(post => ({
        ...post,
        isLiked: likedPostIds.has(post.id),
        isDisliked: dislikedPostIds.has(post.id),
        isBookmarked: bookmarkedPostIds.has(post.id),
        isRetweeted: retweetedPostIds.has(post.id),
        poll: pollsMap.get(post.id) || null,
      }));
      
      // ページネーション
      const startIndex = (page - 1) * limit;
      const paginatedPosts = postsWithStatus.slice(startIndex, startIndex + limit);
      
      return NextResponse.json(paginatedPosts);
    }
    
    // ユーザーIDがない場合も投票データを含める
    const postsWithPolls = sortedPosts.map(post => ({
      ...post,
      poll: pollsMap.get(post.id) || null,
    }));
    
    // ページネーション
    const startIndex = (page - 1) * limit;
    const paginatedPosts = postsWithPolls.slice(startIndex, startIndex + limit);
    
    return NextResponse.json(paginatedPosts);
  } catch (error) {
    console.error('Error fetching posts:', error);
    return NextResponse.json({ error: 'Failed to fetch posts' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    // JWTトークンから認証済みユーザーを取得
    const { verifyAccessToken, requireCSRF } = await import("@/lib/middleware/auth");
    
    // CSRF検証
    const csrfError = requireCSRF(request);
    if (csrfError) return csrfError;
    
    const authUser = await verifyAccessToken(request);
    if (!authUser) {
      return NextResponse.json({ error: "認証が必要です" }, { status: 401 });
    }

    const body = await request.json();
    const { content, imageUrl, poll, quotePostId, scheduledAt, silentQuote } = body;
    
    // デバッグログ
    console.log("Creating post with imageUrl:", imageUrl);

    // 認証済みユーザーのIDを使用
    const userId = authUser.userId;

    // レート制限チェック
    const rateLimit = checkRateLimit(`post:${userId}`, rateLimitPresets.post);
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: '投稿が多すぎます。しばらく待ってから再試行してください。' },
        { status: 429, headers: { 'X-RateLimit-Remaining': rateLimit.remaining.toString() } }
      );
    }

    // 引用投稿の場合はコンテンツが空でもOK
    const hasQuote = quotePostId && typeof quotePostId === 'number' && quotePostId > 0;
    
    if (!hasQuote && (!content || typeof content !== 'string')) {
      return NextResponse.json({ error: 'Content is required' }, { status: 400 });
    }

    // コンテンツのサニタイズと検証
    const sanitizedContent = content ? sanitizeContent(content) : '';
    if (!hasQuote && !isValidPostContent(sanitizedContent)) {
      return NextResponse.json({ error: 'Content must be between 1 and 280 characters' }, { status: 400 });
    }
    
    // 引用投稿でもコンテンツがある場合は280文字制限
    if (sanitizedContent && sanitizedContent.length > 280) {
      return NextResponse.json({ error: 'Content must be 280 characters or less' }, { status: 400 });
    }

    // imageUrlの検証（存在する場合）
    let safeImageUrl: string | undefined;
    if (imageUrl) {
      if (typeof imageUrl !== 'string' || !imageUrl.startsWith('/uploads/')) {
        return NextResponse.json({ error: 'Invalid image URL' }, { status: 400 });
      }
      safeImageUrl = imageUrl;
    }

    // 投票データの検証（存在する場合）
    let pollData: { options: string[]; duration: number } | undefined;
    if (poll && poll.options && Array.isArray(poll.options) && poll.options.length >= 2) {
      pollData = {
        options: poll.options.slice(0, 4).map((opt: string) => String(opt).slice(0, 25)),
        duration: typeof poll.duration === 'number' ? Math.min(poll.duration, 10080) : 1440,
      };
    }

    // 引用投稿IDの検証
    const safeQuotePostId = hasQuote ? quotePostId : undefined;

    // 予約投稿の検証
    let safeScheduledAt: string | undefined;
    if (scheduledAt) {
      const scheduledDate = new Date(scheduledAt);
      const now = new Date();
      const maxDate = new Date();
      maxDate.setFullYear(maxDate.getFullYear() + 3);
      
      if (scheduledDate <= now) {
        return NextResponse.json({ error: '予約日時は現在より後である必要があります' }, { status: 400 });
      }
      if (scheduledDate > maxDate) {
        return NextResponse.json({ error: '予約は最大3年先までです' }, { status: 400 });
      }
      safeScheduledAt = scheduledDate.toISOString();
    }

    // imageAltの検証
    const safeImageAlt = body.imageAlt && typeof body.imageAlt === 'string' ? body.imageAlt : undefined;
    
    // 通知なし引用フラグ
    const safeSilentQuote = silentQuote === true;

    const post = await createPost(userId, sanitizedContent, safeImageUrl, pollData, safeQuotePostId, safeScheduledAt, safeImageAlt, safeSilentQuote);
    
    // 引用投稿の通知を送信（silentQuoteがfalseの場合のみ）
    if (safeQuotePostId && !safeSilentQuote && !safeScheduledAt) {
      try {
        const db = await getDb();
        const quotePostResult = db.exec('SELECT user_id FROM posts WHERE id = ?', [safeQuotePostId]);
        if (quotePostResult.length > 0 && quotePostResult[0].values.length > 0) {
          const quotePostUserId = quotePostResult[0].values[0][0] as number;
          if (quotePostUserId !== userId) {
            const { createNotification } = await import('@/lib/models/notification');
            await createNotification(quotePostUserId, userId, 'quote', post.id);
          }
        }
      } catch (e) {
        console.error('Failed to create quote notification:', e);
      }
    }
    
    // 投稿報酬を付与（予約投稿でない場合のみ、1日10回まで）
    if (!safeScheduledAt) {
      try {
        const { addCoins, getTodayRewardCount } = await import('@/lib/models/wallet');
        const { COIN_REWARDS, TRANSACTION_TYPES } = await import('@/lib/db/schema-economy');
        
        const MAX_DAILY_POST_REWARDS = 10; // 1日最大10回まで報酬
        const todayPostRewards = await getTodayRewardCount(userId, TRANSACTION_TYPES.POST_REWARD);
        
        if (todayPostRewards < MAX_DAILY_POST_REWARDS) {
          await addCoins(userId, COIN_REWARDS.POST_CREATED, TRANSACTION_TYPES.POST_REWARD, '投稿作成報酬', undefined, post.id);
        }
        
        // 投票作成報酬（こちらも1日5回まで）
        if (pollData) {
          const MAX_DAILY_POLL_REWARDS = 5;
          const todayPollRewards = await getTodayRewardCount(userId, TRANSACTION_TYPES.POLL_CREATED_REWARD);
          if (todayPollRewards < MAX_DAILY_POLL_REWARDS) {
            await addCoins(userId, COIN_REWARDS.POLL_CREATED, TRANSACTION_TYPES.POLL_CREATED_REWARD, '投票作成報酬', undefined, post.id);
          }
        }
      } catch (e) {
        console.error('Failed to add post reward:', e);
      }
    }
    
    return NextResponse.json(post, { status: 201 });
  } catch (error) {
    console.error('Error creating post:', error);
    return NextResponse.json({ 
      error: 'Failed to create post'
    }, { status: 500 });
  }
}
