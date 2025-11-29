"use client";

import { useState, useEffect, useRef, use } from "react";
import { useRouter } from "next/navigation";
import { MoreHorizontal, BarChart2, Users, BadgeCheck } from "lucide-react";
import { Sidebar } from "@/components/layout/Sidebar";
import { RightSidebar } from "@/components/layout/RightSidebar";
import { QuoteModal } from "@/components/feed/QuoteModal";
import {
  PageHeader,
  LoadingState,
  NotFoundState,
  ReplyInput,
  ActionButtons,
  HashtagText,
  QuotedPostCard,
  PollDisplay,
  MediaDisplay,
} from "@/components/common";
import { formatDate, formatCount } from "@/lib/utils/format";
import { usePostActions } from "@/lib/hooks";
import { useCommentActions } from "@/lib/hooks";
import { useAuth } from "@/lib/context/AuthContext";
import { CommentItem } from "./CommentItem";
import { parseDbDate } from "@/lib/utils/date";
import { EngagementModal } from "./EngagementModal";

interface PollOption {
  id: number;
  option_text: string;
  votes_count: number;
}

interface Poll {
  id: number;
  post_id: number;
  duration_minutes: number;
  ends_at: string;
  options: PollOption[];
  total_votes: number;
  has_voted: boolean;
  user_vote_option_id?: number;
}

interface QuotedPost {
  id: number;
  username: string;
  display_name: string;
  avatar_url: string | null;
  content: string;
  created_at: string;
}

interface Post {
  id: number;
  content: string;
  image_url: string | null;
  poll?: Poll | null;
  quoted_post?: QuotedPost | null;
  likes_count: number;
  comments_count: number;
  views_count: number;
  retweets_count: number;
  bookmarks_count: number;
  created_at: string;
  user_id: number;
  username: string;
  display_name: string;
  avatar_url: string | null;
  is_verified?: number;
}

interface Comment {
  id: number;
  content: string;
  created_at: string;
  user_id: number;
  username: string;
  display_name: string;
  avatar_url: string | null;
  likes_count: number;
  dislikes_count: number;
  retweets_count: number;
  views_count: number;
  isLiked?: boolean;
  isDisliked?: boolean;
  isRetweeted?: boolean;
  isBookmarked?: boolean;
}

