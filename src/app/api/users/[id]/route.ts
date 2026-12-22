import { NextRequest, NextResponse } from "next/server";

import { getDb, saveDb } from "@/lib/db";
import { purgeUserData } from "@/lib/dbCleanup";
import { acquireKeyedLock } from "@/lib/locks";
import { verifyAccessToken } from "@/lib/middleware/auth";
import { readJsonSafe } from "@/lib/middleware/readJsonSafe";
import { rewardProfileComplete } from "@/lib/models/rewards";
import { checkRateLimit } from "@/lib/rateLimit";
import { isReservedPath } from "@/lib/reservedRoutes";
import { isValidDisplayName, isValidUrl, isValidUsername, sanitizeContent } from "@/lib/sanitize";
import { deleteUploadIfUnused } from "@/lib/uploadCleanup";
import { collectUserUploadUrls, purgeUserUploads } from "@/lib/uploadCleanup";

const userCache = new Map<number, { data: Record<string, unknown>; timestamp: number }>();
const USER_CACHE_TTL = 10 * 1000;

function validateId(id: string): number | null {
  if (!/^[0-9]+$/.test(id)) return null;
  const num = Number.parseInt(id, 10);
  if (!Number.isSafeInteger(num) || num <= 0) return null;
  return num;
}

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { requireCSRF } = await import("@/lib/middleware/auth");
    const csrfError = requireCSRF(request);
    if (csrfError) return csrfError;

    const authUser = await verifyAccessToken(request);
    if (!authUser) {
      return NextResponse.json({ error: "認証が必要です" }, { status: 401 });
    }

    const { id } = await params;
    const userId = validateId(id);
    if (!userId) {
      return NextResponse.json({ error: "Invalid user ID" }, { status: 400 });
    }

    if (authUser.userId !== userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
    }

    const body = await readJsonSafe(request);
    const { display_name, bio, avatar_url, header_url, location, website, birth_date } = body;

    const textFields: Record<string, unknown> = {
      display_name,
      bio,
      avatar_url,
      header_url,
      location,
      website,
      birth_date,
    };
    for (const [fieldName, fieldValue] of Object.entries(textFields)) {
      if (fieldValue !== undefined && fieldValue !== null && typeof fieldValue !== "string") {
        return NextResponse.json(
          { error: `${fieldName} は文字列で指定してください` },
          { status: 400 },
        );
      }
    }

    const db = await getDb();

    const userCheck = db.exec(
      "SELECT id, avatar_url, header_url, username FROM users WHERE id = ?",
      [userId],
    );
    if (userCheck.length === 0 || userCheck[0].values.length === 0) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    const currentUsername = userCheck[0].values[0][3] as string;
    const requestedUsername =
      body.username !== undefined && typeof body.username === "string"
        ? body.username.toLowerCase()
        : null;

    const updates: string[] = [];
    const values: (string | number | null)[] = [];

    if (body.username !== undefined) {
      const newUsername = body.username;
      if (!isValidUsername(newUsername)) {
        return NextResponse.json(
          { error: "ユーザー名は1〜20文字の英数字とアンダースコアのみ使用できます" },
          { status: 400 },
        );
      }
      if (isReservedPath(newUsername)) {
        return NextResponse.json({ error: "このユーザー名は使用できません" }, { status: 400 });
      }
      const normalizedUsername = newUsername.toLowerCase();
      const existingUser = db.exec("SELECT id FROM users WHERE LOWER(username) = ? AND id != ?", [
        normalizedUsername,
        userId,
      ]);
      if (existingUser.length > 0 && existingUser[0].values.length > 0) {
        return NextResponse.json(
          { error: "このユーザー名は既に使用されています" },
          { status: 400 },
        );
      }
      updates.push("username = ?");
      values.push(normalizedUsername);
    }

    if (display_name !== undefined) {
      if (display_name && !isValidDisplayName(display_name)) {
        return NextResponse.json({ error: "Invalid display name" }, { status: 400 });
      }
      updates.push("display_name = ?");
      values.push(display_name || null);
    }

    if (bio !== undefined) {
      const { bioLimit } = await import("@/lib/models/shop");
      const maxBio = bioLimit(db, userId);
      const sanitizedBio = bio ? sanitizeContent(bio) : null;
      if (sanitizedBio && sanitizedBio.length > maxBio) {
        return NextResponse.json({ error: `bio は${maxBio}文字以内です` }, { status: 400 });
      }
      updates.push("bio = ?");
      values.push(sanitizedBio);
    }

    if (avatar_url !== undefined) {
      if (avatar_url && typeof avatar_url !== "string") {
        return NextResponse.json({ error: "Invalid avatar URL" }, { status: 400 });
      }
      if (avatar_url && avatar_url.length > 2048) {
        return NextResponse.json({ error: "画像URLが長すぎます" }, { status: 400 });
      }
      if (
        avatar_url &&
        !avatar_url.startsWith("/uploads/") &&
        !avatar_url.startsWith("/api/uploads/") &&
        !avatar_url.startsWith("http://") &&
        !avatar_url.startsWith("https://")
      ) {
        return NextResponse.json({ error: "Invalid avatar URL" }, { status: 400 });
      }
      updates.push("avatar_url = ?");
      values.push(avatar_url || null);
    }

    if (header_url !== undefined) {
      if (header_url && typeof header_url !== "string") {
        return NextResponse.json({ error: "Invalid header URL" }, { status: 400 });
      }
      if (header_url && header_url.length > 2048) {
        return NextResponse.json({ error: "画像URLが長すぎます" }, { status: 400 });
      }
      if (
        header_url &&
        !header_url.startsWith("/uploads/") &&
        !header_url.startsWith("/api/uploads/") &&
        !header_url.startsWith("http://") &&
        !header_url.startsWith("https://")
      ) {
        return NextResponse.json({ error: "Invalid header URL" }, { status: 400 });
      }
      updates.push("header_url = ?");
      values.push(header_url || null);
    }

    if (location !== undefined) {
      const sanitizedLocation = location ? sanitizeContent(location).slice(0, 30) : null;
      updates.push("location = ?");
      values.push(sanitizedLocation);
    }

    if (website !== undefined) {
      if (website && !isValidUrl(website)) {
        return NextResponse.json({ error: "Invalid website URL" }, { status: 400 });
      }
      updates.push("website = ?");
      values.push(website || null);
    }

    if (birth_date !== undefined) {
      if (birth_date && !/^\d{4}-\d{2}-\d{2}$/.test(birth_date)) {
        return NextResponse.json({ error: "Invalid birth date format" }, { status: 400 });
      }
      updates.push("birth_date = ?");
      values.push(birth_date || null);
    }

    if (body.is_private !== undefined) {
      if (typeof body.is_private !== "boolean") {
        return NextResponse.json(
          { error: "is_private は真偽値で指定してください" },
          { status: 400 },
        );
      }
      updates.push("is_private = ?");
      values.push(body.is_private ? 1 : 0);
    }

    if (body.dm_setting !== undefined) {
      const validSettings = ["everyone", "following", "none"];
      if (!validSettings.includes(body.dm_setting)) {
        return NextResponse.json({ error: "Invalid DM setting" }, { status: 400 });
      }
      updates.push("dm_setting = ?");
      values.push(body.dm_setting);
    }

    for (const flagKey of ["show_read_receipts", "filter_low_quality"] as const) {
      const flagValue = body[flagKey];
      if (flagValue === undefined) continue;
      if (typeof flagValue !== "boolean" && flagValue !== 0 && flagValue !== 1) {
        return NextResponse.json(
          { error: flagKey + " は真偽値で指定してください" },
          { status: 400 },
        );
      }
      updates.push(flagKey + " = ?");
      values.push(flagValue ? 1 : 0);
    }

    if (updates.length === 0) {
      return NextResponse.json({ error: "No fields to update" }, { status: 400 });
    }

    values.push(userId);

    let releaseHandleMarketLock: (() => void) | null = null;
    try {
      if (requestedUsername !== null) {
        releaseHandleMarketLock = await acquireKeyedLock("handle-market");

        const currentRow = db.exec("SELECT username FROM users WHERE id = ?", [userId]);
        const liveUsername =
          currentRow.length > 0 && currentRow[0].values.length > 0
            ? (currentRow[0].values[0][0] as string)
            : currentUsername;
        const changed = requestedUsername !== liveUsername;

        if (changed) {
          const duplicate = db.exec("SELECT id FROM users WHERE LOWER(username) = ? AND id != ?", [
            requestedUsername,
            userId,
          ]);
          if (duplicate.length > 0 && duplicate[0].values.length > 0) {
            return NextResponse.json(
              { error: "このユーザー名は既に使用されています" },
              { status: 400 },
            );
          }

          const activeListing = db.exec(
            "SELECT id FROM handle_listings WHERE seller_id = ? AND status IN ('active', 'processing') LIMIT 1",
            [userId],
          );
          if (activeListing.length > 0 && activeListing[0].values.length > 0) {
            return NextResponse.json(
              {
                error:
                  "出品中または購入処理中のハンドルがあるため、ユーザー名を変更できません。先に出品を取り消してください",
              },
              { status: 409 },
            );
          }
        }
      }

      db.run(`UPDATE users SET ${updates.join(", ")} WHERE id = ?`, values);
      await saveDb();
    } catch (updateError) {
      if (String(updateError).includes("UNIQUE constraint failed: users.username")) {
        return NextResponse.json(
          { error: "このユーザー名は既に使用されています" },
          { status: 400 },
        );
      }
      throw updateError;
    } finally {
      releaseHandleMarketLock?.();
    }

    if (avatar_url !== undefined) {
      await deleteUploadIfUnused(db, userCheck[0].values[0][1] as string | null);
    }
    if (header_url !== undefined) {
      await deleteUploadIfUnused(db, userCheck[0].values[0][2] as string | null);
    }

    await rewardProfileComplete(userId);

    userCache.delete(userId);
    if (body.is_private !== undefined) {
      const { invalidateTrendsCache } = await import("@/lib/trendsCache");
      invalidateTrendsCache();
    }

    const result = db.exec(
      "SELECT id, username, display_name, bio, avatar_url, header_url, location, website, birth_date, created_at FROM users WHERE id = ?",
      [userId],
    );

    if (result.length === 0 || result[0].values.length === 0) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    const columns = result[0].columns;
    const row = result[0].values[0];
    const user: Record<string, unknown> = {};
    columns.forEach((col, idx) => {
      user[col] = row[idx];
    });

    return NextResponse.json({ success: true, user });
  } catch (error) {
    console.error("Update user error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const userId = validateId(id);
    if (!userId) {
      return NextResponse.json({ error: "Invalid user ID" }, { status: 400 });
    }

    const authUser = await verifyAccessToken(request);
    const isOwner = authUser?.userId === userId;

    if (authUser && !isOwner) {
      const { isBlockedBetween } = await import("@/lib/privacy");
      if (await isBlockedBetween(authUser.userId, userId)) {
        return NextResponse.json({ error: "このアカウントは表示できません" }, { status: 403 });
      }
    }

    if (!isOwner) {
      const { isSuspendedUser } = await import("@/lib/privacy");
      if (await isSuspendedUser(userId)) {
        return NextResponse.json({ error: "User not found" }, { status: 404 });
      }
    }

    const withOwnerFields = async (data: Record<string, unknown>) => {
      if (!isOwner) return data;
      const db = await getDb();
      const r = db.exec(
        "SELECT account_number, dm_setting, show_read_receipts, filter_low_quality, totp_enabled FROM users WHERE id = ?",
        [userId],
      );
      if (r.length === 0 || r[0].values.length === 0) return data;
      const row = r[0].values[0];
      return {
        ...data,
        account_number: row[0] ?? null,
        dm_setting: row[1] ?? "everyone",
        show_read_receipts: row[2] ?? 1,
        filter_low_quality: row[3] ?? 1,
        totp_enabled: row[4] ?? 0,
      };
    };

    const now = Date.now();
    const cached = userCache.get(userId);
    if (cached && now - cached.timestamp < USER_CACHE_TTL) {
      return NextResponse.json(await withOwnerFields(cached.data));
    }

    const db = await getDb();
    const result = db.exec(
      "SELECT id, username, display_name, bio, avatar_url, header_url, location, website, is_private, is_verified, created_at FROM users WHERE id = ?",
      [userId],
    );

    if (result.length === 0 || result[0].values.length === 0) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    const columns = result[0].columns;
    const row = result[0].values[0];
    const user: Record<string, unknown> = {};
    columns.forEach((col, idx) => {
      user[col] = row[idx];
    });

    const followingResult = db.exec("SELECT COUNT(*) as count FROM follows WHERE follower_id = ?", [
      userId,
    ]);
    const followersResult = db.exec(
      "SELECT COUNT(*) as count FROM follows WHERE following_id = ?",
      [userId],
    );

    user.following_count =
      followingResult.length > 0 && followingResult[0].values.length > 0
        ? followingResult[0].values[0][0]
        : 0;
    user.followers_count =
      followersResult.length > 0 && followersResult[0].values.length > 0
        ? followersResult[0].values[0][0]
        : 0;

    userCache.set(userId, { data: user, timestamp: now });

    if (userCache.size > 100) {
      const entries = Array.from(userCache.entries());
      entries.sort((a, b) => a[1].timestamp - b[1].timestamp);
      entries.slice(0, 50).forEach(([key]) => userCache.delete(key));
    }

    return NextResponse.json(await withOwnerFields(user));
  } catch (error) {
    console.error("Get user error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

import bcrypt from "bcryptjs";

import { addPepper, isPepperConfigured } from "@/lib/crypto";

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { requireCSRF } = await import("@/lib/middleware/auth");
    const csrfError = requireCSRF(request);
    if (csrfError) return csrfError;

    const authUser = await verifyAccessToken(request);
    if (!authUser) {
      return NextResponse.json({ error: "認証が必要です" }, { status: 401 });
    }

    const { id } = await params;
    const userId = validateId(id);
    if (!userId) {
      return NextResponse.json({ error: "Invalid user ID" }, { status: 400 });
    }

    if (authUser.userId !== userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
    }

    const rateLimit = checkRateLimit(`account-delete:${authUser.userId}`, {
      windowMs: 15 * 60 * 1000,
      maxRequests: 5,
    });
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: "試行回数が多すぎます。しばらく待ってから再試行してください" },
        { status: 429 },
      );
    }

    const body = await readJsonSafe(request);
    const { password } = body;

    if (!password) {
      return NextResponse.json({ error: "パスワードが必要です" }, { status: 400 });
    }

    const db = await getDb();

    const result = db.exec("SELECT id, password FROM users WHERE id = ?", [userId]);
    if (result.length === 0 || result[0].values.length === 0) {
      return NextResponse.json({ error: "ユーザーが見つかりません" }, { status: 404 });
    }

    const storedPassword = result[0].values[0][1] as string;

    let isValid = false;
    if (isPepperConfigured()) {
      isValid = await bcrypt.compare(addPepper(password), storedPassword);
    }
    if (!isValid) {
      isValid = await bcrypt.compare(password, storedPassword);
    }

    if (!isValid) {
      return NextResponse.json({ error: "パスワードが正しくありません" }, { status: 400 });
    }

    const uploadUrls = collectUserUploadUrls(db, userId);
    purgeUserData(db, userId);
    db.run("DELETE FROM users WHERE id = ?", [userId]);
    userCache.delete(userId);
    await purgeUserUploads(db, userId, uploadUrls);

    await saveDb();

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Delete user error:", error);
    return NextResponse.json({ error: "アカウントの削除に失敗しました" }, { status: 500 });
  }
}
