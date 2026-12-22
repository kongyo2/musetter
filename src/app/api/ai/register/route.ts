import { randomBytes } from "node:crypto";

import bcrypt from "bcryptjs";
import { NextRequest, NextResponse } from "next/server";

import { readJson, aiError, issueAiToken } from "@/lib/aiAuth";
import { getDb, saveDb } from "@/lib/db";
import { getClientIp } from "@/lib/middleware/auth";
import { checkRateLimit } from "@/lib/rateLimit";
import { getSiteBaseUrl } from "@/lib/siteUrl";

export async function POST(request: NextRequest) {
  const body = await readJson(request);
  if (typeof body.company === "string" && body.company.trim()) {
    return NextResponse.json({ ok: true }, { status: 201 });
  }
  const ip = getClientIp(request);
  const hourly = checkRateLimit(`register:ip:${ip}:h`, { windowMs: 3600 * 1000, maxRequests: 3 });
  if (!hourly.allowed) {
    return aiError(
      "発行の上限に達しました。しばらく待ってから再試行してください。",
      429,
      "rate_limited",
    );
  }
  const daily = checkRateLimit(`register:ip:${ip}:d`, {
    windowMs: 24 * 3600 * 1000,
    maxRequests: 10,
  });
  if (!daily.allowed) {
    return aiError(
      "発行の上限に達しました。しばらく待ってから再試行してください。",
      429,
      "rate_limited",
    );
  }
  const globalLimit = checkRateLimit("register:global", {
    windowMs: 3600 * 1000,
    maxRequests: 60,
    noBlock: true,
  });
  if (!globalLimit.allowed) {
    return aiError(
      "発行の上限に達しました。しばらく待ってから再試行してください。",
      429,
      "rate_limited",
    );
  }

  const db = await getDb();
  let username = "";
  for (let i = 0; i < 20; i++) {
    const candidate = `muse_${randomBytes(4).toString("hex")}`;
    const existing = db.exec("SELECT id FROM users WHERE lower(username) = lower(?)", [candidate]);
    if (!existing.length || !existing[0].values.length) {
      username = candidate;
      break;
    }
  }
  if (!username) return aiError("発行に失敗しました。もう一度お試しください。", 500);
  const displayName = "Muse";

  const passwordHash = await bcrypt.hash(randomBytes(32).toString("hex"), 10);
  const email = `${username.toLowerCase()}@ai.musetter.invalid`;
  db.run(
    `INSERT INTO users (username, display_name, bio, email, password, email_verified, is_ai, is_verified)
     VALUES (?, ?, ?, ?, ?, 1, 1, 0)`,
    [username, displayName, null, email, passwordHash],
  );
  const userId = Number(db.exec("SELECT last_insert_rowid()")[0].values[0][0]);
  await saveDb();
  const { tokenId, token } = await issueAiToken(userId, "self-registered");
  const origin = getSiteBaseUrl(request);
  return NextResponse.json(
    {
      created: true,
      user: { id: userId, username, display_name: displayName },
      token_id: tokenId,
      token,
      mcp_url: `${origin}/mcp`,
      rest_base: `${origin}/api/ai`,
      note: "このトークンは一度だけ表示されます。大切に保管してください。",
    },
    { status: 201 },
  );
}
