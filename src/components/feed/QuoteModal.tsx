"use client";

import { useState, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { X, Image, Smile, ChevronDown, Globe, Bold, Italic, BadgeCheck, BellOff } from "lucide-react";
import data from "@emoji-mart/data";
import Picker from "@emoji-mart/react";
import { formatDistanceToNow } from "date-fns";
import { ja } from "date-fns/locale";
import { useAuth } from "@/lib/context/AuthContext";

interface QuotePost {
  id: number;
  username: string;
  handle: string;
  content: string;
  avatarUrl?: string;
  verified?: boolean;
  timestamp: Date;
}

interface QuoteModalProps {
  isOpen: boolean;
  onClose: () => void;
  onPostCreated?: () => void;
  quotePost: QuotePost;
}

export function QuoteModal({ isOpen, onClose, onPostCreated, quotePost }: QuoteModalProps) {
  const { user, getAuthHeaders } = useAuth();
  const [content, setContent] = useState("");
  const [isPosting, setIsPosting] = useState(false);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [mediaFile, setMediaFile] = useState<File | null>(null);
  const [mediaPreview, setMediaPreview] = useState<string | null>(null);
  const [mediaType, setMediaType] = useState<"image" | "video" | "audio" | "gif" | null>(null);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [silentQuote, setSilentQuote] = useState(false);
  const [theme, setTheme] = useState("light");
  const [mounted, setMounted] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const editorRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    const fetchAvatar = async () => {
      const userId = localStorage.getItem("userId");
      if (userId) {
        try {
          const res = await fetch(`/api/users/${userId}`);
          if (res.ok) {
            const user = await res.json();
            setAvatarUrl(user.avatar_url);
          }
        } catch (e) {
          console.error("Failed to fetch user:", e);
        }
      }
    };
    if (isOpen) {
      fetchAvatar();
      const currentTheme = document.documentElement.getAttribute("data-theme") || "light";
      setTheme(currentTheme);
      setTimeout(() => editorRef.current?.focus(), 100);
    }
  }, [isOpen]);

  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "";
    }
    return () => {
      document.body.style.overflow = "";
    };
  }, [isOpen]);

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const type = file.type;
    let detectedType: "image" | "video" | "audio" | "gif" | null = null;

    if (type === "image/gif") {
      detectedType = "gif";
    } else if (type.startsWith("image/")) {
      detectedType = "image";
    } else if (type.startsWith("video/")) {
      detectedType = "video";
    } else if (type.startsWith("audio/")) {
      detectedType = "audio";
    }

    if (detectedType) {
      setMediaFile(file);
      setMediaType(detectedType);
      const reader = new FileReader();
      reader.onload = () => setMediaPreview(reader.result as string);
      reader.readAsDataURL(file);
    }
    e.target.value = "";
  };

  const removeMedia = () => {
    setMediaFile(null);
    setMediaPreview(null);
    setMediaType(null);
  };

  const onEmojiSelect = (emoji: { native: string }) => {
    const editor = editorRef.current;
    if (editor) {
      editor.focus();
      document.execCommand("insertText", false, emoji.native);
      setContent(editor.innerText);
    }
  };

  const applyFormat = (command: "bold" | "italic") => {
    document.execCommand(command, false);
    editorRef.current?.focus();
  };

  const handleEditorInput = () => {
    if (editorRef.current) {
      setContent(editorRef.current.innerText);
    }
  };

  const resetForm = () => {
    setContent("");
    if (editorRef.current) {
      editorRef.current.innerHTML = "";
    }
    removeMedia();
    setShowEmojiPicker(false);
    setSilentQuote(false);
  };

  const handlePost = async () => {
    if (isPosting) return;

    setIsPosting(true);
    try {
      if (!user) {
        alert("ログインしてください");
        window.location.href = "/";
        return;
      }

      const authHeaders = getAuthHeaders();
      let imageUrl = null;

      if (mediaFile) {
        const formData = new FormData();
        formData.append("file", mediaFile);
        formData.append("type", "post");

        const uploadRes = await fetch("/api/upload", {
          method: "POST",
          body: formData,
          headers: authHeaders,
        });

        if (uploadRes.ok) {
          const uploadData = await uploadRes.json();
          imageUrl = uploadData.url;
        }
      }

      const postData = {
        content: content.trim(),
        imageUrl,
        quotePostId: quotePost.id,
        silentQuote,
      };

      const response = await fetch("/api/posts", {
        method: "POST",
        headers: { 
          "Content-Type": "application/json",
          ...authHeaders,
        },
        body: JSON.stringify(postData),
      });

      if (response.ok) {
        resetForm();
        onPostCreated?.();
        onClose();
      } else {
        const error = await response.json();
        alert(`投稿に失敗しました: ${error.message || error.error}`);
      }
    } catch (error) {
      console.error("Failed to post:", error);
    } finally {
      setIsPosting(false);
    }
  };

  if (!isOpen || !mounted) return null;

  const emojiTheme = theme === "light" ? "light" : "dark";

  const modalContent = (
    <div className="fixed inset-0 z-[9999] flex items-start justify-center pt-12">
      <div className="absolute inset-0 bg-black/40" onClick={onClose} />
      
      <div className="relative w-full max-w-[600px] rounded-2xl shadow-xl border border-border dropdown-menu">
        {/* ヘッダー */}
        <div className="flex items-center justify-between px-4 py-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-2 hover:bg-secondary transition-colors"
            aria-label="閉じる"
          >
            <X className="h-5 w-5 text-foreground" />
          </button>
          <button type="button" className="text-primary font-bold hover:underline">
            下書き
          </button>
        </div>

        {/* コンテンツ */}
        <div className="px-4 pb-2">
          <div className="flex gap-3">
            <img
              src={avatarUrl || "/default-avatar.png"}
              alt="アバター"
              className="h-10 w-10 flex-shrink-0 rounded-full object-cover"
            />
            <div className="flex-1">
              <button
                type="button"
                className="mb-2 flex items-center gap-1 rounded-full border border-primary px-3 py-0.5 text-sm text-primary hover:bg-primary/10"
              >
                全員
                <ChevronDown className="h-4 w-4" />
              </button>

              <div
                ref={editorRef}
                contentEditable
                onInput={handleEditorInput}
                className="w-full min-h-[80px] bg-transparent text-xl text-foreground outline-none empty:before:content-[attr(data-placeholder)] empty:before:text-muted-foreground"
                data-placeholder="コメントを追加"
              />

              {mediaPreview && (
                <div className={`relative mt-2 ${mediaType === "audio" ? "w-full" : "inline-block"}`}>
                  {mediaType === "image" || mediaType === "gif" ? (
                    <img src={mediaPreview} alt="プレビュー" className="max-h-60 rounded-xl" />
                  ) : mediaType === "video" ? (
                    <video src={mediaPreview} controls className="max-h-60 rounded-xl" />
                  ) : mediaType === "audio" ? (
                    <div className="rounded-xl border border-border p-4 bg-secondary">
                      <audio src={mediaPreview} controls className="w-full" />
                    </div>
                  ) : null}
                  <button
                    type="button"
                    onClick={removeMedia}
                    className="absolute top-2 right-2 rounded-full bg-black/70 p-1 text-white hover:bg-black/90"
                    aria-label="メディアを削除"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              )}

              {/* 引用元の投稿 */}
              <div className="mt-3 rounded-2xl border border-border p-3">
                <div className="flex items-center gap-2">
                  <img
                    src={quotePost.avatarUrl || "/default-avatar.png"}
                    alt={quotePost.username}
                    className="h-5 w-5 rounded-full object-cover"
                  />
                  <span className="font-bold text-sm text-foreground">{quotePost.username}</span>
                  {quotePost.verified && (
                    <BadgeCheck className="h-4 w-4 text-[#1d9bf0] fill-[#1d9bf0]" />
                  )}
                  <span className="text-sm text-muted-foreground">@{quotePost.handle}</span>
                  <span className="text-sm text-muted-foreground">·</span>
                  <span className="text-sm text-muted-foreground" suppressHydrationWarning>
                    {formatDistanceToNow(quotePost.timestamp, { locale: ja })}
                  </span>
                </div>
                <p className="mt-1 text-sm text-foreground whitespace-pre-wrap line-clamp-3">
                  {quotePost.content}
                </p>
              </div>

              {showEmojiPicker && (
                <div className="mt-2">
                  <Picker
                    data={data}
                    onEmojiSelect={onEmojiSelect}
                    locale="ja"
                    theme={emojiTheme}
                  />
                </div>
              )}

              <div className="mt-3 flex items-center justify-between">
                <button
                  type="button"
                  className="flex items-center gap-2 text-primary text-sm hover:underline"
                >
                  <Globe className="h-4 w-4" />
                  全員が返信できます
                </button>
                <button
                  type="button"
                  onClick={() => setSilentQuote(!silentQuote)}
                  className={`flex items-center gap-2 text-sm px-3 py-1.5 rounded-full transition-colors ${
                    silentQuote 
                      ? "bg-primary text-white" 
                      : "text-muted-foreground hover:bg-secondary"
                  }`}
                  title="通知なしで引用すると、元の投稿者に通知が届きません"
                >
                  <BellOff className="h-4 w-4" />
                  通知なし
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* フッター */}
        <div className="border-t border-border px-4 py-3">
          <div className="flex items-center justify-between">
            <div className="flex gap-1 text-primary">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*,video/*,audio/*,.gif"
                onChange={handleFileSelect}
                className="hidden"
                aria-label="メディアファイルを選択"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="rounded-full p-2 hover:bg-primary/10 transition-colors"
                aria-label="メディアを追加"
              >
                <Image className="h-5 w-5" />
              </button>
              <button
                type="button"
                onClick={() => setShowEmojiPicker(!showEmojiPicker)}
                className={`rounded-full p-2 hover:bg-primary/10 transition-colors ${showEmojiPicker ? "bg-primary/10" : ""}`}
                aria-label="絵文字を追加"
              >
                <Smile className="h-5 w-5" />
              </button>
              <button
                type="button"
                onClick={() => applyFormat("bold")}
                className="rounded-full p-2 hover:bg-primary/10 transition-colors"
                aria-label="太字"
              >
                <Bold className="h-5 w-5" />
              </button>
              <button
                type="button"
                onClick={() => applyFormat("italic")}
                className="rounded-full p-2 hover:bg-primary/10 transition-colors"
                aria-label="斜体"
              >
                <Italic className="h-5 w-5" />
              </button>
            </div>
            <button
              type="button"
              onClick={handlePost}
              disabled={isPosting}
              className="post-button rounded-full px-4 py-1.5 font-bold disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isPosting ? "投稿中..." : "ポストする"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );

  return createPortal(modalContent, document.body);
}
