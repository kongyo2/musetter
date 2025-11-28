"use client";

import { MessageCircle, ThumbsUp, ThumbsDown, Bookmark, Upload, Repeat2, Pencil } from "lucide-react";
import { ShareMenu } from "@/components/feed/ShareMenu";

interface Comment {
  id: number;
  content: string;
  likes_count: number;
  dislikes_count: number;
  retweets_count: number;
  isLiked?: boolean;
  isDisliked?: boolean;
  isRetweeted?: boolean;
  isBookmarked?: boolean;
}

interface CommentActionsProps {
  comment: Comment;
  showRetweetMenu: boolean;
  setShowRetweetMenu: (v: boolean) => void;
  showShareMenu: boolean;
  setShowShareMenu: (v: boolean) => void;
  onLike: () => void;
  onDislike: () => void;
  onRetweet: () => void;
  onBookmark: () => void;
}

export function CommentActions({ comment, showRetweetMenu, setShowRetweetMenu, showShareMenu, setShowShareMenu, onLike, onDislike, onRetweet, onBookmark }: CommentActionsProps) {
  return (
    <div className="flex items-center justify-around py-2 border-y border-border">
      <button type="button" className="group flex items-center gap-2 text-muted-foreground hover:text-primary transition-colors p-2" aria-label="返信"><MessageCircle className="h-[22px] w-[22px]" /></button>
      <div className="relative">
        <button type="button" onClick={() => setShowRetweetMenu(!showRetweetMenu)} className={`group flex items-center gap-2 transition-colors p-2 ${comment.isRetweeted ? "text-green-500" : "text-muted-foreground hover:text-green-500"}`} aria-label="リツイート">
          <Repeat2 className="h-[22px] w-[22px]" />{comment.retweets_count > 0 && <span className="text-[13px]">{comment.retweets_count}</span>}
        </button>
        {showRetweetMenu && (
          <div className="absolute left-1/2 -translate-x-1/2 top-full mt-1 rounded-xl shadow-[0_0_15px_rgba(0,0,0,0.2)] border border-border py-2 z-50 whitespace-nowrap dropdown-menu">
            <button type="button" onClick={onRetweet} className="flex items-center gap-3 w-full px-4 py-3 hover:bg-secondary/50 transition-colors text-foreground font-bold text-[15px]"><Repeat2 className="h-5 w-5 flex-shrink-0" />{comment.isRetweeted ? "リポストを取り消す" : "リポスト"}</button>
            <button type="button" onClick={() => setShowRetweetMenu(false)} className="flex items-center gap-3 w-full px-4 py-3 hover:bg-secondary/50 transition-colors text-foreground font-bold text-[15px]"><Pencil className="h-5 w-5 flex-shrink-0" />引用</button>
          </div>
        )}
      </div>
      <button type="button" onClick={onLike} className={`group flex items-center gap-2 transition-colors p-2 ${comment.isLiked ? "text-blue-500" : "text-muted-foreground hover:text-blue-500"}`} aria-label="いいね">
        <ThumbsUp className={`h-[22px] w-[22px] ${comment.isLiked ? "fill-blue-500" : ""}`} />{comment.likes_count > 0 && <span className="text-[13px]">{comment.likes_count}</span>}
      </button>
      <button type="button" onClick={onDislike} className={`group flex items-center gap-2 transition-colors p-2 ${comment.isDisliked ? "text-red-500" : "text-muted-foreground hover:text-red-500"}`} aria-label="タタナイ">
        <ThumbsDown className={`h-[22px] w-[22px] ${comment.isDisliked ? "fill-red-500" : ""}`} />{comment.dislikes_count > 0 && <span className="text-[13px]">{comment.dislikes_count}</span>}
      </button>
      <button type="button" onClick={onBookmark} className={`group flex items-center gap-2 transition-colors p-2 ${comment.isBookmarked ? "text-[#1d9bf0]" : "text-muted-foreground hover:text-primary"}`} aria-label="ブックマーク">
        <Bookmark className={`h-[22px] w-[22px] ${comment.isBookmarked ? "fill-[#1d9bf0] stroke-[#1d9bf0]" : ""}`} />
      </button>
      <div className="relative">
        <button type="button" onClick={() => setShowShareMenu(!showShareMenu)} className="group flex items-center gap-2 text-muted-foreground hover:text-primary transition-colors p-2" aria-label="共有"><Upload className="h-[22px] w-[22px]" /></button>
        <ShareMenu isOpen={showShareMenu} onClose={() => setShowShareMenu(false)} postId={comment.id} postContent={comment.content} position="top" />
      </div>
    </div>
  );
}
