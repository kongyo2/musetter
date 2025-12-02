"use client";

import { useState, useRef, useEffect } from "react";
import { useRouter } from "next/navigation";
import { BadgeCheck, Pin, Repeat2 } from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import { ja } from "date-fns/locale";
import { QuoteModal } from "../QuoteModal";
import { HashtagText, QuotedPostCard, PollDisplay, MediaDisplay, LinkCard } from "@/components/common";
import { ActionButtons } from "@/components/common/ActionButtons";
import { usePostActions } from "@/lib/hooks";
import { getProxiedImageUrl } from "@/lib/utils/imageProxy";
import { MoreMenu } from "./MoreMenu";
import { AnalyticsModal, EmbedModal, EditModal } from "./Modals";

interface PollOption { id: number; option_text: string; votes_count: number; }
interface Poll { id: number; post_id: number; duration_minutes: number; ends_at: string; options: PollOption[]; total_votes: number; has_voted: boolean; user_vote_option_id?: number; }
interface QuotedPost { id: number; username: string; display_name: string; avatar_url: string | null; content: string; created_at: string; }

interface PostProps {
  id: number;
  username: string;
  handle: string;
  content: string;
  imageUrl?: string;
  poll?: Poll | null;
  quotedPost?: QuotedPost | null;
  timestamp: Date;
  likes: number;
  dislikes?: number;
  retweets: number;
  replies: number;
  views?: number;
  avatarUrl?: string;
  verified?: boolean;
  isLiked?: boolean;
  isDisliked?: boolean;
  isRetweeted?: boolean;
  isBookmarked?: boolean;
  isPinned?: boolean;
  showConnector?: boolean;
  showTopConnector?: boolean;
  hideBorder?: boolean;
  userId?: number;
  repostedByDisplayName?: string;
  onBookmarkChange?: () => void;
  onPollVote?: () => void;
  onQuoteCreated?: () => void;
  onDelete?: () => void;
}

