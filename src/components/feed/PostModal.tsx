"use client";

import { useState, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { X, Image, Smile, List, ChevronDown, Globe } from "lucide-react";
import data from "@emoji-mart/data";
import Picker from "@emoji-mart/react";

interface PostModalProps {
  isOpen: boolean;
  onClose: () => void;
  onPostCreated?: () => void;
}

export function PostModal({ isOpen, onClose, onPostCreated }: PostModalProps) {
  const [content, setContent] = useState("");
  const [isPosting, setIsPosting] = useState(false);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [mediaFile, setMediaFile] = useState<File | null>(null);
  const [mediaPreview, setMediaPreview] = useState<string | null>(null);
  const [mediaType, setMediaType] = useState<"image" | "video" | "audio" | "gif" | null>(null);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [showPollCreator, setShowPollCreator] = useState(false);
  const [pollOptions, setPollOptions] = useState(["", ""]);
  const [pollDays, setPollDays] = useState(1);
  const [pollHours, setPollHours] = useState(0);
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
      // テーマを取得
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

  const isEmpty = content.trim().length === 0 && !mediaFile && !showPollCreator;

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
      const selection = window.getSelection();
      if (selection && selection.rangeCount > 0) {
        const range = selection.getRangeAt(0);
        range.deleteContents();
        const textNode = document.createTextNode(emoji.native);
        range.insertNode(textNode);
        range.setStartAfter(textNode);
        range.setEndAfter(textNode);
        selection.removeAllRanges();
        selection.addRange(range);
      } else {
        editor.innerText += emoji.native;
      }
      setContent(editor.innerText);
    }
  };

  const handleEditorInput = () => {
    if (editorRef.current) {
      setContent(editorRef.current.innerText);
    }
  };

  // プレーンテキストのみペースト（改行を保持）
  const handlePaste = (e: React.ClipboardEvent) => {
    e.preventDefault();
    const text = e.clipboardData.getData("text/plain");
    const selection = window.getSelection();
    if (selection && selection.rangeCount > 0) {
      const range = selection.getRangeAt(0);
      range.deleteContents();
      
      // 改行を<br>に変換して挿入
      const lines = text.split('\n');
      const fragment = document.createDocumentFragment();
      lines.forEach((line, index) => {
        fragment.appendChild(document.createTextNode(line));
        if (index < lines.length - 1) {
          fragment.appendChild(document.createElement('br'));
        }
      });
      range.insertNode(fragment);
      range.collapse(false);
      selection.removeAllRanges();
      selection.addRange(range);
    }
    if (editorRef.current) {
      // innerTextは<br>を改行として認識する
      setContent(editorRef.current.innerText);
    }
  };

  const addPollOption = () => {
    if (pollOptions.length < 4) {
      setPollOptions([...pollOptions, ""]);
    }
  };

  const removePollOption = (index: number) => {
    if (pollOptions.length > 2) {
      setPollOptions(pollOptions.filter((_, i) => i !== index));
    }
  };

  const updatePollOption = (index: number, value: string) => {
    const newOptions = [...pollOptions];
    newOptions[index] = value;
    setPollOptions(newOptions);
  };

  const resetForm = () => {
    setContent("");
    if (editorRef.current) {
      editorRef.current.innerHTML = "";
    }
    removeMedia();
    setShowPollCreator(false);
    setShowEmojiPicker(false);
    setPollOptions(["", ""]);
    setPollDays(1);
    setPollHours(0);
  };

  const handlePost = async () => {
    if (isEmpty || isPosting) return;

    setIsPosting(true);
    try {
      const userId = localStorage.getItem("userId");
      if (!userId) {
        alert("ログインしてください");
        window.location.href = "/";
        return;
      }

      // CSRFトークンとアクセストークンを確認
      let csrfToken = document.cookie
        .split("; ")
        .find((row) => row.startsWith("csrfToken="))
        ?.split("=")[1];
      
      let accessToken = localStorage.getItem("accessToken");
      
      // CSRFトークンまたはアクセストークンがない場合はリフレッシュを試みる
      if (!csrfToken || !accessToken) {
        try {
          const refreshRes = await fetch("/api/auth/refresh", {
            method: "POST",
            credentials: "include",
          });
          if (!refreshRes.ok) {
            alert("セッションが期限切れです。再ログインしてください。");
            window.location.href = "/";
            return;
          }
          const refreshData = await refreshRes.json();
          if (refreshData.accessToken) {
            localStorage.setItem("accessToken", refreshData.accessToken);
            accessToken = refreshData.accessToken;
          }
          csrfToken = document.cookie
            .split("; ")
            .find((row) => row.startsWith("csrfToken="))
            ?.split("=")[1];
        } catch {
          alert("セッションが期限切れです。再ログインしてください。");
          window.location.href = "/";
          return;
        }
      }

      // 認証ヘッダーを構築
      const authHeaders: Record<string, string> = {};
      if (accessToken) {
        authHeaders["Authorization"] = `Bearer ${accessToken}`;
      }
      if (csrfToken) {
        authHeaders["X-CSRF-Token"] = csrfToken;
      }
      
      if (!authHeaders["X-CSRF-Token"] || !authHeaders["Authorization"]) {
        alert("セッションが期限切れです。ページを再読み込みしてください。");
        return;
      }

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

      const postData: Record<string, unknown> = {
        content: content.trim(),
        imageUrl,
      };

      if (showPollCreator && pollOptions.filter((o) => o.trim()).length >= 2) {
        postData.poll = {
          options: pollOptions.filter((o) => o.trim()),
          duration: pollDays * 24 * 60 + pollHours * 60,
        };
      }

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
      {/* オーバーレイ */}
      <div 
        className="absolute inset-0 bg-black/40" 
        onClick={onClose} 
      />
      
      {/* モーダル本体 */}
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
          <button
            type="button"
            className="text-primary font-bold hover:underline"
          >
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
              {/* 公開範囲セレクター */}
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
                onPaste={handlePaste}
                className="w-full min-h-[120px] bg-transparent text-xl text-foreground outline-none empty:before:content-[attr(data-placeholder)] empty:before:text-muted-foreground"
                data-placeholder="いまどうしてる？"
              />

              {mediaPreview && (
                <div className={`relative mt-2 ${mediaType === "audio" ? "w-full" : "inline-block"}`}>
                  {mediaType === "image" || mediaType === "gif" ? (
                    <img src={mediaPreview} alt="プレビュー" className="max-h-80 rounded-xl" />
                  ) : mediaType === "video" ? (
                    <video src={mediaPreview} controls className="max-h-80 rounded-xl" />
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

              {showPollCreator && (
                <div className="mt-3 rounded-xl border border-border p-4">
                  <div className="space-y-2">
                    {pollOptions.map((option, index) => (
                      <div key={index} className="flex items-center gap-2">
                        <input
                          type="text"
                          placeholder={`選択肢 ${index + 1}`}
                          value={option}
                          onChange={(e) => updatePollOption(index, e.target.value)}
                          className="flex-1 rounded-lg border border-border bg-transparent px-3 py-2 text-foreground outline-none focus:border-primary"
                          maxLength={25}
                        />
                        {pollOptions.length > 2 && (
                          <button type="button" onClick={() => removePollOption(index)} className="text-muted-foreground hover:text-destructive" aria-label="選択肢を削除">
                            <X className="h-5 w-5" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                  {pollOptions.length < 4 && (
                    <button type="button" onClick={addPollOption} className="mt-2 text-primary hover:underline text-sm">
                      + 選択肢を追加
                    </button>
                  )}
                  <div className="mt-3 flex items-center gap-4 text-sm text-muted-foreground">
                    <label className="flex items-center gap-2">
                      <span>投票期間:</span>
                      <select value={pollDays} onChange={(e) => setPollDays(Number(e.target.value))} className="rounded border border-border bg-background px-2 py-1 text-foreground">
                        {[...Array(7)].map((_, i) => (
                          <option key={i} value={i + 1}>{i + 1}日</option>
                        ))}
                      </select>
                    </label>
                    <select value={pollHours} onChange={(e) => setPollHours(Number(e.target.value))} className="rounded border border-border bg-background px-2 py-1 text-foreground" aria-label="投票時間">
                      {[...Array(24)].map((_, i) => (
                        <option key={i} value={i}>{i}時間</option>
                      ))}
                    </select>
                  </div>
                  <button type="button" onClick={() => setShowPollCreator(false)} className="mt-2 text-destructive text-sm hover:underline">
                    投票を削除
                  </button>
                </div>
              )}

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

              {/* 返信可能範囲 */}
              <button
                type="button"
                className="mt-3 flex items-center gap-2 text-primary text-sm hover:underline"
              >
                <Globe className="h-4 w-4" />
                全員が返信できます
              </button>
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
                onClick={() => setShowPollCreator(!showPollCreator)}
                className={`rounded-full p-2 hover:bg-primary/10 transition-colors ${showPollCreator ? "bg-primary/10" : ""}`}
                aria-label="投票を作成"
              >
                <List className="h-5 w-5" />
              </button>
              <button
                type="button"
                onClick={() => setShowEmojiPicker(!showEmojiPicker)}
                className={`rounded-full p-2 hover:bg-primary/10 transition-colors ${showEmojiPicker ? "bg-primary/10" : ""}`}
                aria-label="絵文字を追加"
              >
                <Smile className="h-5 w-5" />
              </button>
            </div>
            <button
              type="button"
              onClick={handlePost}
              disabled={isEmpty || isPosting}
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
