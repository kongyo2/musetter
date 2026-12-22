import { NextRequest, NextResponse } from "next/server";

import { clampLimit, clampOffset } from "@/lib/aiAuth";
import { getNews } from "@/lib/news";

export async function GET(request: NextRequest) {
  const sp = new URL(request.url).searchParams;
  const limit = clampLimit(sp.get("limit"), 30, 100);
  const offset = clampOffset(sp.get("offset"));
  const { items, generated_at, based_on } = await getNews(limit, offset);
  return NextResponse.json({ news: items, generated_at, based_on, limit, offset });
}
