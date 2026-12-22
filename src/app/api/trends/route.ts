import { NextRequest, NextResponse } from "next/server";

import { getDb } from "@/lib/db";
import { parseBoundedInt } from "@/lib/queryParams";
import { getTrendsCache, setTrendsCache } from "@/lib/trendsCache";

export async function GET(request: NextRequest) {
  try {
    const sp = new URL(request.url).searchParams;
    const sliceTrends = (items: unknown[]): unknown[] => {
      if (!sp || (!sp.has("limit") && !sp.has("offset"))) return items;
      const limit = parseBoundedInt(sp.get("limit"), 10, 1, 10);
      const offset = parseBoundedInt(sp.get("offset"), 0, 0, 1000000);
      return items.slice(offset, offset + limit);
    };
    const cached = getTrendsCache();
    if (cached) {
      return NextResponse.json(sliceTrends(cached), {
        headers: { "Cache-Control": "public, max-age=60, stale-while-revalidate=300" },
      });
    }

    const db = await getDb();

    const result = db.exec(`
      SELECT p.content FROM posts p
      JOIN users u ON p.user_id = u.id
      WHERE p.created_at >= datetime('now', '-24 hours')
      AND (p.is_published = 1 OR p.is_published IS NULL)
      AND COALESCE(u.is_private, 0) = 0
      AND COALESCE(u.is_suspended, 0) = 0
      ORDER BY p.created_at DESC
      LIMIT 500
    `);

    if (result.length === 0 || result[0].values.length === 0) {
      return NextResponse.json(sliceTrends(extractTrends([])), {
        headers: { "Cache-Control": "public, max-age=60, stale-while-revalidate=300" },
      });
    }

    const contents = result[0].values.map((v) => v[0] as string);
    const trends = extractTrends(contents);

    setTrendsCache(trends);

    return NextResponse.json(sliceTrends(trends), {
      headers: { "Cache-Control": "public, max-age=60, stale-while-revalidate=300" },
    });
  } catch (error) {
    console.error("Get trends error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

function extractTrends(contents: string[]) {
  const wordCount: Record<string, number> = {};
  const hashtagCount: Record<string, number> = {};

  for (const content of contents) {
    const hashtags = content.match(/#[\w\u3040-\u309F\u30A0-\u30FF\u4E00-\u9FAF]+/g) || [];
    for (const tag of hashtags) {
      hashtagCount[tag] = (hashtagCount[tag] || 0) + 1;
    }

    const words = content
      .replace(/#[\w\u3040-\u309F\u30A0-\u30FF\u4E00-\u9FAF]+/g, "")
      .replace(/https?:\/\/\S+/g, "")
      .replace(/@\w+/g, "")
      .split(/[\s、。！？\n]+/)
      .filter((w) => w.length >= 2 && w.length <= 20);

    for (const word of words) {
      wordCount[word] = (wordCount[word] || 0) + 1;
    }
  }

  const hashtagTrends = Object.entries(hashtagCount)
    .filter(([tag, count]) => count >= 1 && !shouldExcludeFromTrend(tag))
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([tag, count]) => ({
      category: "トレンド",
      title: tag,
      posts: `${count}件のポスト`,
    }));

  const wordTrends = Object.entries(wordCount)
    .filter(([word, count]) => count >= 2 && !isCommonWord(word) && !shouldExcludeFromTrend(word))
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([word, count]) => ({
      category: "トレンド",
      title: word,
      posts: `${count}件のポスト`,
    }));

  const trends = [...hashtagTrends, ...wordTrends].slice(0, 10);

  if (trends.length === 0) {
    return [
      {
        category: "トレンド",
        title: "まだトレンドがありません",
        posts: null,
      },
    ];
  }

  return trends.map((t, idx) => ({ id: idx + 1, ...t }));
}

function isCommonWord(word: string): boolean {
  const commonWords = [
    "です",
    "ます",
    "した",
    "ない",
    "ある",
    "いる",
    "する",
    "なる",
    "れる",
    "られる",
    "こと",
    "もの",
    "ところ",
    "よう",
    "ため",
    "それ",
    "これ",
    "あれ",
    "どれ",
    "the",
    "is",
    "are",
    "was",
    "were",
    "be",
    "been",
    "being",
    "have",
    "has",
    "had",
    "do",
    "does",
    "did",
    "will",
    "would",
    "could",
    "should",
    "and",
    "but",
    "or",
    "so",
    "if",
    "then",
    "that",
    "this",
    "what",
    "which",
    "🔗",
    "元ツイート",
    "元ツイート:",
    "RT",
    "rt",
  ];
  return commonWords.includes(word.toLowerCase()) || commonWords.includes(word);
}

function shouldExcludeFromTrend(word: string): boolean {
  const emojiOnlyRegex = /^[\u{1F300}-\u{1F9FF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}]+$/u;
  if (emojiOnlyRegex.test(word)) return true;

  const excludePatterns = ["🔗", "元ツイート", "http", "https", "www"];
  for (const pattern of excludePatterns) {
    if (word.includes(pattern)) return true;
  }

  return false;
}
