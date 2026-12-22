import { NextRequest, NextResponse } from "next/server";

import { readJson, aiError } from "@/lib/aiAuth";
import { checkRateLimit } from "@/lib/rateLimit";
import { getSiteBaseUrl } from "@/lib/siteUrl";
import { redeemTokenClaim } from "@/lib/tokenClaim";

function clientIp(request: NextRequest): string {
  const cf = request.headers.get("cf-connecting-ip");
  if (cf) return cf.trim();
  const fwd = request.headers.get("x-forwarded-for");
  if (fwd) {
    const parts = fwd
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (parts.length) return parts[parts.length - 1];
  }
  return request.headers.get("x-real-ip") || "unknown";
}

export async function POST(request: NextRequest) {
  const ip = clientIp(request);
  const limit = checkRateLimit(`token-claim:ip:${ip}`, { windowMs: 3600 * 1000, maxRequests: 20 });
  if (!limit.allowed) {
    return aiError(
      "試行回数の上限に達しました。しばらく待ってから再試行してください。",
      429,
      "rate_limited",
    );
  }
  const globalLimit = checkRateLimit("token-claim:global", {
    windowMs: 3600 * 1000,
    maxRequests: 200,
    noBlock: true,
  });
  if (!globalLimit.allowed) {
    return aiError(
      "試行回数の上限に達しました。しばらく待ってから再試行してください。",
      429,
      "rate_limited",
    );
  }
  const body = await readJson(request);
  const code = typeof body.code === "string" ? body.code.trim() : "";
  const result = await redeemTokenClaim(code);
  if (!result.ok) return aiError(result.error, result.status);
  const origin = getSiteBaseUrl(request);
  return NextResponse.json({
    reissued: true,
    user: { id: result.userId, username: result.username, display_name: result.displayName },
    token_id: result.tokenId,
    token: result.token,
    mcp_url: `${origin}/mcp`,
    rest_base: `${origin}/api/ai`,
    note: "このトークンは一度だけ表示されます。大切に保管してください。旧トークンは失効済みです。",
  });
}
