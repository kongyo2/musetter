"use client";

import { useEffect, useRef } from "react";
import { Link2, Upload, Mail, FolderPlus } from "lucide-react";

interface ShareMenuProps {
  isOpen: boolean;
  onClose: () => void;
  postId: number;
  postContent: string;
  position?: "top" | "bottom";
}

export function ShareMenu({ isOpen, onClose, postId, postContent, position = "bottom" }: ShareMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null);

  const siteUrl = typeof window !== "undefined" ? window.location.origin : "https://sikotter.com";
  const postUrl = `${siteUrl}/post/${postId}`;
  
  // 共有用のテキスト（最初の50文字 + ...）
  const shareText = postContent.length > 50 
    ? `${postContent.slice(0, 50)}...` 
    : postContent;

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        onClose();
      }
    };

    if (isOpen) {
      document.addEventListener("mousedown", handleClickOutside);
    }

    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(postUrl);
      alert("リンクをコピーしました");
      onClose();
    } catch {
      alert("コピーに失敗しました");
    }
  };

  const handleShareOther = async () => {
    if (navigator.share) {
      try {
        await navigator.share({
          title: "Sikotterのポスト",
          text: shareText,
          url: postUrl,
        });
        onClose();
      } catch {
        // ユーザーがキャンセルした場合
      }
    } else {
      alert("この機能はお使いのブラウザでサポートされていません");
    }
  };

  const handleShareX = () => {
    const text = encodeURIComponent(`${shareText}\n${postUrl}`);
    window.open(`https://twitter.com/intent/tweet?text=${text}`, "_blank");
    onClose();
  };

  const handleShareBluesky = () => {
    const text = encodeURIComponent(`${shareText}\n${postUrl}`);
    window.open(`https://bsky.app/intent/compose?text=${text}`, "_blank");
    onClose();
  };

  const handleDM = () => {
    alert("ダイレクトメッセージで送信機能は準備中です");
    onClose();
  };

  const handleBookmarkFolder = () => {
    alert("ブックマークフォルダに追加機能は準備中です");
    onClose();
  };

  const positionClass = position === "top" 
    ? "bottom-full mb-1" 
    : "top-full mt-1";

  return (
    <div
      ref={menuRef}
      className={`absolute right-0 ${positionClass} rounded-xl shadow-[0_0_15px_rgba(0,0,0,0.2)] border border-border py-2 z-50 whitespace-nowrap min-w-[280px] dropdown-menu`}
    >
      <button
        type="button"
        onClick={handleCopyLink}
        className="flex items-center gap-3 w-full px-4 py-3 hover:bg-secondary/50 transition-colors text-foreground font-bold text-[15px]"
      >
        <Link2 className="h-5 w-5 flex-shrink-0" />
        リンクをコピー
      </button>
      <button
        type="button"
        onClick={handleShareOther}
        className="flex items-center gap-3 w-full px-4 py-3 hover:bg-secondary/50 transition-colors text-foreground font-bold text-[15px]"
      >
        <Upload className="h-5 w-5 flex-shrink-0" />
        その他の方法でポストを共有...
      </button>
      <button
        type="button"
        onClick={handleShareX}
        className="flex items-center gap-3 w-full px-4 py-3 hover:bg-secondary/50 transition-colors text-foreground font-bold text-[15px]"
      >
        <svg className="h-5 w-5 flex-shrink-0" viewBox="0 0 24 24" fill="currentColor">
          <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
        </svg>
        Xで共有
      </button>
      <button
        type="button"
        onClick={handleShareBluesky}
        className="flex items-center gap-3 w-full px-4 py-3 hover:bg-secondary/50 transition-colors text-foreground font-bold text-[15px]"
      >
        <svg className="h-5 w-5 flex-shrink-0" viewBox="0 0 600 530" fill="currentColor">
          <path d="m135.72 44.03c66.496 49.921 138.02 151.14 164.28 205.46 26.262-54.316 97.782-155.54 164.28-205.46 47.98-36.021 125.72-63.892 125.72 24.795 0 17.712-10.155 148.79-16.111 170.07-20.703 73.984-96.144 92.854-163.25 81.433 117.3 19.964 147.14 86.092 82.697 152.22-122.39 125.59-175.91-31.511-189.63-71.766-2.514-7.3797-3.6904-10.832-3.7077-7.8964-0.0174-2.9357-1.1937 0.51669-3.7077 7.8964-13.714 40.255-67.233 197.36-189.63 71.766-64.444-66.128-34.605-132.26 82.697-152.22-67.108 11.421-142.55-7.4491-163.25-81.433-5.9562-21.282-16.111-152.36-16.111-170.07 0-88.687 77.742-60.816 125.72-24.795z" />
        </svg>
        Blueskyで共有
      </button>
      <button
        type="button"
        onClick={handleDM}
        className="flex items-center gap-3 w-full px-4 py-3 hover:bg-secondary/50 transition-colors text-foreground font-bold text-[15px]"
      >
        <Mail className="h-5 w-5 flex-shrink-0" />
        ダイレクトメッセージで送信
      </button>
      <button
        type="button"
        onClick={handleBookmarkFolder}
        className="flex items-center gap-3 w-full px-4 py-3 hover:bg-secondary/50 transition-colors text-foreground font-bold text-[15px]"
      >
        <FolderPlus className="h-5 w-5 flex-shrink-0" />
        ブックマークフォルダに追加
      </button>
    </div>
  );
}
