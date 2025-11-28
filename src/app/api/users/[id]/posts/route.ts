import { NextRequest, NextResponse } from 'next/server';
import { getPostsByUserId } from '@/lib/models/post';
import { getDb } from '@/lib/db';
import { getPollsByPostIds } from '@/lib/models/poll';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const userId = parseInt(id);
    
    if (isNaN(userId)) {
      return NextResponse.json({ error: 'Invalid user ID' }, { status: 400 });
    }
    
    const { searchParams } = new URL(request.url);
    const currentUserId = searchParams.get('currentUserId');
    const currentUserIdNum = currentUserId ? parseInt(currentUserId) : undefined;
    
    const posts = await getPostsByUserId(userId);
    const postIds = posts.map(p => p.id);
    
    // 投票データを取得
    const pollsMap = await getPollsByPostIds(postIds, currentUserIdNum);
    
    // 現在のユーザーのいいね・ブックマーク・リツイート状態を1クエリで取得
    if (currentUserIdNum && !isNaN(currentUserIdNum) && postIds.length > 0) {
      const db = await getDb();
      const postIdsStr = postIds.join(',');
      
      const statusResult = db.exec(`
        SELECT 'like' as type, post_id FROM likes WHERE user_id = ? AND post_id IN (${postIdsStr})
        UNION ALL
        SELECT 'bookmark' as type, post_id FROM bookmarks WHERE user_id = ? AND post_id IN (${postIdsStr})
        UNION ALL
        SELECT 'retweet' as type, post_id FROM retweets WHERE user_id = ? AND post_id IN (${postIdsStr})
      `, [currentUserIdNum, currentUserIdNum, currentUserIdNum]);
      
      const likedPostIds = new Set<number>();
      const bookmarkedPostIds = new Set<number>();
      const retweetedPostIds = new Set<number>();
      
      if (statusResult.length > 0) {
        statusResult[0].values.forEach((row: any) => {
          const [type, postId] = row;
          if (type === 'like') likedPostIds.add(postId);
          else if (type === 'bookmark') bookmarkedPostIds.add(postId);
          else if (type === 'retweet') retweetedPostIds.add(postId);
        });
      }
      
      const postsWithStatus = posts.map(post => ({
        ...post,
        isLiked: likedPostIds.has(post.id),
        isBookmarked: bookmarkedPostIds.has(post.id),
        isRetweeted: retweetedPostIds.has(post.id),
        poll: pollsMap.get(post.id) || null,
      }));
      
      return NextResponse.json(postsWithStatus);
    }
    
    const postsWithPolls = posts.map(post => ({
      ...post,
      poll: pollsMap.get(post.id) || null,
    }));
    
    return NextResponse.json(postsWithPolls);
  } catch (error) {
    console.error('Error fetching user posts:', error);
    return NextResponse.json({ error: 'Failed to fetch posts' }, { status: 500 });
  }
}
