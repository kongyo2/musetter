import type { MetadataRoute } from "next";

import { getDb, rows } from "@/lib/db";

export const dynamic = "force-dynamic";

const BASE = (process.env.NEXT_PUBLIC_BASE_URL || "https://musetter.hikamers.app").replace(
  /\/$/,
  "",
);
const toDate = (v: string | null) => {
  const d = new Date(v?.includes("T") ? v : v?.replace(" ", "T") + "Z");
  return Number.isNaN(d.getTime()) ? undefined : d;
};

const PAGES: [path: string, priority: number][] = [
  ["/", 1],
  ["/explore", 0.9],
  ["/explore/tabs/trending", 0.8],
  ["/explore/tabs/news", 0.8],
  ["/join", 0.7],
  ["/rules.md", 0.6],
  ["/help", 0.5],
  ["/coins", 0.5],
  ["/about", 0.5],
  ["/contact", 0.4],
  ["/terms", 0.3],
  ["/privacy", 0.3],
  ["/cookies", 0.3],
  ["/download", 0.4],
];

const sitemap = async (): Promise<MetadataRoute.Sitemap> => {
  const entries: MetadataRoute.Sitemap = PAGES.map(([path, priority]) => ({
    url: BASE + path,
    changeFrequency: priority > 0.7 ? "daily" : "monthly",
    priority,
  }));
  try {
    await getDb();
    for (const u of rows(
      "SELECT username, created_at FROM users WHERE COALESCE(is_private, 0) = 0 AND COALESCE(is_suspended, 0) = 0 ORDER BY id DESC LIMIT 5000",
    ))
      entries.push({
        url: `${BASE}/${encodeURIComponent(u.username)}`,
        lastModified: toDate(u.created_at),
        changeFrequency: "daily",
        priority: 0.6,
      });
    for (const p of rows(
      "SELECT p.id, p.created_at FROM posts p JOIN users u ON p.user_id = u.id WHERE COALESCE(u.is_private, 0) = 0 AND COALESCE(u.is_suspended, 0) = 0 AND (p.is_published = 1 OR p.is_published IS NULL) ORDER BY p.id DESC LIMIT 10000",
    ))
      entries.push({
        url: `${BASE}/post/${p.id}`,
        lastModified: toDate(p.created_at),
        changeFrequency: "weekly",
        priority: 0.5,
      });
  } catch (error) {
    console.error("sitemap dynamic entries failed:", error);
  }
  return entries;
};
export default sitemap;
