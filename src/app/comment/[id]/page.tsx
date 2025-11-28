"use client";

import { useState, useEffect, use } from "react";
import { Sidebar } from "@/components/layout/Sidebar";
import { RightSidebar } from "@/components/layout/RightSidebar";
import { PageHeader, LoadingState, NotFoundState, ReplyInput } from "@/components/common";
import { formatDate, formatCount } from "@/lib/utils/format";
import { ParentPostSection } from "./ParentPostSection";
import { ReplyItem } from "./ReplyItem";
import { CommentHeader } from "./CommentHeader";
import { CommentActions } from "./CommentActions";

interface ParentPost { id: number; content: string; created_at: string; username: string; display_name: string; avatar_url: string | null; likes_count: number; dislikes_count: number; comments_count: number; views_count: number; retweets_count: number; isLiked?: boolean; isDisliked?: boolean; isRetweeted?: boolean; isBookmarked?: boolean; }
interface Comment { id: number; content: string; created_at: string; user_id: number; username: string; display_name: string; avatar_url: string | null; likes_count: number; dislikes_count: number; retweets_count: number; views_count: number; post_id: number; isLiked?: boolean; isDisliked?: boolean; isRetweeted?: boolean; isBookmarked?: boolean; parent_post?: ParentPost; }
interface Reply { id: number; content: string; created_at: string; user_id: number; username: string; display_name: string; avatar_url: string | null; likes_count: number; }

