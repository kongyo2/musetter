"use client";

import { useRouter } from "next/navigation";
import { MoreHorizontal } from "lucide-react";

interface Comment {
  username: string;
  display_name: string;
  avatar_url: string | null;
}

interface CommentHeaderProps {
  comment: Comment;
  showConnector?: boolean;
}

export function CommentHeader({ comment, showConnector = false }: CommentHeaderProps) {
  const router = useRouter();

  return (
    <div className="flex items-start justify-between mb-3">
      <div className="flex gap-3">
        <div className="flex flex-col items-center">
          {showConnector && <div className="w-0.5 h-3 bg-muted-foreground/30 -mt-3" />}
          <img src={comment.avatar_url || "/default-avatar.png"} alt={comment.display_name} className="h-10 w-10 rounded-full object-cover cursor-pointer" onClick={() => router.push(`/${comment.username}`)} />
        </div>
        <div className={showConnector ? "pt-0" : ""}>
          <span className="font-bold text-foreground hover:underline cursor-pointer" onClick={() => router.push(`/${comment.username}`)}>{comment.display_name}</span>
          <p className="text-muted-foreground text-sm">@{comment.username}</p>
        </div>
      </div>
      <button type="button" className="rounded-full p-2 hover:bg-secondary transition-colors text-muted-foreground" aria-label="その他"><MoreHorizontal className="h-5 w-5" /></button>
    </div>
  );
}
