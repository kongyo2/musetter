import { NextRequest, NextResponse } from "next/server";

// OGPキャッシュ（メモリ内、1時間有効）
const ogpCache = new Map<string, { data: OGPData; timestamp: number }>();
const OGP_CACHE_TTL = 60 * 60 * 1000; // 1時間

interface OGPData {
  url: string;
  title: string | null;
  description: string | null;
  image: string | null;
  siteName: string | null;
  favicon: string | null;
}

// OGPメタデータを取得
export async function GET(request: NextRequest) {
  try {
    const url = request.nextUrl.searchParams.get("url");
    
    if (!url) {
      return NextResponse.json({ error: "URL is required" }, { status: 400 });
    }

    // URL検証
    let parsedUrl: URL;
    try {
      parsedUrl = new URL(url);
      if (!["http:", "https:"].includes(parsedUrl.protocol)) {
        return NextResponse.json({ error: "Invalid URL protocol" }, { status: 400 });
      }
    } catch {
      return NextResponse.json({ error: "Invalid URL" }, { status: 400 });
    }

    // キャッシュチェック
    const cached = ogpCache.get(url);
    if (cached && Date.now() - cached.timestamp < OGP_CACHE_TTL) {
      return NextResponse.json(cached.data);
    }

    // HTMLを取得
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);

    const response = await fetch(url, {
      headers: {
        "User-Agent": "Mozilla/5.0 (compatible; OGPBot/1.0)",
        "Accept": "text/html",
      },
      signal: controller.signal,
    });

    clearTimeout(timeout);

    if (!response.ok) {
      return NextResponse.json({ error: "Failed to fetch URL" }, { status: 502 });
    }

    const contentType = response.headers.get("content-type") || "";
    if (!contentType.includes("text/html")) {
      return NextResponse.json({ error: "Not an HTML page" }, { status: 400 });
    }

    // HTMLの最初の部分だけ取得（パフォーマンス向上）
    const html = await response.text();
    const headMatch = html.match(/<head[^>]*>([\s\S]*?)<\/head>/i);
    const headContent = headMatch ? headMatch[1] : html.slice(0, 50000);

    // OGPメタデータを抽出
    const ogpData: OGPData = {
      url,
      title: extractMeta(headContent, "og:title") || extractTitle(headContent),
      description: extractMeta(headContent, "og:description") || extractMeta(headContent, "description"),
      image: extractMeta(headContent, "og:image") || extractMeta(headContent, "twitter:image"),
      siteName: extractMeta(headContent, "og:site_name") || parsedUrl.hostname,
      favicon: extractFavicon(headContent, parsedUrl),
    };

    // 相対URLを絶対URLに変換
    if (ogpData.image && !ogpData.image.startsWith("http")) {
      ogpData.image = new URL(ogpData.image, url).href;
    }

    // キャッシュに保存
    ogpCache.set(url, { data: ogpData, timestamp: Date.now() });

    // 古いキャッシュをクリーンアップ
    if (ogpCache.size > 500) {
      const entries = Array.from(ogpCache.entries());
      entries.sort((a, b) => a[1].timestamp - b[1].timestamp);
      entries.slice(0, 250).forEach(([key]) => ogpCache.delete(key));
    }

    return NextResponse.json(ogpData);
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      return NextResponse.json({ error: "Request timeout" }, { status: 504 });
    }
    console.error("OGP fetch error:", error);
    return NextResponse.json({ error: "Failed to fetch OGP" }, { status: 500 });
  }
}

function extractMeta(html: string, property: string): string | null {
  // og: や twitter: プロパティ
  const ogMatch = html.match(new RegExp(`<meta[^>]*property=["']${property}["'][^>]*content=["']([^"']+)["']`, "i"));
  if (ogMatch) return decodeHtmlEntities(ogMatch[1]);

  // name属性（description等）
  const nameMatch = html.match(new RegExp(`<meta[^>]*name=["']${property}["'][^>]*content=["']([^"']+)["']`, "i"));
  if (nameMatch) return decodeHtmlEntities(nameMatch[1]);

  // content属性が先に来るパターン
  const reverseMatch = html.match(new RegExp(`<meta[^>]*content=["']([^"']+)["'][^>]*(?:property|name)=["']${property}["']`, "i"));
  if (reverseMatch) return decodeHtmlEntities(reverseMatch[1]);

  return null;
}

function extractTitle(html: string): string | null {
  const match = html.match(/<title[^>]*>([^<]+)<\/title>/i);
  return match ? decodeHtmlEntities(match[1].trim()) : null;
}

function extractFavicon(html: string, baseUrl: URL): string | null {
  // link rel="icon" を探す
  const iconMatch = html.match(/<link[^>]*rel=["'](?:shortcut )?icon["'][^>]*href=["']([^"']+)["']/i);
  if (iconMatch) {
    const href = iconMatch[1];
    return href.startsWith("http") ? href : new URL(href, baseUrl.origin).href;
  }
  // デフォルトのfavicon
  return `${baseUrl.origin}/favicon.ico`;
}

function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/g, "'")
    .replace(/&#x2F;/g, "/");
}
