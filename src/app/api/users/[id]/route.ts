import { NextRequest, NextResponse } from "next/server";
import { getDb, saveDb } from "@/lib/db";
import { isValidDisplayName, isValidUrl, isValidUsername, sanitizeContent } from "@/lib/sanitize";
import { verifyAccessToken } from "@/lib/middleware/auth";

// ユーザーキャッシュ（10秒間有効）- プロフィール更新の反映を早くするため短縮
const userCache = new Map<number, { data: Record<string, unknown>; timestamp: number }>();
const USER_CACHE_TTL = 10 * 1000;

// 数値IDの検証ヘルパー
function validateId(id: string): number | null {
  const num = parseInt(id);
  if (isNaN(num) || num <= 0) return null;
  return num;
}

// ユーザー情報を更新
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    // CSRF検証
    const { requireCSRF } = await import("@/lib/middleware/auth");
    const csrfError = requireCSRF(request);
    if (csrfError) return csrfError;
    
    // JWTトークンから認証済みユーザーを取得
    const authUser = await verifyAccessToken(request);
    if (!authUser) {
      return NextResponse.json({ error: "認証が必要です" }, { status: 401 });
    }

    const { id } = await params;
    const userId = validateId(id);
    if (!userId) {
      return NextResponse.json({ error: "Invalid user ID" }, { status: 400 });
    }

    // 認証済みユーザーと一致するか確認
    if (authUser.userId !== userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
    }

    const body = await request.json();
    const { display_name, bio, avatar_url, header_url, location, website, birth_date } = body;

    const db = await getDb();

    // ユーザーが存在するか確認
    const userCheck = db.exec("SELECT id FROM users WHERE id = ?", [userId]);
    if (userCheck.length === 0 || userCheck[0].values.length === 0) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    // 更新するフィールドを構築
    const updates: string[] = [];
    const values: (string | number | null)[] = [];

    // ユーザー名（ID）の変更
    if (body.username !== undefined) {
      const newUsername = body.username;
      if (!isValidUsername(newUsername)) {
        return NextResponse.json({ error: "ユーザー名は1〜20文字の英数字とアンダースコアのみ使用できます" }, { status: 400 });
      }
      // 小文字に正規化
      const normalizedUsername = newUsername.toLowerCase();
      // 重複チェック（自分以外）
      const existingUser = db.exec(
        "SELECT id FROM users WHERE LOWER(username) = ? AND id != ?",
        [normalizedUsername, userId]
      );
      if (existingUser.length > 0 && existingUser[0].values.length > 0) {
        return NextResponse.json({ error: "このユーザー名は既に使用されています" }, { status: 400 });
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
      // bioのサニタイズと長さ制限
      const sanitizedBio = bio ? sanitizeContent(bio).slice(0, 160) : null;
      updates.push("bio = ?");
      values.push(sanitizedBio);
    }

    if (avatar_url !== undefined) {
      // avatar_urlの検証（内部URLまたは既存の外部URLを許可）
      // 新しいアップロードは /uploads/ で始まる必要がある
      // 既存の外部URL（ミラーアカウントなど）はそのまま保持可能
      if (avatar_url && !avatar_url.startsWith("/uploads/") && !avatar_url.startsWith("http")) {
        return NextResponse.json({ error: "Invalid avatar URL" }, { status: 400 });
      }
      updates.push("avatar_url = ?");
      values.push(avatar_url || null);
    }

    if (header_url !== undefined) {
      // header_urlの検証（内部URLまたは既存の外部URLを許可）
      if (header_url && !header_url.startsWith("/uploads/") && !header_url.startsWith("http")) {
        return NextResponse.json({ error: "Invalid header URL" }, { status: 400 });
      }
      updates.push("header_url = ?");
      values.push(header_url || null);
    }

    if (location !== undefined) {
      // locationのサニタイズと長さ制限
      const sanitizedLocation = location ? sanitizeContent(location).slice(0, 30) : null;
      updates.push("location = ?");
      values.push(sanitizedLocation);
    }

    if (website !== undefined) {
      // websiteのURL検証
      if (website && !isValidUrl(website)) {
        return NextResponse.json({ error: "Invalid website URL" }, { status: 400 });
      }
      updates.push("website = ?");
      values.push(website || null);
    }

    if (birth_date !== undefined) {
      // birth_dateの形式検証
      if (birth_date && !/^\d{4}-\d{2}-\d{2}$/.test(birth_date)) {
        return NextResponse.json({ error: "Invalid birth date format" }, { status: 400 });
      }
      updates.push("birth_date = ?");
      values.push(birth_date || null);
    }

    if (body.is_private !== undefined) {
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

    if (updates.length === 0) {
      return NextResponse.json(
        { error: "No fields to update" },
        { status: 400 }
      );
    }

    values.push(userId);
    db.run(`UPDATE users SET ${updates.join(", ")} WHERE id = ?`, values);

    await saveDb();
    
    // キャッシュを無効化
    userCache.delete(userId);

    // 更新後のユーザー情報を取得
    const result = db.exec(
      "SELECT id, username, display_name, bio, avatar_url, header_url, location, website, birth_date, created_at FROM users WHERE id = ?",
      [userId]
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
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

// ユーザー情報を取得
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const userId = validateId(id);
    if (!userId) {
      return NextResponse.json({ error: "Invalid user ID" }, { status: 400 });
    }

    // キャッシュチェック
    const now = Date.now();
    const cached = userCache.get(userId);
    if (cached && now - cached.timestamp < USER_CACHE_TTL) {
      return NextResponse.json(cached.data);
    }

    const db = await getDb();
    const result = db.exec(
      "SELECT id, username, display_name, bio, avatar_url, header_url, location, website, birth_date, is_private, dm_setting, totp_enabled, is_verified, created_at FROM users WHERE id = ?",
      [userId]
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

    // フォロー数・フォロワー数を取得
    const followingResult = db.exec(
      "SELECT COUNT(*) as count FROM follows WHERE follower_id = ?",
      [userId]
    );
    const followersResult = db.exec(
      "SELECT COUNT(*) as count FROM follows WHERE following_id = ?",
      [userId]
    );
    
    user.following_count = followingResult.length > 0 && followingResult[0].values.length > 0 
      ? followingResult[0].values[0][0] 
      : 0;
    user.followers_count = followersResult.length > 0 && followersResult[0].values.length > 0 
      ? followersResult[0].values[0][0] 
      : 0;

    // キャッシュを更新
    userCache.set(userId, { data: user, timestamp: now });
    
    // 古いキャッシュをクリーンアップ（100件以上の場合）
    if (userCache.size > 100) {
      const entries = Array.from(userCache.entries());
      entries.sort((a, b) => a[1].timestamp - b[1].timestamp);
      entries.slice(0, 50).forEach(([key]) => userCache.delete(key));
    }

    return NextResponse.json(user);
  } catch (error) {
    console.error("Get user error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

import bcrypt from "bcryptjs";
import { addPepper, isPepperConfigured } from "@/lib/crypto";

// ユーザーを削除
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    // CSRF検証
    const { requireCSRF } = await import("@/lib/middleware/auth");
    const csrfError = requireCSRF(request);
    if (csrfError) return csrfError;
    
    // JWTトークンから認証済みユーザーを取得
    const authUser = await verifyAccessToken(request);
    if (!authUser) {
      return NextResponse.json({ error: "認証が必要です" }, { status: 401 });
    }

    const { id } = await params;
    const userId = validateId(id);
    if (!userId) {
      return NextResponse.json({ error: "Invalid user ID" }, { status: 400 });
    }

    // 認証済みユーザーと一致するか確認
    if (authUser.userId !== userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
    }

    const body = await request.json();
    const { password } = body;

    if (!password) {
      return NextResponse.json({ error: "パスワードが必要です" }, { status: 400 });
    }

    const db = await getDb();

    // ユーザーを取得してパスワードを検証
    const result = db.exec("SELECT id, password FROM users WHERE id = ?", [userId]);
    if (result.length === 0 || result[0].values.length === 0) {
      return NextResponse.json({ error: "ユーザーが見つかりません" }, { status: 404 });
    }

    const storedPassword = result[0].values[0][1] as string;
    
    // パスワード検証（Pepper対応）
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

    // 関連データを削除（CASCADE設定があるが念のため）
    db.run("DELETE FROM notifications WHERE user_id = ? OR actor_id = ?", [userId, userId]);
    db.run("DELETE FROM messages WHERE sender_id = ?", [userId]);
    db.run("DELETE FROM conversation_participants WHERE user_id = ?", [userId]);
    db.run("DELETE FROM list_members WHERE user_id = ?", [userId]);
    db.run("DELETE FROM list_followers WHERE user_id = ?", [userId]);
    db.run("DELETE FROM lists WHERE user_id = ?", [userId]);
    db.run("DELETE FROM follows WHERE follower_id = ? OR following_id = ?", [userId, userId]);
    db.run("DELETE FROM bookmarks WHERE user_id = ?", [userId]);
    db.run("DELETE FROM retweets WHERE user_id = ?", [userId]);
    db.run("DELETE FROM likes WHERE user_id = ?", [userId]);
    db.run("DELETE FROM comments WHERE user_id = ?", [userId]);
    db.run("DELETE FROM posts WHERE user_id = ?", [userId]);
    db.run("DELETE FROM users WHERE id = ?", [userId]);

    await saveDb();

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Delete user error:", error);
    return NextResponse.json({ error: "アカウントの削除に失敗しました" }, { status: 500 });
  }
}
