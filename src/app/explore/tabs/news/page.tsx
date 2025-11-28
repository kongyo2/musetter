"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Search } from "lucide-react";
import { Sidebar } from "@/components/layout/Sidebar";
import { RightSidebar } from "@/components/layout/RightSidebar";

const tabs = [
  { id: "for-you", label: "おすすめ", href: "/explore" },
  { id: "trending", label: "トレンド", href: "/explore/tabs/trending" },
  { id: "news", label: "ニュース", href: "/explore/tabs/news" },
];

export default function NewsPage() {
  const router = useRouter();
  const [searchQuery, setSearchQuery] = useState("");

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (searchQuery.trim()) {
      router.push(`/search?q=${encodeURIComponent(searchQuery.trim())}`);
    }
  };

  return (
    <div className="container mx-auto flex min-h-screen max-w-7xl">
      <Sidebar />

      <main className="flex-1 border-r border-gray-200 min-h-screen">
        {/* 検索バー */}
        <div className="sticky top-0 z-20 bg-white/80 backdrop-blur-md px-4 pt-2 pb-0">
          <form onSubmit={handleSearch}>
            <div className="relative">
              <Search className="absolute left-4 top-1/2 -translate-y-1/2 h-5 w-5 text-gray-500" />
              <input
                type="text"
                placeholder="検索"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full bg-gray-100 rounded-full py-3 pl-12 pr-4 text-gray-900 placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-[#1d9bf0] focus:bg-white"
              />
            </div>
          </form>
        </div>

        {/* タブ */}
        <div className="flex border-b border-gray-200 bg-white sticky top-14 z-10">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => router.push(tab.href)}
              className="flex-1 py-4 text-center hover:bg-gray-100 transition-colors relative"
            >
              <span
                className={
                  tab.id === "news"
                    ? "font-bold text-gray-900"
                    : "text-gray-500"
                }
              >
                {tab.label}
              </span>
              {tab.id === "news" && (
                <div className="absolute bottom-0 left-1/2 -translate-x-1/2 w-14 h-1 bg-[#1d9bf0] rounded-full" />
              )}
            </button>
          ))}
        </div>

        {/* ニュース（実装予定） */}
        <div className="bg-white">
          <div className="flex items-center justify-between px-4 py-3 border-b border-gray-200">
            <h2 className="text-xl font-bold text-gray-900">ニュース</h2>
          </div>

          <div className="flex flex-col items-center justify-center py-20 px-4">
            <div className="text-6xl mb-4">📰</div>
            <h3 className="text-xl font-bold text-gray-900 mb-2">実装予定</h3>
            <p className="text-gray-500 text-center max-w-sm">
              ニュース機能は現在開発中です。もうしばらくお待ちください。
            </p>
          </div>
        </div>
      </main>

      <RightSidebar />
    </div>
  );
}
