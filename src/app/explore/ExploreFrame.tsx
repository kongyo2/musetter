import { Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";

import { MobileHeader } from "@/components/layout/MobileHeader";
import { Shell } from "@/components/Shell";
import { Tabs } from "@/components/Tabs";

export function ExploreFrame({
  tab,
  title,
  aside,
  children,
}: {
  tab: "" | "/tabs/trending" | "/tabs/news";
  title: string;
  aside?: ReactNode;
  children: ReactNode;
}) {
  const router = useRouter(),
    [query, setQuery] = useState(""),
    head = tab === "/tabs/news" ? "ニュース" : tab ? "トレンド" : "話題を検索";
  return (
    <Shell>
      <MobileHeader title={head} />
      <div
        className={`sticky top-0 ${tab ? "" : "md:top-0 "}z-20 bg-background/80 backdrop-blur-md px-4 pt-2 pb-0`}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (query.trim()) router.push("/search?q=" + encodeURIComponent(query.trim()));
          }}
        >
          <div className="relative">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 h-5 w-5 text-muted-foreground" />
            <input
              type="text"
              placeholder="検索"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className={`w-full bg-secondary rounded-full py-3 pl-12 pr-4 text-foreground placeholder-muted-foreground ${tab ? "" : "border border-border "}focus:outline-none focus:ring-2 focus:ring-primary focus:bg-background${tab ? "" : " focus:border-primary"}`}
            />
          </div>
        </form>
      </div>
      <Tabs
        tabs={[
          ["", "おすすめ"],
          ["/tabs/trending", "トレンド"],
          ["/tabs/news", "ニュース"],
        ]}
        tab={tab}
        set={(t) => router.push("/explore" + t)}
        wrap=" bg-background sticky top-14 z-10"
      />
      <div className="bg-background">
        <div className="flex items-center justify-between px-4 py-3 border-b border-border">
          <h2 className="text-xl font-bold text-foreground">{title}</h2>
          {aside}
        </div>
        {children}
      </div>
    </Shell>
  );
}