export default function PostDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const router = useRouter();
  const { user, getAuthHeaders } = useAuth();
  const [post, setPost] = useState<Post | null>(null);
  const [loading, setLoading] = useState(true);
  const [replyText, setReplyText] = useState("");
  const [currentUserAvatar, setCurrentUserAvatar] = useState<string | null>(null);
  const [isVoting, setIsVoting] = useState(false);
  const [comments, setComments] = useState<Comment[]>([]);
  const [isSubmittingReply, setIsSubmittingReply] = useState(false);
  const [showQuoteModal, setShowQuoteModal] = useState(false);
  const [quoteCommentId, setQuoteCommentId] = useState<number | null>(null);
  const [replySetting, setReplySetting] = useState<string>("everyone");
  const [showEngagementModal, setShowEngagementModal] = useState(false);
  const [engagementTab, setEngagementTab] = useState<"likes" | "dislikes" | "views">("likes");
  const [isOwnPost, setIsOwnPost] = useState(false);

  const {
    isLiked,
    isDisliked,
    isRetweeted,
    isBookmarked,
    likesCount,
    dislikesCount,
    retweetsCount,
    bookmarksCount,
    handleLike,
    handleDislike,
    handleRetweet,
    handleBookmark,
    setIsLiked,
    setIsBookmarked,
    setLikesCount,
    setBookmarksCount,
  } = usePostActions({
    postId: parseInt(id),
    initialLikesCount: post?.likes_count || 0,
    initialRetweetsCount: post?.retweets_count || 0,
    initialBookmarksCount: post?.bookmarks_count || 0,
  });

  const { handleCommentLike, handleCommentDislike, handleCommentRetweet, handleCommentBookmark } = useCommentActions();

  useEffect(() => {
    const fetchData = async () => {
      const userId = localStorage.getItem("userId");

      try {
        const [postRes, commentsRes] = await Promise.all([
          fetch(userId ? `/api/posts/${id}?userId=${userId}` : `/api/posts/${id}`),
          fetch(userId ? `/api/posts/${id}/comments?userId=${userId}` : `/api/posts/${id}/comments`),
        ]);

        if (postRes.ok) {
          const data = await postRes.json();
          setPost(data);
          // 自分の投稿かチェック
          if (userId && data.user_id === parseInt(userId)) {
            setIsOwnPost(true);
          }
          // 投稿閲覧を記録（自分の投稿以外）
          if (userId && data.user_id !== parseInt(userId)) {
            const accessToken = localStorage.getItem("accessToken");
            const headers: Record<string, string> = { "Content-Type": "application/json" };
            if (accessToken) headers["Authorization"] = `Bearer ${accessToken}`;
            fetch(`/api/posts/${id}/views/users`, { method: "POST", headers }).catch(() => {});
          }
        }
        if (commentsRes.ok) {
          setComments(await commentsRes.json());
        }

        // 返信設定を取得
        try {
          const replySettingRes = await fetch(`/api/posts/${id}/reply-setting`);
          if (replySettingRes.ok) {
            const replySettingData = await replySettingRes.json();
            setReplySetting(replySettingData.replySetting || "everyone");
          }
        } catch {
          // 取得失敗時はデフォルト値を使用
        }

        if (userId) {
          const [userRes, likeRes, bookmarkRes] = await Promise.all([
            fetch(`/api/users/${userId}`),
            fetch(`/api/posts/${id}/like?userId=${userId}`),
            fetch(`/api/posts/${id}/bookmark?userId=${userId}`),
          ]);

          if (userRes.ok) {
            const user = await userRes.json();
            setCurrentUserAvatar(user.avatar_url);
          }
          if (likeRes.ok) {
            const likeData = await likeRes.json();
            setIsLiked(likeData.liked);
          }
          if (bookmarkRes.ok) {
            const bookmarkData = await bookmarkRes.json();
            setIsBookmarked(bookmarkData.bookmarked);
          }
        }
      } catch (error) {
        console.error("Failed to fetch data:", error);
      } finally {
        setLoading(false);
      }
    };

    fetchData();
  }, [id, setIsLiked, setIsBookmarked]);

  // Update counts when post loads
  useEffect(() => {
    if (post) {
      setLikesCount(post.likes_count);
      setBookmarksCount(post.bookmarks_count);
    }
  }, [post, setLikesCount, setBookmarksCount]);

  const handleVote = async (optionId: number) => {
    if (isVoting || !post?.poll || post.poll.has_voted) return;

    const userId = localStorage.getItem("userId");
    if (!userId) {
      alert("ログインしてください");
      return;
    }

    setIsVoting(true);
    try {
      const response = await fetch(`/api/posts/${post.id}/poll`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: parseInt(userId), optionId }),
      });

      if (response.ok) {
        setPost({
          ...post,
          poll: {
            ...post.poll,
            has_voted: true,
            user_vote_option_id: optionId,
            total_votes: post.poll.total_votes + 1,
            options: post.poll.options.map((opt) =>
              opt.id === optionId ? { ...opt, votes_count: opt.votes_count + 1 } : opt
            ),
          },
        });
      } else {
        const data = await response.json();
        alert(data.error || "投票に失敗しました");
      }
    } catch (error) {
      console.error("Vote error:", error);
      alert("投票に失敗しました");
    } finally {
      setIsVoting(false);
    }
  };

  const handleSubmitReply = async () => {
    if (!user || !replyText.trim()) {
      if (!user) alert("ログインしてください");
      return;
    }

    setIsSubmittingReply(true);
    try {
      const res = await fetch(`/api/posts/${id}/comments`, {
        method: "POST",
        headers: { 
          "Content-Type": "application/json",
          ...getAuthHeaders(),
        },
        body: JSON.stringify({ content: replyText.trim() }),
      });

      if (res.ok) {
        const newComment = await res.json();
        setComments((prev) => [...prev, newComment]);
        setReplyText("");
        if (post) {
          setPost({ ...post, comments_count: post.comments_count + 1 });
        }
      } else {
        const data = await res.json();
        alert(data.error || "返信の投稿に失敗しました");
      }
    } catch (e) {
      console.error("Failed to submit reply:", e);
      alert("返信の投稿に失敗しました");
    } finally {
      setIsSubmittingReply(false);
    }
  };

  const onCommentLikeSuccess = (commentId: number, newLiked: boolean) => {
    setComments((prev) =>
      prev.map((c) => {
        if (c.id !== commentId) return c;
        // いいねしたらタタナイを解除
        const updates: Partial<Comment> = {
          isLiked: newLiked,
          likes_count: newLiked ? c.likes_count + 1 : c.likes_count - 1,
        };
        if (newLiked && c.isDisliked) {
          updates.isDisliked = false;
          updates.dislikes_count = Math.max(0, c.dislikes_count - 1);
        }
        return { ...c, ...updates };
      })
    );
  };

  const onCommentDislikeSuccess = (commentId: number, newDisliked: boolean) => {
    setComments((prev) =>
      prev.map((c) => {
        if (c.id !== commentId) return c;
        // タタナイしたらいいねを解除
        const updates: Partial<Comment> = {
          isDisliked: newDisliked,
          dislikes_count: newDisliked ? c.dislikes_count + 1 : c.dislikes_count - 1,
        };
        if (newDisliked && c.isLiked) {
          updates.isLiked = false;
          updates.likes_count = Math.max(0, c.likes_count - 1);
        }
        return { ...c, ...updates };
      })
    );
  };

  const onCommentRetweetSuccess = (commentId: number, newRetweeted: boolean) => {
    setComments((prev) =>
      prev.map((c) =>
        c.id === commentId
          ? { ...c, isRetweeted: newRetweeted, retweets_count: newRetweeted ? c.retweets_count + 1 : c.retweets_count - 1 }
          : c
      )
    );
  };

  const onCommentBookmarkSuccess = (commentId: number, newBookmarked: boolean) => {
    setComments((prev) =>
      prev.map((c) => (c.id === commentId ? { ...c, isBookmarked: newBookmarked } : c))
    );
  };

  if (loading) return <LoadingState />;
  if (!post) return <NotFoundState message="ポストが見つかりません" />;

  return (
    <div className="container mx-auto flex min-h-screen max-w-7xl">
      <Sidebar />

      <main className="flex-1 min-w-0 border-r border-border min-h-screen">
        <PageHeader title="ポスト" />

        <div className="px-4 py-3">
          {/* ユーザー情報 */}
          <div className="flex items-start justify-between mb-3">
            <div className="flex gap-3">
              <div className="relative flex flex-col items-center flex-shrink-0">
                <img
                  src={post.avatar_url || "/default-avatar.png"}
                  alt={post.display_name}
                  className="h-10 w-10 rounded-full object-cover cursor-pointer"
                  onClick={() => router.push(`/${post.username}`)}
                />
                {comments.length > 0 && (
                  <div className="w-0.5 bg-muted-foreground/30 flex-1 mt-1 min-h-[calc(100%-44px)]" />
                )}
              </div>
              <div>
                <span
                  className="font-bold text-foreground hover:underline cursor-pointer flex items-center gap-1"
                  onClick={() => router.push(`/${post.username}`)}
                >
                  {post.display_name}
                  {post.is_verified === 1 && <BadgeCheck className="h-[18px] w-[18px] text-[#1d9bf0] fill-[#1d9bf0]" />}
                </span>
                <p className="text-muted-foreground text-sm">@{post.username}</p>
              </div>
            </div>
            <button
              type="button"
              className="rounded-full p-2 hover:bg-secondary transition-colors text-muted-foreground"
              aria-label="その他"
            >
              <MoreHorizontal className="h-5 w-5" />
            </button>
          </div>

          {/* 本文 */}
          <p className="text-[17px] text-foreground whitespace-pre-wrap leading-relaxed mb-4">
            <HashtagText content={post.content} />
          </p>

          {/* 投票 */}
          {post.poll && (
            <div className="mb-4">
              <PollDisplay poll={post.poll} onVote={handleVote} isVoting={isVoting} />
            </div>
          )}

          {/* メディア */}
          {post.image_url && (
            <div className="mb-4">
              <MediaDisplay url={post.image_url} />
            </div>
          )}

          {/* 引用投稿 */}
          {post.quoted_post && (
            <div className="mb-4">
              <QuotedPostCard quotedPost={post.quoted_post} showTimestamp={false} />
            </div>
          )}

          {/* 日時と閲覧数 */}
          <div className="flex items-center gap-1 text-muted-foreground text-[15px] mb-3 border-b border-border pb-3">
            <span>{formatDate(post.created_at)}</span>
            <span>·</span>
            <span className="font-bold text-foreground">{formatCount(post.views_count)}</span>
            <span>件の表示</span>
          </div>

          {/* エンゲージメント */}
          {isOwnPost && (
            <button
              type="button"
              onClick={() => {
                setEngagementTab("likes");
                setShowEngagementModal(true);
              }}
              className="flex items-center gap-2 text-muted-foreground text-[15px] py-3 border-b border-border w-full hover:bg-secondary/50"
            >
              <BarChart2 className="h-5 w-5" />
              <span>ポストのエンゲージメントを表示</span>
            </button>
          )}

          {/* アクションボタン */}
          <ActionButtons
            postId={post.id}
            content={post.content}
            repliesCount={post.comments_count}
            retweetsCount={retweetsCount}
            likesCount={likesCount}
            dislikesCount={dislikesCount}
            viewsCount={post.views_count}
            isLiked={isLiked}
            isDisliked={isDisliked}
            isRetweeted={isRetweeted}
            isBookmarked={isBookmarked}
            onLike={handleLike}
            onDislike={handleDislike}
            onRetweet={handleRetweet}
            onBookmark={handleBookmark}
            onQuote={() => setShowQuoteModal(true)}
            onViewQuotes={() => router.push(`/post/${post.id}/quotes`)}
            showViewQuotes
            size="large"
            position="top"
          />

          {/* 返信制限表示 */}
          {replySetting !== "everyone" && (
            <div className="bg-[#1d3a5c] rounded-2xl p-3 my-3">
              <div className="flex items-start gap-3">
                <div className="bg-[#1d9bf0] rounded-full p-2">
                  <Users className="h-4 w-4 text-white" />
                </div>
                <div>
                  <p className="font-bold text-white text-[15px]">返信できます</p>
                  <p className="text-[#8b98a5] text-[13px]">
                    {replySetting === "following"
                      ? `@${post.username}さんがフォローしているか@ポストしたアカウントが返信できます`
                      : `@${post.username}さんが@ポストしたアカウントのみ返信できます`}
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* 返信入力 */}
          <ReplyInput
            avatarUrl={currentUserAvatar}
            value={replyText}
            onChange={setReplyText}
            onSubmit={handleSubmitReply}
            isSubmitting={isSubmittingReply}
          />

          {/* 返信一覧 */}
          {comments.length > 0 && (
            <div>
              {comments.map((comment, index) => (
                <CommentItem
                  key={comment.id}
                  comment={comment}
                  postId={post.id}
                  onLike={(cId, liked) => handleCommentLike(cId, liked, onCommentLikeSuccess)}
                  onDislike={(cId, disliked) => handleCommentDislike(cId, disliked, onCommentDislikeSuccess)}
                  onRetweet={(cId, retweeted) => handleCommentRetweet(cId, retweeted, onCommentRetweetSuccess)}
                  onBookmark={(cId, bookmarked) => handleCommentBookmark(cId, bookmarked, onCommentBookmarkSuccess)}
                  onQuote={setQuoteCommentId}
                  showTopConnector={index === 0}
                />
              ))}
            </div>
          )}
        </div>
      </main>

      <RightSidebar />

      {/* 引用モーダル（投稿用） */}
      <QuoteModal
        isOpen={showQuoteModal}
        onClose={() => setShowQuoteModal(false)}
        onPostCreated={() => setShowQuoteModal(false)}
        quotePost={{
          id: post.id,
          username: post.display_name,
          handle: post.username,
          content: post.content,
          avatarUrl: post.avatar_url || undefined,
          verified: post.is_verified === 1,
          timestamp: parseDbDate(post.created_at),
        }}
      />

      {/* 引用モーダル（返信用） */}
      {quoteCommentId && (() => {
        const comment = comments.find((c) => c.id === quoteCommentId);
        if (!comment) return null;
        return (
          <QuoteModal
            isOpen={true}
            onClose={() => setQuoteCommentId(null)}
            onPostCreated={() => setQuoteCommentId(null)}
            quotePost={{
              id: comment.id,
              username: comment.display_name,
              handle: comment.username,
              content: comment.content,
              avatarUrl: comment.avatar_url || undefined,
              verified: (comment as any).is_verified === 1,
              timestamp: new Date(comment.created_at),
            }}
          />
        );
      })()}

      {/* エンゲージメントモーダル */}
      <EngagementModal
        isOpen={showEngagementModal}
        onClose={() => setShowEngagementModal(false)}
        postId={parseInt(id)}
        initialTab={engagementTab}
      />
    </div>
  );
}