export function PostCard({
  id, username, handle, content, imageUrl, poll: initialPoll, quotedPost, timestamp,
  likes: initialLikes, dislikes: initialDislikes = 0, retweets: initialRetweets, replies, views = 0, avatarUrl,
  verified = false, isLiked: initialIsLiked = false, isDisliked: initialIsDisliked = false,
  isRetweeted: initialIsRetweeted = false,
  isBookmarked: initialIsBookmarked = false, isPinned = false, showConnector = false,
  showTopConnector = false, hideBorder = false, userId: postUserId,
  repostedByDisplayName,
  onBookmarkChange, onPollVote, onQuoteCreated, onDelete,
}: PostProps) {
  const router = useRouter();
  const [showMoreMenu, setShowMoreMenu] = useState(false);
  const [showQuoteModal, setShowQuoteModal] = useState(false);
  const [poll, setPoll] = useState<Poll | null>(initialPoll || null);
  const [isVoting, setIsVoting] = useState(false);
  const [showReplySettingMenu, setShowReplySettingMenu] = useState(false);
  const [showAnalyticsModal, setShowAnalyticsModal] = useState(false);
  const [showEmbedModal, setShowEmbedModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [isDeleted, setIsDeleted] = useState(false);
  const moreMenuRef = useRef<HTMLDivElement>(null);

  const { isLiked, isDisliked, isRetweeted, isBookmarked, likesCount, dislikesCount, retweetsCount, handleLike, handleDislike, handleRetweet, handleBookmark } = usePostActions({
    postId: id, initialLiked: initialIsLiked, initialDisliked: initialIsDisliked, initialRetweeted: initialIsRetweeted, initialBookmarked: initialIsBookmarked,
    initialLikesCount: initialLikes, initialDislikesCount: initialDislikes, initialRetweetsCount: initialRetweets, onBookmarkChange,
  });

  const currentUserId = typeof window !== "undefined" ? localStorage.getItem("userId") : null;
  const isOwnPost = currentUserId && postUserId && parseInt(currentUserId) === postUserId;

  const handleVote = async (optionId: number) => {
    if (isVoting || !poll || poll.has_voted) return;
    const userId = localStorage.getItem("userId");
    if (!userId) { alert("ログインしてください"); return; }

    setIsVoting(true);
    try {
      const response = await fetch(`/api/posts/${id}/poll`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ userId: parseInt(userId), optionId }) });
      if (response.ok) {
        setPoll({ ...poll, has_voted: true, user_vote_option_id: optionId, total_votes: poll.total_votes + 1, options: poll.options.map((opt) => opt.id === optionId ? { ...opt, votes_count: opt.votes_count + 1 } : opt) });
        onPollVote?.();
      } else { const data = await response.json(); alert(data.error || "投票に失敗しました"); }
    } catch { alert("投票に失敗しました"); } finally { setIsVoting(false); }
  };

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (moreMenuRef.current && !moreMenuRef.current.contains(event.target as Node)) { setShowMoreMenu(false); setShowReplySettingMenu(false); }
    };
    if (showMoreMenu) document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [showMoreMenu]);

  const handleDelete = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!confirm("このポストを削除しますか？")) return;
    const userId = localStorage.getItem("userId");
    if (!userId) return;
    try {
      // 認証ヘッダーを取得
      const csrfToken = document.cookie.split("; ").find((row) => row.startsWith("csrfToken="))?.split("=")[1];
      const accessToken = localStorage.getItem("accessToken");
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (accessToken) headers["Authorization"] = `Bearer ${accessToken}`;
      if (csrfToken) headers["X-CSRF-Token"] = csrfToken;
      
      const res = await fetch(`/api/posts/${id}`, { method: "DELETE", headers, body: JSON.stringify({ userId: parseInt(userId) }) });
      if (res.ok) { setIsDeleted(true); onDelete?.(); } else { alert("削除に失敗しました"); }
    } catch { alert("削除に失敗しました"); }
    setShowMoreMenu(false);
  };

  const handlePin = async (e: React.MouseEvent) => {
    e.stopPropagation();
    const userId = localStorage.getItem("userId");
    if (!userId) return;
    try {
      const csrfToken = document.cookie.split("; ").find((row) => row.startsWith("csrfToken="))?.split("=")[1];
      const accessToken = localStorage.getItem("accessToken");
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (accessToken) headers["Authorization"] = `Bearer ${accessToken}`;
      if (csrfToken) headers["X-CSRF-Token"] = csrfToken;
      
      const res = await fetch(`/api/posts/${id}/pin`, { method: "POST", headers, body: JSON.stringify({ userId: parseInt(userId) }) });
      if (res.ok) alert("プロフィールに固定しました"); else alert("固定に失敗しました");
    } catch { /* ignore */ }
    setShowMoreMenu(false);
  };

  const handleReplySetting = async (setting: string) => {
    const userId = localStorage.getItem("userId");
    if (!userId) return;
    try {
      const csrfToken = document.cookie.split("; ").find((row) => row.startsWith("csrfToken="))?.split("=")[1];
      const accessToken = localStorage.getItem("accessToken");
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (accessToken) headers["Authorization"] = `Bearer ${accessToken}`;
      if (csrfToken) headers["X-CSRF-Token"] = csrfToken;
      
      await fetch(`/api/posts/${id}/reply-setting`, { method: "PATCH", headers, body: JSON.stringify({ userId: parseInt(userId), replySetting: setting }) });
    } catch { /* ignore */ }
    setShowReplySettingMenu(false);
    setShowMoreMenu(false);
  };

  const handleSaveEdit = async (newContent: string) => {
    const userId = localStorage.getItem("userId");
    if (!userId || !newContent.trim()) return;
    try {
      const csrfToken = document.cookie.split("; ").find((row) => row.startsWith("csrfToken="))?.split("=")[1];
      const accessToken = localStorage.getItem("accessToken");
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (accessToken) headers["Authorization"] = `Bearer ${accessToken}`;
      if (csrfToken) headers["X-CSRF-Token"] = csrfToken;
      
      const res = await fetch(`/api/posts/${id}`, { method: "PUT", headers, body: JSON.stringify({ userId: parseInt(userId), content: newContent.trim() }) });
      if (res.ok) { setShowEditModal(false); window.location.reload(); } else { const data = await res.json(); alert(data.error || "編集に失敗しました"); }
    } catch { alert("編集に失敗しました"); }
  };

  const canEdit = () => (Date.now() - timestamp.getTime()) / (1000 * 60) <= 30;

  if (isDeleted) return null;

  return (
    <article className={`cursor-pointer px-4 py-3 hover:bg-secondary/50 transition-colors ${hideBorder ? "" : "border-b border-border"}`} onClick={() => router.push(`/post/${id}`)}>
      {repostedByDisplayName && <div className="flex items-center gap-2 mb-1 ml-6"><Repeat2 className="h-3 w-3 text-muted-foreground" /><span className="text-xs text-muted-foreground font-bold">{repostedByDisplayName}さんがリポストしました</span></div>}
      {isPinned && !repostedByDisplayName && <div className="flex items-center gap-3 mb-1 ml-6"><Pin className="h-3 w-3 text-muted-foreground fill-muted-foreground" /><span className="text-xs text-muted-foreground font-bold">固定</span></div>}
      <div className="flex gap-3">
        <div className="relative flex flex-col items-center flex-shrink-0">
          {showTopConnector && <div className="absolute w-0.5 bg-muted-foreground/30 -top-3 h-3 left-1/2 -translate-x-1/2" />}
          <img 
            src={getProxiedImageUrl(avatarUrl)} 
            alt={username} 
            className="h-10 w-10 rounded-full object-cover"
            onError={(e) => { e.currentTarget.src = '/default-avatar.png'; }}
          />
          {showConnector && <div className="w-0.5 bg-muted-foreground/30 flex-1 min-h-[calc(100%-40px)] mt-1" />}
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-start justify-between">
            <div className="flex items-center gap-1 flex-wrap">
              <span className="font-bold text-foreground hover:underline truncate">{username}</span>
              {verified && <BadgeCheck className="h-[18px] w-[18px] text-[#1d9bf0] fill-[#1d9bf0]" />}
              <span className="text-muted-foreground truncate">@{handle}</span>
              <span className="text-muted-foreground">·</span>
              <span className="text-muted-foreground hover:underline whitespace-nowrap" suppressHydrationWarning>{formatDistanceToNow(timestamp, { locale: ja, addSuffix: true })}</span>
            </div>
            <MoreMenu ref={moreMenuRef} isOpen={showMoreMenu} postId={id} onToggle={(e) => { e.stopPropagation(); setShowMoreMenu(!showMoreMenu); }} isOwnPost={!!isOwnPost} canEdit={canEdit()} showReplySettingMenu={showReplySettingMenu} setShowReplySettingMenu={setShowReplySettingMenu} onDelete={handleDelete} onPin={handlePin} onEdit={(e) => { e.stopPropagation(); setShowEditModal(true); setShowMoreMenu(false); }} onAddToList={(e) => { e.stopPropagation(); router.push(`/lists?addUser=${handle}`); setShowMoreMenu(false); }} onReplySetting={handleReplySetting} onShowEngagement={(e) => { e.stopPropagation(); router.push(`/post/${id}/quotes`); setShowMoreMenu(false); }} onEmbed={(e) => { e.stopPropagation(); setShowEmbedModal(true); setShowMoreMenu(false); }} onShowAnalytics={(e) => { e.stopPropagation(); setShowAnalyticsModal(true); setShowMoreMenu(false); }} />
          </div>
          <PostContent content={content} />
          {/* URLからリンクカードを表示（画像がない場合のみ） */}
          {!imageUrl && !quotedPost && (() => {
            const urlMatch = content.match(/(https?:\/\/[^\s<>"{}|\\^`\[\]]+)/);
            return urlMatch ? <LinkCard url={urlMatch[1]} /> : null;
          })()}
          {poll && <div className="mt-3"><PollDisplay poll={poll} onVote={handleVote} isVoting={isVoting} /></div>}
          {imageUrl && <div className="mt-3"><MediaDisplay url={imageUrl} /></div>}
          {quotedPost && <div className="mt-3"><QuotedPostCard quotedPost={quotedPost} /></div>}
          <ActionButtons postId={id} content={content} repliesCount={replies} retweetsCount={retweetsCount} likesCount={likesCount} dislikesCount={dislikesCount} viewsCount={views} isLiked={isLiked} isDisliked={isDisliked} isRetweeted={isRetweeted} isBookmarked={isBookmarked} onLike={handleLike} onDislike={handleDislike} onRetweet={handleRetweet} onBookmark={handleBookmark} onQuote={() => setShowQuoteModal(true)} postAuthorName={username} />
        </div>
      </div>
      <QuoteModal isOpen={showQuoteModal} onClose={() => setShowQuoteModal(false)} onPostCreated={() => { setShowQuoteModal(false); onQuoteCreated?.(); }} quotePost={{ id, username, handle, content, avatarUrl, verified, timestamp }} />
      {showAnalyticsModal && <AnalyticsModal postId={id} onClose={() => setShowAnalyticsModal(false)} />}
      {showEmbedModal && <EmbedModal postId={id} content={content} onClose={() => setShowEmbedModal(false)} />}
      {showEditModal && <EditModal content={content} onClose={() => setShowEditModal(false)} onSave={handleSaveEdit} />}
    </article>
  );
}


// 長い投稿を省略表示するコンポーネント
const MAX_CONTENT_LENGTH = 280;
const MAX_LINES = 6;

function PostContent({ content }: { content: string }) {
  const [isExpanded, setIsExpanded] = useState(false);
  
  const lines = content.split('\n');
  const isLongContent = content.length > MAX_CONTENT_LENGTH || lines.length > MAX_LINES;
  
  if (!isLongContent || isExpanded) {
    return (
      <p className="mt-0.5 text-[15px] text-foreground whitespace-pre-wrap leading-normal break-words">
        <HashtagText content={content} />
      </p>
    );
  }
  
  // 省略表示
  let truncatedContent = content;
  if (lines.length > MAX_LINES) {
    truncatedContent = lines.slice(0, MAX_LINES).join('\n');
  }
  if (truncatedContent.length > MAX_CONTENT_LENGTH) {
    truncatedContent = truncatedContent.slice(0, MAX_CONTENT_LENGTH);
  }
  
  return (
    <div className="mt-0.5">
      <p className="text-[15px] text-foreground whitespace-pre-wrap leading-normal break-words">
        <HashtagText content={truncatedContent} />
        <span className="text-muted-foreground">...</span>
      </p>
      <button
        type="button"
        onClick={(e) => { e.stopPropagation(); setIsExpanded(true); }}
        className="text-primary text-sm hover:underline mt-1"
      >
        もっと見る
      </button>
    </div>
  );
}
