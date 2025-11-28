"use client";

import { useState, useEffect, useRef, useCallback, memo, startTransition } from "react";
import { PostComposer } from "../PostComposer";
import { PostCard } from "../PostCard";
import { FeedSkeleton } from "@/components/common";
import { MobileHeader } from "@/components/layout/MobileHeader";
import { Post, Ad, TabType } from "./types";
import { FeedTabs } from "./FeedTabs";
import { AdCard } from "./AdCard";
import { parseDbDate } from "@/lib/utils/date";

const POSTS_PER_PAGE = 20;
const seenPostsRef = { current: new Set<number>() };

// PostCardをメモ化して不要な再レンダリングを防止
const MemoizedPostCard = memo(PostCard);

// 投稿データのローカルキャッシュ（タブ切り替え時の再取得を防ぐ）
const postsLocalCache = new Map<string, { posts: Post[]; timestamp: number }>();
const LOCAL_CACHE_TTL = 30 * 1000; // 30秒

export function Feed() {
    const [activeTab, setActiveTab] = useState<TabType>("foryou");
    const [posts, setPosts] = useState<Post[]>([]);
    const [ads, setAds] = useState<Ad[]>([]);
    const [loading, setLoading] = useState(true);
    const [loadingMore, setLoadingMore] = useState(false);
    const [hasMore, setHasMore] = useState(true);
    const [page, setPage] = useState(1);
    const [showMirrorPosts, setShowMirrorPosts] = useState(true);
    const observerRef = useRef<IntersectionObserver | null>(null);
    const loadMoreRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const saved = localStorage.getItem("showMirrorPosts");
        setShowMirrorPosts(saved !== "false");
    }, []);

    useEffect(() => {
        // 広告は大幅に遅延ロード（メインコンテンツ優先、2秒後）
        const timer = setTimeout(() => {
            // requestIdleCallbackがあれば使用
            const loadAds = () => {
                fetch("/api/ads")
                    .then(res => res.ok ? res.json() : [])
                    .then(setAds)
                    .catch(() => {});
            };
            if ('requestIdleCallback' in window) {
                (window as any).requestIdleCallback(loadAds, { timeout: 3000 });
            } else {
                loadAds();
            }
        }, 2000);
        return () => clearTimeout(timer);
    }, []);

    const fetchPosts = useCallback(async (pageNum: number, append = false, forceRefresh = false) => {
        const cacheKey = `${activeTab}-${showMirrorPosts}-${pageNum}`;
        const now = Date.now();
        
        // ローカルキャッシュをチェック（1ページ目のみ、強制リフレッシュでない場合）
        if (!forceRefresh && pageNum === 1 && !append) {
            const cached = postsLocalCache.get(cacheKey);
            if (cached && now - cached.timestamp < LOCAL_CACHE_TTL) {
                setPosts(cached.posts);
                setLoading(false);
                setHasMore(cached.posts.length === POSTS_PER_PAGE);
                return;
            }
        }
        
        if (pageNum === 1) setLoading(true);
        else setLoadingMore(true);
        
        try {
            const userId = localStorage.getItem('userId');
            const params = new URLSearchParams();
            if (userId) params.set('userId', userId);
            if (activeTab === 'following' && userId) params.set('filter', 'following');
            
            if (activeTab === 'foryou') {
                params.set('algorithm', 'unified');
                // seenIdsは最初のページのみ送信（パフォーマンス向上）
                if (pageNum === 1 && seenPostsRef.current.size > 0) {
                    const seenIds = Array.from(seenPostsRef.current).slice(-50);
                    params.set('seenIds', seenIds.join(','));
                }
            } else {
                params.set('algorithm', 'chronological');
            }
            params.set('page', String(pageNum));
            params.set('limit', String(POSTS_PER_PAGE));
            if (!showMirrorPosts) params.set('hideMirror', 'true');
            
            const response = await fetch(`/api/posts?${params.toString()}`);
            const data = await response.json();
            
            if (data.error) {
                console.error('API error:', data.error);
                if (!append) setPosts([]);
            } else if (Array.isArray(data)) {
                // startTransitionで低優先度更新として処理
                startTransition(() => {
                    if (append) {
                        setPosts(prev => {
                            const existingIds = new Set(prev.map(p => p.id));
                            const newPosts = data.filter((p: Post) => !existingIds.has(p.id));
                            return [...prev, ...newPosts];
                        });
                    } else {
                        const uniquePosts = data.filter((post: Post, index: number, self: Post[]) => 
                            index === self.findIndex(p => p.id === post.id)
                        );
                        setPosts(uniquePosts);
                        // 1ページ目をキャッシュ
                        if (pageNum === 1) {
                            postsLocalCache.set(cacheKey, { posts: uniquePosts, timestamp: now });
                        }
                    }
                });
                setHasMore(data.length === POSTS_PER_PAGE);
            } else {
                if (!append) setPosts([]);
                setHasMore(false);
            }
        } catch (error) {
            console.error('Failed to fetch posts:', error);
            if (!append) setPosts([]);
        } finally {
            setLoading(false);
            setLoadingMore(false);
        }
    }, [activeTab, showMirrorPosts]);


    useEffect(() => {
        setPage(1);
        setHasMore(true);
        fetchPosts(1, false);
    }, [activeTab, showMirrorPosts, fetchPosts]);

    useEffect(() => {
        if (observerRef.current) observerRef.current.disconnect();

        observerRef.current = new IntersectionObserver(
            (entries) => {
                if (entries[0].isIntersecting && hasMore && !loadingMore && !loading) {
                    const nextPage = page + 1;
                    setPage(nextPage);
                    fetchPosts(nextPage, true);
                }
            },
            { threshold: 0.1 }
        );

        if (loadMoreRef.current) observerRef.current.observe(loadMoreRef.current);

        return () => { if (observerRef.current) observerRef.current.disconnect(); };
    }, [hasMore, loadingMore, loading, page, fetchPosts]);

    useEffect(() => {
        if (posts.length > 0) {
            // 新しい投稿IDのみを追跡
            const newPostIds = posts.map(p => p.id).filter(id => !seenPostsRef.current.has(id));
            if (newPostIds.length === 0) return;
            
            newPostIds.forEach(id => seenPostsRef.current.add(id));
            
            if (seenPostsRef.current.size > 500) {
                const arr = Array.from(seenPostsRef.current);
                seenPostsRef.current = new Set(arr.slice(-300));
            }
            
            // ビュー追跡は大幅に遅延実行（2秒後、UIに影響しない）
            const timeoutId = setTimeout(() => {
                // requestIdleCallbackがあれば使用（ブラウザがアイドル時に実行）
                const trackViews = () => {
                    fetch('/api/posts/views', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ postIds: newPostIds }),
                    }).catch(() => {}); // エラーは無視
                };
                
                if ('requestIdleCallback' in window) {
                    (window as any).requestIdleCallback(trackViews, { timeout: 5000 });
                } else {
                    trackViews();
                }
            }, 2000);
            
            return () => clearTimeout(timeoutId);
        }
    }, [posts]);

    return (
        <main className="flex flex-col" aria-label="タイムライン">
            {/* モバイル用ヘッダー（左上アバター + ロゴ） */}
            <MobileHeader showLogo />
            
            <nav className="sticky top-0 z-10 border-b border-border bg-background/80 backdrop-blur-md md:top-0" aria-label="フィードタブ">
                <FeedTabs activeTab={activeTab} onTabChange={setActiveTab} />
            </nav>

            <PostComposer onPostCreated={() => fetchPosts(1, false)} />

            <div id="feed-content" role="tabpanel" aria-label={`${activeTab === "foryou" ? "おすすめ" : "フォロー中"}の投稿`} className="flex flex-col">
                {loading ? (
                    <FeedSkeleton count={5} />
                ) : posts.length === 0 ? (
                    <div className="p-8 text-center text-muted-foreground" role="status">投稿がありません</div>
                ) : (
                    <>
                        {posts.map((post, index) => (
                            <div key={post.reposted_by_user_id ? `repost-${post.id}-${post.reposted_by_user_id}` : post.id}>
                                <MemoizedPostCard
                                    id={post.id}
                                    userId={post.user_id}
                                    username={post.display_name}
                                    handle={post.username}
                                    content={post.content}
                                    imageUrl={post.image_url || undefined}
                                    poll={post.poll}
                                    quotedPost={post.quoted_post}
                                    timestamp={parseDbDate(post.created_at)}
                                    likes={post.likes_count}
                                    dislikes={post.dislikes_count || 0}
                                    retweets={post.retweets_count || 0}
                                    replies={post.comments_count}
                                    views={post.views_count}
                                    avatarUrl={post.avatar_url || undefined}
                                    verified={post.is_verified === 1}
                                    isLiked={post.isLiked}
                                    isDisliked={post.isDisliked}
                                    isBookmarked={post.isBookmarked}
                                    isRetweeted={post.isRetweeted}
                                    isPinned={false}
                                    repostedByDisplayName={post.reposted_by_display_name}
                                    onPollVote={() => fetchPosts(1, false)}
                                    onQuoteCreated={() => fetchPosts(1, false)}
                                    onDelete={() => fetchPosts(1, false)}
                                />
                                {ads.length > 0 && (index + 1) % 5 === 0 && index < posts.length - 1 && (
                                    <AdCard ad={ads[(Math.floor(index / 5)) % ads.length]} />
                                )}
                            </div>
                        ))}
                        <div ref={loadMoreRef} className="h-10" aria-hidden="true">
                            {loadingMore && (
                                <div className="flex justify-center py-4" role="status" aria-label="読み込み中">
                                    <div className="h-6 w-6 animate-spin rounded-full border-2 border-primary border-t-transparent" />
                                    <span className="sr-only">追加の投稿を読み込み中...</span>
                                </div>
                            )}
                        </div>
                    </>
                )}
            </div>
        </main>
    );
}
