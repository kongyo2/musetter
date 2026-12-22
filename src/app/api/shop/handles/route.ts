import { NextRequest, NextResponse } from "next/server";

import { getDb, saveDb } from "@/lib/db";
import { HANDLE_MARKET_CONFIG, SHOP_TRANSACTION_TYPES } from "@/lib/db/schema-economy";
import { checkIdempotency, storeIdempotentResult } from "@/lib/idempotency";
import { acquireKeyedLock } from "@/lib/locks";
import { verifyAccessToken, requireCSRF } from "@/lib/middleware/auth";
import { readJsonSafe } from "@/lib/middleware/readJsonSafe";
import { handleFeePercent } from "@/lib/models/shop";
import {
  getOrCreateWallet,
  spendCoins,
  addCoins,
  refundSpentCoins,
  reverseEarnedCoins,
} from "@/lib/models/wallet";
import { parseStrictId, parseBoundedInt } from "@/lib/queryParams";
import { checkRateLimit } from "@/lib/rateLimit";
import { parseDbDate } from "@/lib/utils/date";

interface HandleListing {
  id: number;
  seller_id: number;
  username: string;
  price: number;
  description: string | null;
  status: string;
  buyer_id: number | null;
  sold_at: string | null;
  created_at: string;
  seller_username: string;
  seller_display_name: string;
  seller_avatar_url: string | null;
}

