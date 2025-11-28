"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { Search, MoreHorizontal } from "lucide-react";
import { Sidebar } from "@/components/layout/Sidebar";
import { RightSidebar } from "@/components/layout/RightSidebar";

const tabs = [
  { id: "for-you", label: "おすすめ", href: "/explore" },
  { id: "trending", label: "トレンド", href: "/explore/tabs/trending" },
  { id: "news", label: "ニュース", href: "/explore/tabs/news" },
];

interface Trend {
  id: number;
  category: string;
  title: string;
  posts: string | null;
}

export default function TrendingPage() {
  const router = useRouter();
  const [searchQuery, setSearchQuery] = useState("");
  const [trends, setTrends] = useState<Trend[]>([]);
  const [loading, setLoading] = useState(true);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (searchQuery.trim()) {
      router.push(`/search?q=${encodeURIComponent(searchQuery.trim())}`);
    }
  };

  useEffect(() => {
    const fetchTrends = async () => {
      try {
        const res = await fetch("/api/trends");
        if (res.ok) {
          const data = await res.json();
          setTrends(data);
        }
      } catch (error) {
        console.error("Failed to fetch trends:", error);
      } finally {
        setLoading(false);
      }
    };

    fetchTrends();
  }, []);

  const handleTrendClick = (trend: Trend) => {
    router.push(`/search?q=${encodeURIComponent(trend.title)}`);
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
                  tab.id === "trending"
                    ? "font-bold text-gray-900"
                    : "text-gray-500"
                }
              >
                {tab.label}
              </span>
              {tab.id === "trending" && (
                <div className="absolute bottom-0 left-1/2 -translate-x-1/2 w-14 h-1 bg-[#1d9bf0] rounded-full" />
              )}
            </button>
          ))}
        </div>

        {/* トレンド一覧 */}
        <div className="bg-white">
          <div className="flex items-center justify-between px-4 py-3 border-b border-gray-200">
            <h2 className="text-xl font-bold text-gray-900">トレンド</h2>
          </div>

          {loading ? (
            <div className="flex items-center justify-center py-10">
              <div className="text-gray-500">読み込み中...</div>
            </div>
          ) : trends.length === 0 ? (
            <div className="flex items-center justify-center py-10">
              <div className="text-gray-500">トレンドがありません</div>
            </div>
          ) : (
            trends.map((trend, index) => (
              <div
                key={trend.id || index}
                onClick={() => handleTrendClick(trend)}
                className="px-4 py-3 hover:bg-gray-50 transition-colors cursor-pointer flex items-start justify-between border-b border-gray-100"
              >
                <div>
                  <p className="text-gray-500 text-[13px]">{index + 1} · {trend.category}</p>
                  <p className="text-gray-900 font-bold text-[15px]">{trend.title}</p>
                  {trend.posts && (
                    <p className="text-gray-500 text-[13px]">{trend.posts}</p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={(e) => e.stopPropagation()}
                  className="p-2 rounded-full hover:bg-[#1d9bf0]/10 hover:text-[#1d9bf0] transition-colors text-gray-500"
                  aria-label="その他"
                >
                  <MoreHorizontal className="h-5 w-5" />
                </button>
              </div>
            ))
          )}
        </div>
      </main>

      <RightSidebar />
    </div>
  );
}
