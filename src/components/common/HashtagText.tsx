"use client";

import { useRouter } from "next/navigation";

interface HashtagTextProps {
  content: string;
  className?: string;
}

export function HashtagText({ content, className = "" }: HashtagTextProps) {
  const router = useRouter();
  
  // ハッシュタグとメンションの両方にマッチ
  const combinedRegex = /(#[\w\u3040-\u309F\u30A0-\u30FF\u4E00-\u9FAF]+|@[\w]+)/g;
  const parts = content.split(combinedRegex);

  const handleClick = (text: string) => {
    if (text.startsWith("#")) {
      const tagName = text.slice(1);
      router.push(`/hashtag/${encodeURIComponent(tagName)}`);
    } else if (text.startsWith("@")) {
      const username = text.slice(1);
      router.push(`/${username}`);
    }
  };

  return (
    <span className={className}>
      {parts.map((part, index) => {
        if (part.match(combinedRegex)) {
          return (
            <span
              key={index}
              className="text-[#1d9bf0] hover:underline cursor-pointer"
              onClick={(e) => {
                e.stopPropagation();
                handleClick(part);
              }}
            >
              {part}
            </span>
          );
        }
        return part;
      })}
    </span>
  );
}
