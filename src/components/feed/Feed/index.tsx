"use client";

import { useState, useEffect, useRef, useCallback, memo, startTransition } from "react";
import { PostCard } from "../PostCard";
import { FeedSkeleton } from "@/components/common";
import { MobileHeader } from "@/components/layout/MobileHeader";
import { Post, Ad, TabType } from "./types";
import { FeedTabs } from "./FeedTabs";
import { AdCard } from "./AdCard";
import { parseDbDate } from "@/lib/utils/date";
import { authHeaders } from "@/lib/apiAuth";
import { useI18n } from "@/lib/context/I18nContext";

const POSTS_PER_PAGE = 20;

const isBoostActive = (boostedUntil: string | null | undefined) => !!boostedUntil && new Date(boostedUntil).getTime() > Date.now();
const seenPostsRef = { current: new Set<number>() };

const MemoizedPostCard = memo(PostCard);

const postsLocalCache = new Map<string, { posts: Post[]; timestamp: number }>();
const LOCAL_CACHE_TTL = 3 * 1000;

let initialForceRefresh = false;
if (typeof window !== 'undefined') {
    const pageLoadTime = Date.now();
    postsLocalCache.clear();
    seenPostsRef.current.clear();
    initialForceRefresh = true;
    sessionStorage.setItem('feedLoadTime', String(pageLoadTime));
    
    const profileUpdated = localStorage.getItem('profileUpdated');
    if (profileUpdated) {
        localStorage.removeItem('profileUpdated');
    }
}