export async function GET(request: NextRequest) {
  try {
    const auth = await verifyAccessToken(request);
    const { searchParams } = new URL(request.url);
    const action = searchParams.get("action");

    const db = await getDb();

    if (action === "my_listings" && auth) {
      const result = db.exec(
        `
        SELECT hl.*, u.username as seller_username, u.display_name as seller_display_name, u.avatar_url as seller_avatar_url
        FROM handle_listings hl
        JOIN users u ON hl.seller_id = u.id
        WHERE hl.seller_id = ?
        ORDER BY hl.created_at DESC, hl.id DESC
        LIMIT ? OFFSET ?
      `,
        [
          auth.userId,
          parseBoundedInt(searchParams.get("limit"), 1000, 1, 1000),
          parseBoundedInt(searchParams.get("offset"), 0, 0, 1000000),
        ],
      );

      const listings =
        result.length > 0
          ? result[0].values.map((row) => {
              const obj: Record<string, unknown> = {};
              result[0].columns.forEach((col, i) => (obj[col] = row[i]));
              return obj as unknown as HandleListing;
            })
          : [];

      return NextResponse.json({ listings });
    }

    const sortBy = searchParams.get("sort") || "newest";
    const minPrice = searchParams.get("minPrice");
    const maxPrice = searchParams.get("maxPrice");
    const search = searchParams.get("search");

    let query = `
      SELECT hl.*, u.username as seller_username, u.display_name as seller_display_name, u.avatar_url as seller_avatar_url
      FROM handle_listings hl
      JOIN users u ON hl.seller_id = u.id
      WHERE hl.status = 'active'
    `;
    const params: (string | number)[] = [];

    if (minPrice) {
      query += ` AND hl.price >= ?`;
      params.push(parseInt(minPrice));
    }
    if (maxPrice) {
      query += ` AND hl.price <= ?`;
      params.push(parseInt(maxPrice));
    }
    if (search) {
      query += ` AND hl.username LIKE ?`;
      params.push(`%${search}%`);
    }

    switch (sortBy) {
      case "price_asc":
        query += ` ORDER BY hl.price ASC`;
        break;
      case "price_desc":
        query += ` ORDER BY hl.price DESC`;
        break;
      case "oldest":
        query += ` ORDER BY hl.created_at ASC`;
        break;
      default:
        query += ` ORDER BY hl.created_at DESC`;
    }

    query += `, hl.id DESC LIMIT ? OFFSET ?`;
    params.push(
      parseBoundedInt(searchParams.get("limit"), 50, 1, 200),
      parseBoundedInt(searchParams.get("offset"), 0, 0, 1000000),
    );

    const result = db.exec(query, params);
    const listings =
      result.length > 0
        ? result[0].values.map((row) => {
            const obj: Record<string, unknown> = {};
            result[0].columns.forEach((col, i) => (obj[col] = row[i]));
            return obj as unknown as HandleListing;
          })
        : [];

    return NextResponse.json({ listings });
  } catch (error) {
    console.error("Handle market GET error:", error);
    return NextResponse.json({ error: "サーバーエラー" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const csrfError = requireCSRF(request);
    if (csrfError) return csrfError;

    const auth = await verifyAccessToken(request);
    if (!auth) {
      return NextResponse.json({ error: "認証が必要です" }, { status: 401 });
    }

    const rateLimit = checkRateLimit(`handles:${auth.userId}`, {
      windowMs: 60 * 1000,
      maxRequests: 10,
    });
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: "ハンドル操作の回数が多すぎます。しばらく待ってから再試行してください。" },
        { status: 429 },
      );
    }

    const body = await readJsonSafe(request);
    const { action, listingId, price, description } = body;

    const db = await getDb();

    if (action === "buy") {
      if (!listingId) {
        return NextResponse.json({ error: "出品IDが必要です" }, { status: 400 });
      }
      if (typeof listingId !== "number" || !Number.isInteger(listingId) || listingId <= 0) {
        return NextResponse.json({ error: "出品IDが不正です" }, { status: 400 });
      }

      const releasePurchaseLock = await acquireKeyedLock(`purchase:${auth.userId}`);
      let releaseHandleMarketLock: (() => void) | null = null;
      try {
        releaseHandleMarketLock = await acquireKeyedLock("handle-market");

        const idem = await checkIdempotency(
          request,
          auth.userId,
          "handle_purchase",
          body,
          (message, status, code) =>
            NextResponse.json({ error: message, ...(code ? { code } : {}) }, { status }),
        );
        if (idem.kind === "response") return idem.response;

        const listingResult = db.exec(
          `
        SELECT hl.*, u.username as current_username
        FROM handle_listings hl
        JOIN users u ON hl.seller_id = u.id
        WHERE hl.id = ? AND hl.status = 'active'
      `,
          [listingId],
        );

        if (listingResult.length === 0 || listingResult[0].values.length === 0) {
          const existingListing = db.exec(`SELECT status FROM handle_listings WHERE id = ?`, [
            listingId,
          ]);
          const existingStatus =
            existingListing.length > 0 && existingListing[0].values.length > 0
              ? String(existingListing[0].values[0][0])
              : null;
          if (existingStatus === "sold") {
            return NextResponse.json({ error: "この出品は既に売却済みです" }, { status: 409 });
          }
          if (existingStatus === "processing") {
            return NextResponse.json({ error: "この出品は現在購入処理中です" }, { status: 409 });
          }
          return NextResponse.json({ error: "出品が見つかりません" }, { status: 404 });
        }

        const cols = listingResult[0].columns;
        const row = listingResult[0].values[0];
        const listing: Record<string, unknown> = {};
        cols.forEach((col, i) => (listing[col] = row[i]));

        const sellerId = listing.seller_id as number;
        const handleUsername = listing.username as string;
        const handlePrice = listing.price as number;

        if (sellerId === auth.userId) {
          return NextResponse.json({ error: "自分の出品は購入できません" }, { status: 400 });
        }
        {
          const { isBlockedBetween } = await import("@/lib/privacy");
          if (await isBlockedBetween(auth.userId, sellerId)) {
            return NextResponse.json(
              { error: "ブロック関係の相手のハンドルは購入できません" },
              { status: 403 },
            );
          }
        }

        const sellerNameResult = db.exec(`SELECT username FROM users WHERE id = ?`, [sellerId]);
        const sellerCurrentUsername =
          sellerNameResult.length > 0 && sellerNameResult[0].values.length > 0
            ? String(sellerNameResult[0].values[0][0])
            : null;
        if (
          !sellerCurrentUsername ||
          sellerCurrentUsername.toLowerCase() !== handleUsername.toLowerCase()
        ) {
          return NextResponse.json(
            {
              error:
                "この出品は無効です（売り手のユーザー名が変更されています）。出品者に再出品を依頼してください",
            },
            { status: 409 },
          );
        }

        const holderResult = db.exec(`SELECT id FROM users WHERE LOWER(username) = ? AND id != ?`, [
          handleUsername.toLowerCase(),
          sellerId,
        ]);
        if (holderResult.length > 0 && holderResult[0].values.length > 0) {
          return NextResponse.json(
            { error: "このハンドルは既に他のユーザーが使用しています" },
            { status: 409 },
          );
        }

        const wallet = await getOrCreateWallet(auth.userId);
        if (wallet.balance < handlePrice) {
          return NextResponse.json(
            {
              error: `残高が不足しています（必要: ${handlePrice}コイン、残高: ${wallet.balance}コイン）`,
            },
            { status: 400 },
          );
        }

        const buyerResult = db.exec(`SELECT username FROM users WHERE id = ?`, [auth.userId]);
        if (buyerResult.length === 0) {
          return NextResponse.json({ error: "ユーザーが見つかりません" }, { status: 404 });
        }
        const buyerCurrentUsername = buyerResult[0].values[0][0] as string;

        const feePercent = handleFeePercent(
          db,
          sellerId,
          HANDLE_MARKET_CONFIG.PLATFORM_FEE_PERCENT,
        );
        const platformFee = Math.floor((handlePrice * feePercent) / 100);
        const sellerReceives = handlePrice - platformFee;

        const claimed = db.exec(
          `
        UPDATE handle_listings
        SET status = 'processing', buyer_id = ?, updated_at = datetime('now')
        WHERE id = ? AND status = 'active'
        RETURNING id
      `,
          [auth.userId, listingId],
        );
        if (claimed.length === 0 || claimed[0].values.length !== 1) {
          return NextResponse.json(
            { error: "この出品は現在購入処理中か、既に売却済みです" },
            { status: 409 },
          );
        }

        let spent = false;
        let credited = false;
        let swapAttempted = false;
        let swapCompleted = false;
        let cancelledListingIds: number[] = [];

        let refundAmount = handlePrice;
        let reverseAmount = sellerReceives;
        const listingTxNet = (userId: number, type: string): number => {
          const result = db.exec(
            `SELECT COALESCE(SUM(amount), 0) FROM transactions WHERE user_id = ? AND type = ? AND related_post_id = ?`,
            [userId, type, listingId],
          );
          return result.length > 0 && result[0].values.length > 0
            ? Number(result[0].values[0][0])
            : 0;
        };

        const resetListingToActive = async (): Promise<boolean> => {
          try {
            db.run(
              `UPDATE handle_listings SET status = 'active', buyer_id = NULL, updated_at = datetime('now') WHERE id = ? AND status IN ('processing', 'sold')`,
              [listingId],
            );
            await saveDb();
            return true;
          } catch (resetError) {
            console.error("Handle listing reset error:", resetError);
            return false;
          }
        };

        const refundBuyer = async (): Promise<boolean> => {
          if (!spent) return true;
          try {
            await refundSpentCoins(
              auth.userId,
              refundAmount,
              SHOP_TRANSACTION_TYPES.HANDLE_PURCHASE,
              `ハンドル「@${handleUsername}」購入失敗の返金`,
              sellerId,
              listingId,
            );
            spent = false;
            return true;
          } catch (refundError) {
            console.error("Handle buyer refund error:", refundError);
            return false;
          }
        };

        const reverseSeller = async (): Promise<boolean> => {
          if (!credited) return true;
          try {
            await reverseEarnedCoins(
              sellerId,
              reverseAmount,
              SHOP_TRANSACTION_TYPES.HANDLE_SALE,
              `ハンドル「@${handleUsername}」売却失敗の返金`,
              auth.userId,
              listingId,
            );
            credited = false;
            return true;
          } catch (reverseError) {
            console.error("Handle seller reversal error:", reverseError);
            return false;
          }
        };

        const restoreUsernames = (): boolean => {
          try {
            db.run(`UPDATE users SET username = ? WHERE id = ?`, [sellerCurrentUsername, sellerId]);
            db.run(`UPDATE users SET username = ? WHERE id = ?`, [
              buyerCurrentUsername,
              auth.userId,
            ]);
            return true;
          } catch (restoreError) {
            console.error("Handle username restore error:", restoreError);
            return false;
          }
        };

        try {
          const spendResult = await spendCoins(
            auth.userId,
            handlePrice,
            SHOP_TRANSACTION_TYPES.HANDLE_PURCHASE,
            `ハンドル「@${handleUsername}」を購入`,
            sellerId,
            listingId,
            { unlockedOnly: true },
          );
          if (!spendResult.success) {
            await resetListingToActive();
            return NextResponse.json(
              { error: spendResult.error || "残高が不足しています" },
              { status: 400 },
            );
          }
          spent = true;

          await addCoins(
            sellerId,
            sellerReceives,
            SHOP_TRANSACTION_TYPES.HANDLE_SALE,
            `ハンドル「@${handleUsername}」を売却（手数料${platformFee}コイン）`,
            auth.userId,
            listingId,
          );
          credited = true;

          swapAttempted = true;
          const tempUsername = `_sold_${Date.now()}_${sellerId}`;
          db.run(`UPDATE users SET username = ? WHERE id = ?`, [tempUsername, sellerId]);
          db.run(`UPDATE users SET username = ? WHERE id = ?`, [handleUsername, auth.userId]);
          db.run(`UPDATE users SET username = ? WHERE id = ?`, [buyerCurrentUsername, sellerId]);
          swapAttempted = false;
          swapCompleted = true;

          db.run(
            `
          UPDATE handle_listings 
          SET status = 'sold', buyer_id = ?, sold_at = datetime('now'), updated_at = datetime('now')
          WHERE id = ? AND status = 'processing'
        `,
            [auth.userId, listingId],
          );

          const otherActive = db.exec(
            `SELECT id FROM handle_listings WHERE seller_id = ? AND status = 'active'`,
            [auth.userId],
          );
          cancelledListingIds =
            otherActive.length > 0 ? otherActive[0].values.map((row) => Number(row[0])) : [];
          db.run(
            `
          UPDATE handle_listings SET status = 'cancelled', updated_at = datetime('now')
          WHERE seller_id = ? AND status = 'active'
        `,
            [auth.userId],
          );

          await saveDb();
          {
            const { createNotification } = await import("@/lib/models/notification");
            await createNotification(sellerId, auth.userId, "handle_sale", undefined, undefined, {
              data: {
                handle: handleUsername,
                price: handlePrice,
                received: sellerReceives,
                fee: platformFee,
              },
            });
          }

          return await storeIdempotentResult(idem, auth.userId, "handle_purchase", 200, {
            success: true,
            message: `ハンドル「@${handleUsername}」を購入しました！あなたの新しいユーザー名は @${handleUsername} です。`,
            newUsername: handleUsername,
            oldUsername: buyerCurrentUsername,
          });
        } catch (operationError) {
          console.error("Handle purchase operation error:", operationError);

          const purchaseNet = listingTxNet(auth.userId, SHOP_TRANSACTION_TYPES.HANDLE_PURCHASE);
          const saleNet = listingTxNet(sellerId, SHOP_TRANSACTION_TYPES.HANDLE_SALE);
          spent = purchaseNet < 0;
          credited = saleNet > 0;
          refundAmount = Math.abs(purchaseNet);
          reverseAmount = saleNet;

          const restored = swapAttempted || swapCompleted ? restoreUsernames() : true;
          const refunded = await refundBuyer();
          const reversed = await reverseSeller();

          if (cancelledListingIds.length > 0) {
            try {
              const placeholders = cancelledListingIds.map(() => "?").join(",");
              db.run(
                `UPDATE handle_listings SET status = 'active', updated_at = datetime('now') WHERE id IN (${placeholders}) AND status = 'cancelled'`,
                cancelledListingIds,
              );
            } catch (restoreListingsError) {
              console.error("Handle cancelled listings restore error:", restoreListingsError);
            }
          }

          if (restored && refunded && reversed) {
            await resetListingToActive();
            return NextResponse.json(
              { error: "購入処理に失敗しました。コインは返金されました" },
              { status: 500 },
            );
          }

          console.error(
            "Handle purchase rollback incomplete; leaving listing processing for recovery",
            {
              listingId,
              restored,
              refunded,
              reversed,
            },
          );
          try {
            await saveDb();
          } catch (saveError) {
            console.error("Handle rollback save error:", saveError);
          }
          return NextResponse.json(
            {
              error:
                "購入処理に失敗しました。返金処理にも失敗したため、管理者にお問い合わせください",
            },
            { status: 500 },
          );
        }
      } finally {
        releaseHandleMarketLock?.();
        releasePurchaseLock();
      }
    }

    if (
      typeof price !== "number" ||
      !Number.isInteger(price) ||
      price < HANDLE_MARKET_CONFIG.MIN_PRICE ||
      price > HANDLE_MARKET_CONFIG.MAX_PRICE
    ) {
      return NextResponse.json(
        {
          error: `価格は${HANDLE_MARKET_CONFIG.MIN_PRICE}〜${HANDLE_MARKET_CONFIG.MAX_PRICE}コインの整数で設定してください`,
        },
        { status: 400 },
      );
    }

    if (description !== undefined && description !== null && typeof description !== "string") {
      return NextResponse.json({ error: "説明文は文字列で指定してください" }, { status: 400 });
    }

    if (
      typeof description === "string" &&
      description.length > HANDLE_MARKET_CONFIG.MAX_DESCRIPTION_LENGTH
    ) {
      return NextResponse.json(
        {
          error: `説明文は${HANDLE_MARKET_CONFIG.MAX_DESCRIPTION_LENGTH}文字以内で入力してください`,
        },
        { status: 400 },
      );
    }

    const releaseHandleMarketLock = await acquireKeyedLock("handle-market");
    try {
      const userResult = db.exec(
        `
      SELECT username, created_at FROM users WHERE id = ?
    `,
        [auth.userId],
      );

      if (userResult.length === 0 || userResult[0].values.length === 0) {
        return NextResponse.json({ error: "ユーザーが見つかりません" }, { status: 404 });
      }

      const username = userResult[0].values[0][0] as string;
      const createdAt = parseDbDate(userResult[0].values[0][1] as string);
      const accountAgeDays = Math.floor((Date.now() - createdAt.getTime()) / (1000 * 60 * 60 * 24));

      if (accountAgeDays < HANDLE_MARKET_CONFIG.MIN_ACCOUNT_AGE_DAYS) {
        return NextResponse.json(
          {
            error: `アカウント作成から${HANDLE_MARKET_CONFIG.MIN_ACCOUNT_AGE_DAYS}日以上経過している必要があります`,
          },
          { status: 400 },
        );
      }

      if (username.length < HANDLE_MARKET_CONFIG.MIN_USERNAME_LENGTH) {
        return NextResponse.json(
          {
            error: `ユーザー名は${HANDLE_MARKET_CONFIG.MIN_USERNAME_LENGTH}文字以上である必要があります`,
          },
          { status: 400 },
        );
      }

      const existingResult = db.exec(
        `
      SELECT id FROM handle_listings WHERE seller_id = ? AND status = 'active'
    `,
        [auth.userId],
      );

      if (existingResult.length > 0 && existingResult[0].values.length > 0) {
        return NextResponse.json({ error: "既に出品中のハンドルがあります" }, { status: 400 });
      }

      db.run(`DELETE FROM handle_listings WHERE username = ? AND status != 'active'`, [username]);

      try {
        db.run(
          `
        INSERT INTO handle_listings (seller_id, username, price, description)
        VALUES (?, ?, ?, ?)
      `,
          [auth.userId, username, price, description || null],
        );
      } catch (insertError) {
        console.error("Handle listing insert error:", insertError);
        return NextResponse.json({ error: "このハンドルは既に出品されています" }, { status: 409 });
      }

      await saveDb();

      return NextResponse.json({
        success: true,
        message: `ハンドル「@${username}」を${price.toLocaleString()}コインで出品しました`,
      });
    } finally {
      releaseHandleMarketLock();
    }
  } catch (error) {
    console.error("Handle market POST error:", error);
    return NextResponse.json({ error: "サーバーエラー" }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const csrfError = requireCSRF(request);
    if (csrfError) return csrfError;

    const auth = await verifyAccessToken(request);
    if (!auth) {
      return NextResponse.json({ error: "認証が必要です" }, { status: 401 });
    }

    const rateLimit = checkRateLimit(`handles:${auth.userId}`, {
      windowMs: 60 * 1000,
      maxRequests: 10,
    });
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: "ハンドル操作の回数が多すぎます。しばらく待ってから再試行してください。" },
        { status: 429 },
      );
    }

    const { searchParams } = new URL(request.url);
    const listingId = searchParams.get("id");

    const listingIdNum = parseStrictId(listingId);
    if (listingIdNum === null) {
      return NextResponse.json({ error: "出品IDが必要です" }, { status: 400 });
    }

    const releaseMarketLock = await acquireKeyedLock("handle-market");
    try {
      const db = await getDb();

      const result = db.exec(
        `
        SELECT * FROM handle_listings WHERE id = ? AND seller_id = ? AND status = 'active'
      `,
        [listingIdNum, auth.userId],
      );

      if (result.length === 0 || result[0].values.length === 0) {
        return NextResponse.json({ error: "出品が見つかりません" }, { status: 404 });
      }

      db.run(
        `
        UPDATE handle_listings SET status = 'cancelled', updated_at = datetime('now') WHERE id = ? AND status = 'active'
      `,
        [listingIdNum],
      );

      await saveDb();

      return NextResponse.json({
        success: true,
        message: "出品を取り消しました",
      });
    } finally {
      releaseMarketLock();
    }
  } catch (error) {
    console.error("Handle market DELETE error:", error);
    return NextResponse.json({ error: "サーバーエラー" }, { status: 500 });
  }
}
