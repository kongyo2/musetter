"use client";

import { useRouter } from "next/navigation";
import { formatDistanceToNow } from "date-fns";
import { ja } from "date-fns/locale";

interface Reply {
  id: number;
  content: string;
  created_at: string;
  user_id: number;
  username: string;
  display_name: string;
  avatar_url: string | null;
  likes_count: number;
}

interface ReplyItemProps {
  reply: Reply;
}

export function ReplyItem({ reply }: ReplyItemProps) {
  const router = useRouter();

  return (
    <article className="border-b border-border px-4 py-3 hover:bg-secondary/50 transition-colors">
      <div className="flex gap-3">
        <img
          src={reply.avatar_url || "/default-avatar.png"}
          alt={reply.display_name}
          className="h-10 w-10 rounded-full object-cover cursor-pointer"
          onClick={() => router.push(`/${reply.username}`)}
        />
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-1 flex-wrap">
            <span className="font-bold text-foreground hover:underline cursor-pointer truncate">
              {reply.display_name}
            </span>
            <span className="text-muted-foreground truncate">@{reply.username}</span>
            <span className="text-muted-foreground">·</span>
            <span className="text-muted-foreground whitespace-nowrap" suppressHydrationWarning>
              {formatDistanceToNow(new Date(reply.created_at), { locale: ja })}
            </span>
          </div>
          <p className="mt-0.5 text-[15px] text-foreground whitespace-pre-wrap">
            {reply.content}
          </p>
        </div>
      </div>
    </article>
  );
}
