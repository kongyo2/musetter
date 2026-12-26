import { NextRequest, NextResponse } from "next/server";

import { apiError } from "@/lib/apiResponse";
import { readBytes } from "@/lib/body";
import { fail, guard, need } from "@/lib/route";
import { safeDecodeURIComponent } from "@/lib/utils/decode";
import { isProxied } from "@/lib/utils/imageProxy";

const allowed = (url: string) => {
  const { hostname, protocol } = new URL(url);
  return /^https?:$/.test(protocol) && isProxied(hostname);
};

export const GET = (r: NextRequest) =>
  guard(
    async () => {
      const raw = r.nextUrl.searchParams.get("url"),
        bad = "Failed to fetch image";
      need(raw && raw.length <= 2048, "URL is required");
      const stop = new AbortController(),
        timer = setTimeout(() => stop.abort(), 10000);
      let url = safeDecodeURIComponent(raw),
        res: Response | undefined;
      try {
        for (let hop = 0; hop < 3; hop++) {
          need(allowed(url), "Domain not allowed", 403);
          res = await fetch(url, {
            headers: {
              "User-Agent":
                "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
              Accept: "image/*,*/*;q=0.8",
              Referer: "https://x.com/",
            },
            redirect: "manual",
            signal: stop.signal,
          });
          const next = res.status >= 300 && res.status < 400 && res.headers.get("location");
          if (!next) break;
          url = new URL(next, url).toString();
        }
      } finally {
        clearTimeout(timer);
      }
      need(res?.ok, bad, res?.status === 404 ? 404 : 502);
      const type = (res.headers.get("content-type") || "").toLowerCase();
      need(type.startsWith("image/") && !type.includes("svg"), "Unsupported content type", 415);
      const bytes = (await readBytes(res, 10 * 1024 * 1024)) ?? fail("Image too large", 413);
      need(res.body, bad, 502);
      return new NextResponse(bytes as unknown as BodyInit, {
        headers: {
          "Content-Type": type,
          "Content-Length": String(bytes.length),
          "Cache-Control": "public, max-age=86400",
          "Cross-Origin-Resource-Policy": "cross-origin",
          "X-Content-Type-Options": "nosniff",
        },
      });
    },
    apiError,
    (error) => {
      console.warn("Image proxy error:", error instanceof Error ? error.message : error);
      return apiError("Failed to proxy image", 404);
    },
  );