export default function CommentDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [comment, setComment] = useState<Comment | null>(null);
  const [replies, setReplies] = useState<Reply[]>([]);
  const [loading, setLoading] = useState(true);
  const [replyText, setReplyText] = useState("");
  const [currentUserAvatar, setCurrentUserAvatar] = useState<string | null>(null);
  const [isSubmittingReply, setIsSubmittingReply] = useState(false);
  const [showShareMenu, setShowShareMenu] = useState(false);
  const [showRetweetMenu, setShowRetweetMenu] = useState(false);
  const [parentPost, setParentPost] = useState<ParentPost | null>(null);

  useEffect(() => {
    const fetchData = async () => {
      const userId = localStorage.getItem("userId");
      try {
        const [commentRes, repliesRes] = await Promise.all([fetch(userId ? `/api/comments/${id}?userId=${userId}` : `/api/comments/${id}`), fetch(`/api/comments/${id}/replies`)]);
        if (commentRes.ok) {
          const commentData = await commentRes.json();
          setComment(commentData);
          if (commentData.parent_post) {
            if (userId) {
              const [likeRes, bookmarkRes] = await Promise.all([fetch(`/api/posts/${commentData.post_id}/like?userId=${userId}`), fetch(`/api/posts/${commentData.post_id}/bookmark?userId=${userId}`)]);
              const parentPostData = { ...commentData.parent_post };
              if (likeRes.ok) { const likeData = await likeRes.json(); parentPostData.isLiked = likeData.liked; }
              if (bookmarkRes.ok) { const bookmarkData = await bookmarkRes.json(); parentPostData.isBookmarked = bookmarkData.bookmarked; }
              setParentPost(parentPostData);
            } else { setParentPost(commentData.parent_post); }
          }
        }
        if (repliesRes.ok) setReplies(await repliesRes.json());
        if (userId) { const userRes = await fetch(`/api/users/${userId}`); if (userRes.ok) { const user = await userRes.json(); setCurrentUserAvatar(user.avatar_url); } }
      } catch { /* ignore */ } finally { setLoading(false); }
    };
    fetchData();
  }, [id]);

  const handleLike = async () => {
    const userId = localStorage.getItem("userId");
    if (!userId || !comment) return;
    try { 
      const method = comment.isLiked ? "DELETE" : "POST"; 
      const res = await fetch(`/api/comments/${comment.id}/like`, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ userId: parseInt(userId) }) }); 
      if (res.ok) {
        const wasLiked = comment.isLiked;
        const updates: Partial<Comment> = { isLiked: !wasLiked, likes_count: wasLiked ? comment.likes_count - 1 : comment.likes_count + 1 };
        if (!wasLiked && comment.isDisliked) { updates.isDisliked = false; updates.dislikes_count = Math.max(0, comment.dislikes_count - 1); }
        setComment({ ...comment, ...updates });
      }
    } catch { /* ignore */ }
  };

  const handleDislike = async () => {
    const userId = localStorage.getItem("userId");
    if (!userId || !comment) return;
    try { 
      const method = comment.isDisliked ? "DELETE" : "POST"; 
      const res = await fetch(`/api/comments/${comment.id}/dislike`, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ userId: parseInt(userId) }) }); 
      if (res.ok) {
        const wasDisliked = comment.isDisliked;
        const updates: Partial<Comment> = { isDisliked: !wasDisliked, dislikes_count: wasDisliked ? comment.dislikes_count - 1 : comment.dislikes_count + 1 };
        if (!wasDisliked && comment.isLiked) { updates.isLiked = false; updates.likes_count = Math.max(0, comment.likes_count - 1); }
        setComment({ ...comment, ...updates });
      }
    } catch { /* ignore */ }
  };

  const handleRetweet = async () => {
    const userId = localStorage.getItem("userId");
    if (!userId || !comment) return;
    try { const method = comment.isRetweeted ? "DELETE" : "POST"; const res = await fetch(`/api/comments/${comment.id}/retweet`, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ userId: parseInt(userId) }) }); if (res.ok) setComment({ ...comment, isRetweeted: !comment.isRetweeted, retweets_count: comment.isRetweeted ? comment.retweets_count - 1 : comment.retweets_count + 1 }); } catch { /* ignore */ }
    setShowRetweetMenu(false);
  };

  const handleParentLike = async () => {
    const userId = localStorage.getItem("userId");
    if (!userId || !parentPost || !comment) return;
    try { 
      const method = parentPost.isLiked ? "DELETE" : "POST"; 
      const res = await fetch(`/api/posts/${comment.post_id}/like`, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ userId: parseInt(userId) }) }); 
      if (res.ok) {
        const wasLiked = parentPost.isLiked;
        const updates: Partial<ParentPost> = { isLiked: !wasLiked, likes_count: wasLiked ? parentPost.likes_count - 1 : parentPost.likes_count + 1 };
        if (!wasLiked && parentPost.isDisliked) { updates.isDisliked = false; updates.dislikes_count = Math.max(0, parentPost.dislikes_count - 1); }
        setParentPost({ ...parentPost, ...updates });
      }
    } catch { /* ignore */ }
  };

  const handleParentDislike = async () => {
    const userId = localStorage.getItem("userId");
    if (!userId || !parentPost || !comment) return;
    try { 
      const method = parentPost.isDisliked ? "DELETE" : "POST"; 
      const res = await fetch(`/api/posts/${comment.post_id}/dislike`, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ userId: parseInt(userId) }) }); 
      if (res.ok) {
        const wasDisliked = parentPost.isDisliked;
        const updates: Partial<ParentPost> = { isDisliked: !wasDisliked, dislikes_count: wasDisliked ? parentPost.dislikes_count - 1 : parentPost.dislikes_count + 1 };
        if (!wasDisliked && parentPost.isLiked) { updates.isLiked = false; updates.likes_count = Math.max(0, parentPost.likes_count - 1); }
        setParentPost({ ...parentPost, ...updates });
      }
    } catch { /* ignore */ }
  };

  const handleParentRetweet = async () => {
    const userId = localStorage.getItem("userId");
    if (!userId || !parentPost || !comment) return;
    try { const method = parentPost.isRetweeted ? "DELETE" : "POST"; const res = await fetch(`/api/posts/${comment.post_id}/retweet`, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ userId: parseInt(userId) }) }); if (res.ok) setParentPost({ ...parentPost, isRetweeted: !parentPost.isRetweeted, retweets_count: parentPost.isRetweeted ? parentPost.retweets_count - 1 : parentPost.retweets_count + 1 }); } catch { /* ignore */ }
  };

  const handleParentBookmark = async () => {
    const userId = localStorage.getItem("userId");
    if (!userId || !parentPost || !comment) return;
    try { const method = parentPost.isBookmarked ? "DELETE" : "POST"; const res = await fetch(`/api/posts/${comment.post_id}/bookmark`, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ userId: parseInt(userId) }) }); if (res.ok) setParentPost({ ...parentPost, isBookmarked: !parentPost.isBookmarked }); } catch { /* ignore */ }
  };

  const handleBookmark = async () => {
    const userId = localStorage.getItem("userId");
    if (!userId || !comment) return;
    try { const method = comment.isBookmarked ? "DELETE" : "POST"; const res = await fetch(`/api/comments/${comment.id}/bookmark`, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ userId: parseInt(userId) }) }); if (res.ok) setComment({ ...comment, isBookmarked: !comment.isBookmarked }); } catch { /* ignore */ }
  };

  const handleSubmitReply = async () => {
    const userId = localStorage.getItem("userId");
    if (!userId || !replyText.trim() || !comment) return;
    setIsSubmittingReply(true);
    try { const res = await fetch(`/api/comments/${id}/replies`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ userId: parseInt(userId), content: replyText.trim() }) }); if (res.ok) { const newReply = await res.json(); setReplies((prev) => [...prev, newReply]); setReplyText(""); } } catch { /* ignore */ } finally { setIsSubmittingReply(false); }
  };

  if (loading) return <LoadingState />;
  if (!comment) return <NotFoundState message="返信が見つかりません" />;

  return (
    <div className="container mx-auto flex min-h-screen max-w-7xl">
      <Sidebar />
      <main className="flex-1 min-w-0 border-r border-border min-h-screen">
        <PageHeader title="返信" />
        {parentPost && <ParentPostSection parentPost={parentPost} postId={comment.post_id} onLike={handleParentLike} onDislike={handleParentDislike} onRetweet={handleParentRetweet} onBookmark={handleParentBookmark} />}
        <div className="px-4 py-3">
          <CommentHeader comment={comment} showConnector={!!parentPost} />
          <p className="text-[17px] text-foreground whitespace-pre-wrap leading-relaxed mb-4">{comment.content}</p>
          <div className="flex items-center gap-1 text-muted-foreground text-[15px] mb-3 pb-3"><span>{formatDate(comment.created_at)}</span><span>·</span><span className="font-bold text-foreground">{formatCount(comment.views_count || 0)}</span><span>件の表示</span></div>
          <CommentActions comment={comment} showRetweetMenu={showRetweetMenu} setShowRetweetMenu={setShowRetweetMenu} showShareMenu={showShareMenu} setShowShareMenu={setShowShareMenu} onLike={handleLike} onDislike={handleDislike} onRetweet={handleRetweet} onBookmark={handleBookmark} />
          <ReplyInput avatarUrl={currentUserAvatar} value={replyText} onChange={setReplyText} onSubmit={handleSubmitReply} isSubmitting={isSubmittingReply} />
          {replies.length > 0 && <div>{replies.map((reply) => <ReplyItem key={reply.id} reply={reply} />)}</div>}
        </div>
      </main>
      <RightSidebar />
    </div>
  );
}
