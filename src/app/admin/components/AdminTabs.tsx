"use client";

import { useState, useRef, useEffect } from "react";
import { BarChart2, Flag, Users, FileText, Coins, Megaphone, Mail, Bell, History, Download, FolderOpen, TrendingUp, Activity, Server, Settings, ChevronDown } from "lucide-react";

type TabId = "overview" | "reports" | "users" | "coins" | "ads" | "contacts" | "posts" | "settings" | "announcements" | "logs" | "export" | "files" | "analytics" | "api-stats" | "health";

interface AdminTabsProps {
  activeTab: TabId;
  setActiveTab: (tab: TabId) => void;
}

interface TabItem {
  id: TabId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

interface TabGroup {
  label: string;
  items: TabItem[];
}

const mainTabs: TabItem[] = [
  { id: "overview", label: "概要", icon: BarChart2 },
  { id: "reports", label: "報告", icon: Flag },
  { id: "users", label: "ユーザー", icon: Users },
  { id: "posts", label: "投稿", icon: FileText },
  { id: "coins", label: "コイン", icon: Coins },
];

const moreGroups: TabGroup[] = [
  {
    label: "コンテンツ",
    items: [
      { id: "ads", label: "広告", icon: Megaphone },
      { id: "contacts", label: "問合せ", icon: Mail },
      { id: "announcements", label: "告知", icon: Bell },
    ],
  },
  {
    label: "システム",
    items: [
      { id: "logs", label: "ログ", icon: History },
      { id: "export", label: "出力", icon: Download },
      { id: "files", label: "ファイル", icon: FolderOpen },
    ],
  },
  {
    label: "監視",
    items: [
      { id: "analytics", label: "分析", icon: TrendingUp },
      { id: "api-stats", label: "API", icon: Activity },
      { id: "health", label: "ヘルス", icon: Server },
    ],
  },
  {
    label: "その他",
    items: [
      { id: "settings", label: "設定", icon: Settings },
    ],
  },
];

// ドロップダウン内の全タブID
const moreTabIds = moreGroups.flatMap(g => g.items.map(i => i.id));

export function AdminTabs({ activeTab, setActiveTab }: AdminTabsProps) {
  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  // 外側クリックで閉じる
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const isMoreActive = moreTabIds.includes(activeTab);
  const activeMoreTab = moreGroups.flatMap(g => g.items).find(i => i.id === activeTab);

  return (
    <div className="flex border-b border-border overflow-x-auto">
      {mainTabs.map((tab) => (
        <button
          key={tab.id}
          type="button"
          onClick={() => setActiveTab(tab.id)}
          className="flex-shrink-0 px-4 py-3 text-center hover:bg-secondary/50 transition-colors relative flex items-center justify-center gap-2"
        >
          <tab.icon className="h-4 w-4" />
          <span className={activeTab === tab.id ? "font-bold" : "text-muted-foreground"}>{tab.label}</span>
          {activeTab === tab.id && <div className="absolute bottom-0 left-1/2 -translate-x-1/2 w-14 h-1 bg-primary rounded-full" />}
        </button>
      ))}

      {/* その他ドロップダウン */}
      <div className="relative flex-shrink-0" ref={dropdownRef}>
        <button
          type="button"
          onClick={() => setIsOpen(!isOpen)}
          className={`px-4 py-3 hover:bg-secondary/50 transition-colors relative flex items-center gap-2 ${isMoreActive ? "font-bold" : "text-muted-foreground"}`}
        >
          {activeMoreTab ? (
            <>
              <activeMoreTab.icon className="h-4 w-4" />
              <span>{activeMoreTab.label}</span>
            </>
          ) : (
            <span>その他</span>
          )}
          <ChevronDown className={`h-4 w-4 transition-transform ${isOpen ? "rotate-180" : ""}`} />
          {isMoreActive && <div className="absolute bottom-0 left-1/2 -translate-x-1/2 w-14 h-1 bg-primary rounded-full" />}
        </button>

        {isOpen && (
          <div className="absolute top-full left-0 mt-1 w-48 bg-background border border-border rounded-lg shadow-lg z-50">
            {moreGroups.map((group, gi) => (
              <div key={group.label}>
                {gi > 0 && <div className="border-t border-border" />}
                <div className="px-3 py-1.5 text-xs text-muted-foreground font-medium">{group.label}</div>
                {group.items.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      setIsOpen(false);
                    }}
                    className={`w-full px-3 py-2 flex items-center gap-2 hover:bg-secondary/50 transition-colors ${activeTab === item.id ? "bg-secondary/30 font-medium" : ""}`}
                  >
                    <item.icon className="h-4 w-4" />
                    <span>{item.label}</span>
                  </button>
                ))}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
