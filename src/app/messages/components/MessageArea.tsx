"use client";

import { useRef, useState } from "react";
import { ArrowLeft, MoreHorizontal, Send, Image, X, Smile } from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import { ja } from "date-fns/locale";

interface MessageReaction { emoji: string; count: number; users: { user_id: number; username: string }[]; }
interface Message { id: number; content: string; sender_id: number; is_read: boolean; created_at: string; image_url: string | null; username: string; display_name: string; avatar_url: string | null; reactions?: MessageReaction[]; }
interface Participant { id: number; username: string; display_name: string; avatar_url: string | null; }
interface Conversation { id: number; participants: Participant[]; }

interface MessageAreaProps {
  conversation: Conversation | null;
  messages: Message[];
  currentUserId: number | null;
  onBack: () => void;
  onSend: (content: string, imageUrl: string | null) => void;
  onReaction: (messageId: number, emoji: string) => void;
  onDelete: (messageId: number) => void;
}

const QUICK_REACTIONS = ["❤️", "👍", "😂", "😮", "😢", "🔥"];

export function MessageArea({ conversation, messages, currentUserId, onBack, onSend, onReaction, onDelete }: MessageAreaProps) {
  const [newMessage, setNewMessage] = useState("");
  const [messageImage, setMessageImage] = useState<File | null>(null);
  const [messageImagePreview, setMessageImagePreview] = useState<string | null>(null);
  const [showEmojiPicker, setShowEmojiPicker] = useState<number | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);

  const formatTime = (dateString: string) => {
    const date = new Date(dateString);
    const now = new Date();
    const diffDays = Math.floor((now.getTime() - date.getTime()) / (1000 * 60 * 60 * 24));
    if (diffDays === 0) return date.toLocaleTimeString("ja-JP", { hour: "2-digit", minute: "2-digit" });
    if (diffDays < 7) return formatDistanceToNow(date, { locale: ja, addSuffix: false });
    return date.toLocaleDateString("ja-JP", { month: "short", day: "numeric" });
  };

  const handleImageSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setMessageImage(file);
    const reader = new FileReader();
    reader.onload = () => setMessageImagePreview(reader.result as string);
    reader.readAsDataURL(file);
    e.target.value = "";
  };

  const handleSend = async () => {
    if (!newMessage.trim() && !messageImage) return;
    let imageUrl = null;
    if (messageImage) {
      const formData = new FormData();
      formData.append("file", messageImage);
      formData.append("type", "message");
      const uploadRes = await fetch("/api/upload", { method: "POST", body: formData });
      if (uploadRes.ok) { const uploadData = await uploadRes.json(); imageUrl = uploadData.url; }
    }
    onSend(newMessage.trim(), imageUrl);
    setNewMessage("");
    setMessageImage(null);
    setMessageImagePreview(null);
  };

  if (!conversation) {
    return (
      <div className="flex-1 flex items-center justify-center">
        <div className="text-center">
          <h2 className="text-2xl font-bold mb-2">メッセージを選択</h2>
          <p className="text-muted-foreground mb-4">既存の会話から選択するか、新しい会話を始めましょう。</p>
        </div>
      </div>
    );
  }

  const participant = conversation.participants[0];

  return (
    <>
      <div className="sticky top-0 z-20 bg-background border-b border-border px-4 py-3 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <button type="button" onClick={onBack} className="md:hidden p-2 -ml-2 rounded-full hover:bg-secondary" aria-label="戻る"><ArrowLeft className="h-5 w-5" /></button>
          <img src={participant?.avatar_url || "/default-avatar.png"} alt="" className="h-8 w-8 rounded-full object-cover" />
          <span className="font-bold">{participant?.display_name}</span>
        </div>
        <button type="button" className="p-2 rounded-full hover:bg-secondary" aria-label="その他"><MoreHorizontal className="h-5 w-5" /></button>
      </div>
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {messages.map((msg) => {
          const isOwn = msg.sender_id === currentUserId;
          return (
            <div key={msg.id} className={`flex ${isOwn ? "justify-end" : "justify-start"} group`}>
              <div className={`max-w-[70%] ${isOwn ? "order-2" : ""}`}>
                {!isOwn && <img src={msg.avatar_url || "/default-avatar.png"} alt="" className="h-8 w-8 rounded-full object-cover mb-1" />}
                <div className="relative">
                  <div className={`rounded-2xl px-4 py-2 ${isOwn ? "bg-primary text-white rounded-br-sm" : "bg-secondary text-foreground rounded-bl-sm"}`}>
                    {msg.image_url && <img src={msg.image_url} alt="送信画像" className="max-w-full rounded-lg mb-2 max-h-60 object-contain" />}
                    {msg.content && <p className="text-sm whitespace-pre-wrap">{msg.content}</p>}
                  </div>
                  {msg.reactions && msg.reactions.length > 0 && (
                    <div className={`flex gap-1 mt-1 ${isOwn ? "justify-end" : "justify-start"}`}>
                      {msg.reactions.map((r) => (
                        <button key={r.emoji} type="button" onClick={() => onReaction(msg.id, r.emoji)} className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-secondary/80 hover:bg-secondary text-xs" title={r.users.map(u => u.username).join(", ")}>
                          <span>{r.emoji}</span>{r.count > 1 && <span>{r.count}</span>}
                        </button>
                      ))}
                    </div>
                  )}
                  <button type="button" onClick={() => setShowEmojiPicker(showEmojiPicker === msg.id ? null : msg.id)} className={`absolute ${isOwn ? "-left-8" : "-right-8"} top-0 p-1 rounded-full hover:bg-secondary opacity-0 group-hover:opacity-100 transition-opacity`} aria-label="リアクションを追加"><Smile className="h-4 w-4 text-muted-foreground" /></button>
                  {showEmojiPicker === msg.id && (
                    <div className={`absolute ${isOwn ? "right-full mr-2" : "left-full ml-2"} top-0 bg-background border border-border rounded-full shadow-lg p-1 flex gap-1 z-10`}>
                      {QUICK_REACTIONS.map((emoji) => (<button key={emoji} type="button" onClick={() => { onReaction(msg.id, emoji); setShowEmojiPicker(null); }} className="p-1.5 hover:bg-secondary rounded-full text-lg">{emoji}</button>))}
                    </div>
                  )}
                  {isOwn && (
                    <button type="button" onClick={() => { if (confirm("このメッセージを削除しますか？")) onDelete(msg.id); }} className="absolute -left-16 top-1/2 -translate-y-1/2 p-1 rounded-full hover:bg-secondary opacity-0 group-hover:opacity-100 transition-opacity" aria-label="メッセージを削除">
                      <svg className="h-4 w-4 text-muted-foreground" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
                    </button>
                  )}
                </div>
                <p className={`text-xs text-muted-foreground mt-1 ${isOwn ? "text-right" : ""}`}>{formatTime(msg.created_at)}{isOwn && msg.is_read && " · 既読"}</p>
              </div>
            </div>
          );
        })}
        <div ref={messagesEndRef} />
      </div>
      <div className="border-t border-border p-4">
        {messageImagePreview && (
          <div className="relative inline-block mb-3">
            <img src={messageImagePreview} alt="送信予定の画像" className="max-h-32 rounded-lg" />
            <button type="button" onClick={() => { setMessageImage(null); setMessageImagePreview(null); }} className="absolute -top-2 -right-2 p-1 rounded-full bg-black/70 text-white hover:bg-black/90" aria-label="画像を削除"><X className="h-4 w-4" /></button>
          </div>
        )}
        <div className="flex items-center gap-3">
          <input ref={imageInputRef} type="file" accept="image/*" onChange={handleImageSelect} className="hidden" aria-label="画像を選択" />
          <button type="button" onClick={() => imageInputRef.current?.click()} className="p-3 rounded-full hover:bg-secondary text-primary" aria-label="画像を追加"><Image className="h-5 w-5" /></button>
          <input type="text" placeholder="新しいメッセージを作成" value={newMessage} onChange={(e) => setNewMessage(e.target.value)} onKeyDown={(e) => e.key === "Enter" && !e.shiftKey && handleSend()} className="flex-1 bg-secondary rounded-full py-3 px-4 text-sm outline-none focus:bg-background focus:ring-2 focus:ring-primary" />
          <button type="button" onClick={handleSend} disabled={!newMessage.trim() && !messageImage} className="p-3 rounded-full bg-primary text-white hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed" aria-label="送信"><Send className="h-5 w-5" /></button>
        </div>
      </div>
    </>
  );
}
