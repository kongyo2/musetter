"use client";

import { useState, useEffect } from "react";
import { Heart, Repeat2, MessageCircle, UserPlus, AtSign, Loader2, Bell, BellOff, ArrowLeft } from "lucide-react";
import Link from "next/link";
import { requestNotificationPermission } from "@/lib/notifications";

interface NotificationSetting {
  id: string;
  icon: React.ElementType;
  title: string;
  description: string;
  enabled: boolean;
}

export default function NotificationSettingsPage() {
  const [settings, setSettings] = useState<NotificationSetting[]>([
    { id: "likes", icon: Heart, title: "いいね", description: "あなたのポストにいいねがついたとき", enabled: true },
    { id: "retweets", icon: Repeat2, title: "リポスト", description: "あなたのポストがリポストされたとき", enabled: true },
    { id: "replies", icon: MessageCircle, title: "返信", description: "あなたのポストに返信があったとき", enabled: true },
    { id: "follows", icon: UserPlus, title: "フォロー", description: "新しいフォロワーがいるとき", enabled: true },
    { id: "mentions", icon: AtSign, title: "メンション", description: "あなたがメンションされたとき", enabled: true },
  ]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [browserNotifEnabled, setBrowserNotifEnabled] = useState(false);
  const [browserNotifSupported, setBrowserNotifSupported] = useState(false);

  useEffect(() => {
    if (typeof window !== "undefined" && "Notification" in window) {
      setBrowserNotifSupported(true);
      setBrowserNotifEnabled(Notification.permission === "granted");
    }
  }, []);

  useEffect(() => {
    const fetchSettings = async () => {
      const userId = localStorage.getItem("userId");
      if (!userId) {
        setLoading(false);
        return;
      }
      try {
        const res = await fetch(`/api/notifications/settings?userId=${userId}`);
        if (res.ok) {
          const data = await res.json();
          setSettings((prev) =>
            prev.map((s) => ({ ...s, enabled: data[s.id] ?? true }))
          );
        }
      } catch (error) {
        console.error("Failed to fetch settings:", error);
      } finally {
        setLoading(false);
      }
    };
    fetchSettings();
  }, []);

  const toggleSetting = async (id: string) => {
    const userId = localStorage.getItem("userId");
    if (!userId) return;

    const newSettings = settings.map((s) =>
      s.id === id ? { ...s, enabled: !s.enabled } : s
    );
    setSettings(newSettings);
    setSaving(true);

    try {
      const settingsObj = newSettings.reduce((acc, s) => {
        acc[s.id] = s.enabled;
        return acc;
      }, {} as Record<string, boolean>);

      await fetch("/api/notifications/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: parseInt(userId), settings: settingsObj }),
      });
    } catch (error) {
      console.error("Failed to save settings:", error);
      setSettings((prev) =>
        prev.map((s) => (s.id === id ? { ...s, enabled: !s.enabled } : s))
      );
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="flex-1 border-r border-border max-w-[550px] flex items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="flex-1 border-r border-border max-w-[600px]">
      <div className="sticky top-0 bg-background z-10 border-b border-border">
        <div className="flex items-center gap-4 px-4 py-3">
          <Link href="/settings" className="md:hidden p-1 rounded-full hover:bg-secondary/50">
            <ArrowLeft className="h-5 w-5" />
          </Link>
          <h2 className="text-xl font-bold">通知</h2>
        </div>
        <p className="px-4 pb-3 text-sm text-muted-foreground">
          受け取る通知の種類を選択します。
        </p>
      </div>

      {browserNotifSupported && (
        <div className="flex items-center gap-4 px-4 py-4 border-b border-border">
          {browserNotifEnabled ? (
            <Bell className="h-5 w-5 text-primary flex-shrink-0" />
          ) : (
            <BellOff className="h-5 w-5 text-muted-foreground flex-shrink-0" />
          )}
          <div className="flex-1 min-w-0">
            <p className="font-medium">ブラウザ通知</p>
            <p className="text-sm text-muted-foreground">
              {browserNotifEnabled
                ? "ブラウザ通知が有効です"
                : "ブラウザ通知を有効にすると、新しい通知をリアルタイムで受け取れます"}
            </p>
          </div>
          {!browserNotifEnabled && (
            <button
              type="button"
              onClick={async () => {
                const granted = await requestNotificationPermission();
                setBrowserNotifEnabled(granted);
              }}
              className="px-4 py-2 rounded-full bg-primary text-primary-foreground text-sm font-bold hover:bg-primary/90"
            >
              有効にする
            </button>
          )}
        </div>
      )}

      <div className="flex flex-col">
        {settings.map((setting) => (
          <div
            key={setting.id}
            className="flex items-center gap-4 px-4 py-4 border-b border-border"
          >
            <setting.icon className="h-5 w-5 text-muted-foreground flex-shrink-0" />
            <div className="flex-1 min-w-0">
              <p className="font-medium">{setting.title}</p>
              <p className="text-sm text-muted-foreground">{setting.description}</p>
            </div>
            <button
              type="button"
              onClick={() => toggleSetting(setting.id)}
              disabled={saving}
              aria-label={`${setting.title}の通知を${setting.enabled ? "オフ" : "オン"}にする`}
              className={`relative w-12 h-6 rounded-full transition-colors ${
                setting.enabled ? "bg-primary" : "bg-muted"
              } ${saving ? "opacity-50" : ""}`}
            >
              <span
                className={`absolute top-1 w-4 h-4 rounded-full bg-white transition-transform ${
                  setting.enabled ? "left-7" : "left-1"
                }`}
              />
            </button>
          </div>
        ))}
      </div>

      <div className="p-4 text-sm text-muted-foreground">
        <p>設定は自動的に保存されます。</p>
      </div>
    </div>
  );
}