export function Feed() {
    const { t } = useI18n();
    const [activeTab, setActiveTab] = useState<TabType>("foryou");
    const [posts, setPosts] = useState<Post[]>([]);
    const [ads, setAds] = useState<Ad[]>([]);
    const [loading, setLoading] = useState(true);
    const [loadingMore, setLoadingMore] = useState(false);
    const [hasMore, setHasMore] = useState(true);
    const [page, setPage] = useState(1);
    const [showMirrorPosts, setShowMirrorPosts] = useState(true);
    const loadMoreRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const saved = localStorage.getItem("showMirrorPosts");
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setShowMirrorPosts(saved !== "false");
    }, []);

    useEffect(() => {
        const timer = setTimeout(() => {
            const loadAds = () => {
                fetch("/api/ads")
                    .then(res => res.ok ? res.json() : [])
                    .then(setAds)
                    .catch(() => {});
            };
            if ('requestIdleCallback' in window) {
                (window as Window & { requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => void }).requestIdleCallback?.(loadAds, { timeout: 3000 });
            } else {
                loadAds();
            }
        }, 2000);
        return () => clearTimeout(timer);
    }, []);

    const [isInitialLoad, setIsInitialLoad] = useState(initialForceRefresh);
    
    const fetchPosts = useCallback(async (pageNum: number, append = false, forceRefresh = false) => {
        const cacheKey = `${activeTab}-${showMirrorPosts}-${pageNum}`;
        const now = Date.now();
        
        const shouldForceRefresh = forceRefresh || isInitialLoad;
        if (shouldForceRefresh) {
            postsLocalCache.clear();
            if (isInitialLoad) {
                setIsInitialLoad(false);
            }
        }
        
        if (!shouldForceRefresh && pageNum === 1 && !append) {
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
            params.set('_t', String(now));
            
            const response = await fetch(`/api/posts?${params.toString()}`, {
                cache: 'no-store',
                headers: authHeaders({ 'Cache-Control': 'no-cache', 'Content-Type': 'application/json' })
            });
            const data = await response.json();
            
            if (data.error) {
                console.error('API error:', data.error);
                if (!append) setPosts([]);
            } else if (Array.isArray(data)) {
                startTransition(() => {
                    if (append) {
                        setPosts(prev => {
                            const existingKeys = new Set(prev.map(p => 
                                p.reposted_by_user_id ? `repost-${p.id}-${p.reposted_by_user_id}` : `post-${p.id}`
                            ));
                            const newPosts = data.filter((p: Post) => {
                                const key = p.reposted_by_user_id ? `repost-${p.id}-${p.reposted_by_user_id}` : `post-${p.id}`;
                                return !existingKeys.has(key);
                            });
                            
                            if (newPosts.length === 0 && prev.length > 0) {
                                const scorePost = (p: Post) => {
                                    const likes = p.likes_count || 0;
                                    const comments = p.comments_count || 0;
                                    const retweets = p.retweets_count || 0;
                                    return likes + comments * 2 + retweets * 1.5;
                                };
                                
                                const sorted = [...prev].sort((a, b) => scorePost(b) - scorePost(a));
                                const recycled = sorted.slice(0, Math.min(POSTS_PER_PAGE, prev.length));
                                return [...prev, ...recycled];
                            }
                            
                            return [...prev, ...newPosts];
                        });
                    } else {
                        const seen = new Set<string>();
                        const uniquePosts = data.filter((post: Post) => {
                            const key = post.reposted_by_user_id ? `repost-${post.id}-${post.reposted_by_user_id}` : `post-${post.id}`;
                            if (seen.has(key)) return false;
                            seen.add(key);
                            return true;
                        });
                        setPosts(uniquePosts);
                        if (pageNum === 1) {
                            postsLocalCache.set(cacheKey, { posts: uniquePosts, timestamp: now });
                        }
                    }
                });
                setHasMore(true);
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
        const handleStorageChange = (e: StorageEvent) => {
            if (e.key === 'profileUpdated' && e.newValue) {
                postsLocalCache.clear();
                fetchPosts(1, false, true);
            }
        };
        
        const checkProfileUpdate = () => {
            const profileUpdated = localStorage.getItem('profileUpdated');
            if (profileUpdated) {
                localStorage.removeItem('profileUpdated');
                postsLocalCache.clear();
                fetchPosts(1, false, true);
            }
        };
        
        window.addEventListener('storage', handleStorageChange);
        window.addEventListener('focus', checkProfileUpdate);
        
        return () => {
            window.removeEventListener('storage', handleStorageChange);
            window.removeEventListener('focus', checkProfileUpdate);
        };
    }, [fetchPosts]);

    const [refreshCounter, setRefreshCounter] = useState(0);

    useEffect(() => {
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setPage(1);
        setHasMore(true);
        postsLocalCache.clear();
        fetchPosts(1, false, true);
    }, [activeTab, showMirrorPosts, refreshCounter, fetchPosts]);

    const handleTabChange = useCallback((tab: TabType) => {
        if (tab === activeTab) {
            setRefreshCounter(c => c + 1);
            window.scrollTo({ top: 0, behavior: 'smooth' });
        } else {
            setActiveTab(tab);
        }
    }, [activeTab]);

    const stateRef = useRef({ page, hasMore, loadingMore, loading });
    const fetchPostsRef = useRef(fetchPosts);
    useEffect(() => {
        stateRef.current = { page, hasMore, loadingMore, loading };
        fetchPostsRef.current = fetchPosts;
    });

    useEffect(() => {
        const handleScroll = () => {
            const { hasMore, loadingMore, loading, page } = stateRef.current;
            if (!hasMore || loadingMore || loading) return;
            
            const scrollTop = window.scrollY || document.documentElement.scrollTop;
            const scrollHeight = document.documentElement.scrollHeight;
            const clientHeight = window.innerHeight;
            
            if (scrollTop + clientHeight >= scrollHeight - 300) {
                const nextPage = page + 1;
                setPage(nextPage);
                fetchPostsRef.current(nextPage, true);
            }
        };

        window.addEventListener('scroll', handleScroll, { passive: true });
        return () => window.removeEventListener('scroll', handleScroll);
    }, []);

    useEffect(() => {
        if (posts.length > 0) {
            const newPostIds = posts.map(p => p.id).filter(id => !seenPostsRef.current.has(id));
            if (newPostIds.length === 0) return;
            
            newPostIds.forEach(id => seenPostsRef.current.add(id));
            
            if (seenPostsRef.current.size > 500) {
                const arr = Array.from(seenPostsRef.current);
                seenPostsRef.current = new Set(arr.slice(-300));
            }
        }
    }, [posts]);

    return (
        <main className="flex flex-col" aria-label={t("feed.timeline")}>
            <MobileHeader showLogo />
            
            <nav className="sticky top-0 z-10 border-b border-border bg-background/80 backdrop-blur-md md:top-0" aria-label={t("feed.tabs")}>
                <FeedTabs activeTab={activeTab} onTabChange={handleTabChange} />
            </nav>

            <div className="border-b border-border px-4 py-3 text-sm text-muted-foreground">
                {t("common.romNote")}
            </div>

            <div id="feed-content" role="tabpanel" aria-label={t("feed.postsOf", { tab: activeTab === "foryou" ? t("feed.forYou") : t("feed.following") })} className="flex flex-col">
                {loading ? (
                    <FeedSkeleton count={5} />
                ) : posts.length === 0 ? (
                    <div className="p-8 text-center text-muted-foreground" role="status">{t("feed.empty")}</div>
                ) : (
                    <>
                        {posts.map((post, index) => (
                            <div key={`${index}-${post.reposted_by_user_id ? `repost-${post.id}-${post.reposted_by_user_id}` : post.id}`}>
                                <MemoizedPostCard
                                    id={post.id}
                                    userId={post.user_id}
                                    username={post.display_name}
                                    handle={post.username}
                                    content={post.content}
                                    imageUrl={post.image_url || undefined} imageAlt={post.image_alt || undefined}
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
                                    nameColor={post.name_color}
                                    avatarFrame={post.avatar_frame}
                                    badgeColor={post.badge_color}
                                    title={post.title}
                                    postCard={post.post_card}
                                    boosted={isBoostActive(post.boosted_until)}
                                    isLiked={post.isLiked}
                                    isDisliked={post.isDisliked}
                                    isBookmarked={post.isBookmarked}
                                    isRetweeted={post.isRetweeted}
                                    isPinned={false}
                                    repostedByDisplayName={post.reposted_by_display_name}
                                    onPollVote={() => fetchPosts(1, false, true)}
                                    onQuoteCreated={() => fetchPosts(1, false, true)}
                                    onDelete={() => fetchPosts(1, false, true)}
                                />
                                {ads.length > 0 && (index + 1) % 5 === 0 && index < posts.length - 1 && (
                                    <AdCard ad={ads[(Math.floor(index / 5)) % ads.length]} />
                                )}
                            </div>
                        ))}
                        <div ref={loadMoreRef} className="h-10" aria-hidden="true">
                            {loadingMore && (
                                <div className="flex justify-center py-4" role="status" aria-label={t("common.loading")}>
                                    <div className="h-6 w-6 animate-spin rounded-full border-2 border-primary border-t-transparent" />
                                    <span className="sr-only">{t("common.loadingMore")}</span>
                                </div>
                            )}
                        </div>
                    </>
                )}
            </div>
        </main>
    );
}
