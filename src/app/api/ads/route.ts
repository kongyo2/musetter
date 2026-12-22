import { NextRequest, NextResponse } from "next/server";
import type { SqlValue } from "sql.js";

import { getDb, saveDb } from "@/lib/db";
import { AD_CONFIG, AD_TRANSACTION_TYPES } from "@/lib/db/schema-economy";
import { checkIdempotency, storeIdempotentResult } from "@/lib/idempotency";
import { acquireKeyedLock } from "@/lib/locks";
import { readJsonSafe } from "@/lib/middleware/readJsonSafe";
import { requireSelf } from "@/lib/middleware/selfAuth";
import { getOrCreateWallet, refundSpentCoins, spendCoins } from "@/lib/models/wallet";
import { getViewerId } from "@/lib/privacy";
import { parseStrictId, parseBoundedInt } from "@/lib/queryParams";

let adsCache: { data: Record<string, SqlValue>[]; timestamp: number; expiresAt: number } | null =
  null;
const ADS_CACHE_TTL = 5 * 60 * 1000;

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const userId = searchParams.get("userId");
    const myAds = searchParams.get("myAds") === "true";

    const db = await getDb();

    if (myAds && userId) {
      const myAdsUserId = parseStrictId(userId);
      if (myAdsUserId === null) {
        return NextResponse.json({ error: "ユーザーIDが不正です" }, { status: 400 });
      }
      const deny = await requireSelf(request, myAdsUserId);
      if (deny) return deny;

      const result = db.exec(
        `
        SELECT ads.*, users.username, users.display_name, users.avatar_url
        FROM ads
        JOIN users ON ads.user_id = users.id
        WHERE ads.user_id = ?
        ORDER BY ads.created_at DESC, ads.id DESC
        LIMIT ? OFFSET ?
      `,
        [
          myAdsUserId,
          parseBoundedInt(searchParams.get("limit"), 1000, 1, 1000),
          parseBoundedInt(searchParams.get("offset"), 0, 0, 1000000),
        ],
      );

      if (result.length === 0) return NextResponse.json([]);

      const columns = result[0].columns;
      const ads = result[0].values.map((row) => {
        const ad: Record<string, SqlValue> = {};
        columns.forEach((col: string, idx: number) => {
          ad[col] = row[idx];
        });
        return ad;
      });

      return NextResponse.json(ads);
    }

    let adLimit = 3;
    const viewerUserId = await getViewerId(request);
    if (viewerUserId !== null) {
      const userResult = db.exec("SELECT is_verified FROM users WHERE id = ?", [viewerUserId]);
      if (userResult.length > 0 && userResult[0].values.length > 0) {
        const isVerified = userResult[0].values[0][0];
        if (isVerified) {
          adLimit = 1;
        }
      }
    }

    const now = Date.now();
    if (viewerUserId === null && adsCache && now < adsCache.expiresAt) {
      return NextResponse.json(adsCache.data.slice(0, adLimit), {
        headers: { "Cache-Control": "public, max-age=60, stale-while-revalidate=300" },
      });
    }

    const result = db.exec(`
      SELECT ads.id, ads.user_id, ads.content, ads.image_url, ads.link_url,
             ads.status, ads.starts_at, ads.ends_at, ads.created_at,
             users.username, users.display_name, users.avatar_url
      FROM ads
      JOIN users ON ads.user_id = users.id
      WHERE ads.status = 'active'
        AND datetime(ads.starts_at) <= datetime('now')
        AND datetime(ads.ends_at) > datetime('now')
      ORDER BY RANDOM()
      LIMIT 5
    `);

    if (result.length === 0) {
      return NextResponse.json([]);
    }

    const columns = result[0].columns;
    const allAds = result[0].values.map((row) => {
      const ad: Record<string, SqlValue> = {};
      columns.forEach((col: string, idx: number) => {
        ad[col] = row[idx];
      });
      return ad;
    });

    const earliestEnd = Math.min(
      ...allAds.map((a) => Date.parse(String(a.ends_at).replace(" ", "T") + "Z") || Infinity),
    );
    adsCache = {
      data: allAds,
      timestamp: now,
      expiresAt: Math.min(now + ADS_CACHE_TTL, earliestEnd),
    };

    const ads = allAds.slice(0, adLimit);

    return NextResponse.json(ads);
  } catch (error) {
    console.error("Error fetching ads:", error);
    return NextResponse.json({ error: "Failed to fetch ads" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const { verifyAccessToken, requireCSRF } = await import("@/lib/middleware/auth");

    const csrfError = requireCSRF(request);
    if (csrfError) return csrfError;

    const authUser = await verifyAccessToken(request);
    if (!authUser) {
      return NextResponse.json({ error: "認証が必要です" }, { status: 401 });
    }

    const body = await readJsonSafe(request);
    const { content, imageUrl, linkUrl, days } = body;

    if (typeof content !== "string" || content.trim().length === 0) {
      return NextResponse.json({ error: "必須項目が不足しています" }, { status: 400 });
    }
    const trimmedContent = content.trim();

    const userIdNum = authUser.userId;

    if (trimmedContent.length > AD_CONFIG.MAX_CONTENT_LENGTH) {
      return NextResponse.json(
        { error: `広告文は${AD_CONFIG.MAX_CONTENT_LENGTH}文字以内にしてください` },
        { status: 400 },
      );
    }

    const normalizeHttpUrl = (value: unknown): string | null => {
      if (value === null || value === undefined) return null;
      if (typeof value !== "string") return null;
      const raw = value.trim();
      if (raw === "" || raw.length > 2048) return null;
      try {
        const parsed = new URL(raw);
        if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
        return parsed.toString();
      } catch {
        return null;
      }
    };
    const imageUrlValue = normalizeHttpUrl(imageUrl);
    const linkUrlValue = normalizeHttpUrl(linkUrl);
    const hasImageInput = typeof imageUrl === "string" && imageUrl.trim() !== "";
    const hasLinkInput = typeof linkUrl === "string" && linkUrl.trim() !== "";
    if (hasImageInput && imageUrlValue === null) {
      return NextResponse.json(
        { error: "画像URLは http:// または https:// で始まるURLを指定してください" },
        { status: 400 },
      );
    }
    if (hasLinkInput && linkUrlValue === null) {
      return NextResponse.json(
        { error: "リンクURLは http:// または https:// で始まるURLを指定してください" },
        { status: 400 },
      );
    }

    if (
      days !== undefined &&
      days !== null &&
      (!Number.isInteger(Number(days)) ||
        Number(days) < AD_CONFIG.MIN_DAYS ||
        Number(days) > AD_CONFIG.MAX_DAYS)
    ) {
      return NextResponse.json(
        { error: `days は${AD_CONFIG.MIN_DAYS}〜${AD_CONFIG.MAX_DAYS}の整数です` },
        { status: 400 },
      );
    }
    const daysNum = days === undefined || days === null ? AD_CONFIG.MIN_DAYS : Number(days);
    const cost = AD_CONFIG.COST_PER_DAY * daysNum;

    const releasePurchaseLock = await acquireKeyedLock(`purchase:${userIdNum}`);
    try {
      const idem = await checkIdempotency(
        request,
        userIdNum,
        "ad_create",
        body,
        (message, status, code) =>
          NextResponse.json({ error: message, ...(code ? { code } : {}) }, { status }),
      );
      if (idem.kind === "response") return idem.response;

      const wallet = await getOrCreateWallet(userIdNum);
      if (wallet.balance < cost) {
        return NextResponse.json(
          { error: `残高が不足しています（必要: ${cost}コイン、残高: ${wallet.balance}コイン）` },
          { status: 400 },
        );
      }

      const spendResult = await spendCoins(
        userIdNum,
        cost,
        AD_TRANSACTION_TYPES.AD_PURCHASE,
        `広告掲載（${daysNum}日間）`,
      );
      if (!spendResult.success) {
        return NextResponse.json(
          { error: spendResult.error || "残高が不足しています" },
          { status: 400 },
        );
      }

      const db = await getDb();
      const endsAt = new Date();
      endsAt.setDate(endsAt.getDate() + daysNum);

      let adId: number | null = null;
      try {
        db.run(
          `
        INSERT INTO ads (user_id, content, image_url, link_url, cost, ends_at)
        VALUES (?, ?, ?, ?, ?, ?)
      `,
          [userIdNum, trimmedContent, imageUrlValue, linkUrlValue, cost, endsAt.toISOString()],
        );

        const result = db.exec("SELECT last_insert_rowid() as id");
        adId = Number(result[0]?.values[0]?.[0] ?? 0) || null;

        await saveDb();
      } catch (insertError) {
        try {
          await refundSpentCoins(
            userIdNum,
            cost,
            "ad_refund",
            `広告作成失敗の返金（${daysNum}日間）`,
            undefined,
            undefined,
            { lockedAmount: spendResult.lockedSpent },
          );
        } catch (refundError) {
          console.error("Ad refund error:", refundError);
        }
        throw insertError;
      }

      return await storeIdempotentResult(idem, userIdNum, "ad_create", 201, {
        success: true,
        adId,
        cost,
        endsAt: endsAt.toISOString(),
        message: `広告を作成しました（${cost}コイン消費）`,
      });
    } finally {
      releasePurchaseLock();
    }
  } catch (error) {
    console.error("Error creating ad:", error);
    return NextResponse.json({ error: "広告の作成に失敗しました" }, { status: 500 });
  }
}
