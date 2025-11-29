import { NextRequest, NextResponse } from "next/server";
import { getDb, saveDb } from "@/lib/db";
import bcrypt from "bcryptjs";
import crypto from "crypto";

// OAuth設定
const OAUTH_CONFIG = {
  google: {
    clientId: process.env.GOOGLE_CLIENT_ID,
    clientSecret: process.env.GOOGLE_CLIENT_SECRET,
    authUrl: "https://accounts.google.com/o/oauth2/v2/auth",
    tokenUrl: "https://oauth2.googleapis.com/token",
    userInfoUrl: "https://www.googleapis.com/oauth2/v2/userinfo",
    scope: "email profile",
  },
  discord: {
    clientId: process.env.DISCORD_CLIENT_ID,
    clientSecret: process.env.DISCORD_CLIENT_SECRET,
    authUrl: "https://discord.com/api/oauth2/authorize",
    tokenUrl: "https://discord.com/api/oauth2/token",
    userInfoUrl: "https://discord.com/api/users/@me",
    scope: "identify email",
  },
  twitter: {
    clientId: process.env.TWITTER_CLIENT_ID,
    clientSecret: process.env.TWITTER_CLIENT_SECRET,
    authUrl: "https://twitter.com/i/oauth2/authorize",
    tokenUrl: "https://api.twitter.com/2/oauth2/token",
    userInfoUrl: "https://api.twitter.com/2/users/me?user.fields=profile_image_url,name,username",
    scope: "users.read tweet.read offline.access",
  },
};

type Provider = keyof typeof OAUTH_CONFIG;

// OAuth認証開始
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ provider: string }> }
) {
  const { provider } = await params;
  const { searchParams } = new URL(request.url);
  const action = searchParams.get("action"); // "login" or "callback"
  const code = searchParams.get("code");
  const state = searchParams.get("state");

  if (!isValidProvider(provider)) {
    return NextResponse.json({ error: "Invalid provider" }, { status: 400 });
  }

  const config = OAUTH_CONFIG[provider];

  if (!config.clientId || !config.clientSecret) {
    return NextResponse.json(
      { error: `${provider} OAuth is not configured` },
      { status: 501 }
    );
  }

  const baseUrl = process.env.NEXT_PUBLIC_BASE_URL || "http://localhost:3000";
  const redirectUri = `${baseUrl}/api/auth/oauth/${provider}?action=callback`;

  // 認証開始
  if (action === "login" || !action) {
    const stateToken = crypto.randomBytes(32).toString("hex");
    
    const authParams = new URLSearchParams({
      client_id: config.clientId,
      redirect_uri: redirectUri,
      response_type: "code",
      scope: config.scope,
      state: stateToken,
    });

    // Twitter (X) は PKCE が必要
    if (provider === "twitter") {
      const codeVerifier = crypto.randomBytes(32).toString("base64url");
      const codeChallenge = crypto
        .createHash("sha256")
        .update(codeVerifier)
        .digest("base64url");
      
      authParams.set("code_challenge", codeChallenge);
      authParams.set("code_challenge_method", "S256");
      
      // code_verifier をセッションに保存する必要がある（簡易実装ではcookieに）
      const response = NextResponse.redirect(`${config.authUrl}?${authParams}`);
      // sameSite: "none" でないとTwitterからのリダイレクト時にCookieが送信されない
      response.cookies.set("oauth_code_verifier", codeVerifier, {
        httpOnly: true,
        secure: true, // sameSite: "none" には secure: true が必須
        sameSite: "none",
        maxAge: 600,
        path: "/",
      });
      response.cookies.set("oauth_state", stateToken, {
        httpOnly: true,
        secure: true,
        sameSite: "none",
        maxAge: 600,
        path: "/",
      });
      return response;
    }

    const response = NextResponse.redirect(`${config.authUrl}?${authParams}`);
    // Google/Discordの場合はsameSite: "lax"で十分（同一サイトへのリダイレクトなので）
    response.cookies.set("oauth_state", stateToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      maxAge: 600,
      path: "/",
    });
    return response;
  }

  // コールバック処理
  if (action === "callback" && code) {
    const savedState = request.cookies.get("oauth_state")?.value;
    
    // state検証（タイミング攻撃対策）
    if (!state || !savedState || state.length !== savedState.length) {
      const response = NextResponse.redirect(`${baseUrl}/?error=invalid_state`);
      response.cookies.delete("oauth_state");
      response.cookies.delete("oauth_code_verifier");
      return response;
    }
    
    let stateMatch = 0;
    for (let i = 0; i < state.length; i++) {
      stateMatch |= state.charCodeAt(i) ^ savedState.charCodeAt(i);
    }
    if (stateMatch !== 0) {
      const response = NextResponse.redirect(`${baseUrl}/?error=invalid_state`);
      response.cookies.delete("oauth_state");
      response.cookies.delete("oauth_code_verifier");
      return response;
    }

    try {
      // アクセストークンを取得
      const tokenParams: Record<string, string> = {
        client_id: config.clientId,
        client_secret: config.clientSecret,
        code,
        redirect_uri: redirectUri,
        grant_type: "authorization_code",
      };

      // Twitter用のヘッダー設定
      let tokenHeaders: Record<string, string> = {
        "Content-Type": "application/x-www-form-urlencoded",
        Accept: "application/json",
      };

      if (provider === "twitter") {
        const codeVerifier = request.cookies.get("oauth_code_verifier")?.value;
        if (!codeVerifier) {
          console.error("Twitter OAuth: code_verifier not found in cookies");
          const response = NextResponse.redirect(`${baseUrl}/?error=missing_code_verifier`);
          response.cookies.delete("oauth_state");
          response.cookies.delete("oauth_code_verifier");
          return response;
        }
        tokenParams.code_verifier = codeVerifier;
        // TwitterはBasic認証が必要
        const credentials = Buffer.from(`${config.clientId}:${config.clientSecret}`).toString("base64");
        tokenHeaders["Authorization"] = `Basic ${credentials}`;
        // client_id と client_secret はBodyから削除（Basic認証で送るため）
        delete tokenParams.client_id;
        delete tokenParams.client_secret;
      }

      const tokenResponse = await fetch(config.tokenUrl, {
        method: "POST",
        headers: tokenHeaders,
        body: new URLSearchParams(tokenParams),
      });

      if (!tokenResponse.ok) {
        const error = await tokenResponse.text();
        console.error("Token error:", error);
        const response = NextResponse.redirect(`${baseUrl}/?error=token_error`);
        response.cookies.delete("oauth_state");
        response.cookies.delete("oauth_code_verifier");
        return response;
      }

      const tokenData = await tokenResponse.json();
      const oauthAccessToken = tokenData.access_token;

      // ユーザー情報を取得
      const userResponse = await fetch(config.userInfoUrl, {
        headers: {
          Authorization: `Bearer ${oauthAccessToken}`,
        },
      });

      if (!userResponse.ok) {
        const response = NextResponse.redirect(`${baseUrl}/?error=user_info_error`);
        response.cookies.delete("oauth_state");
        response.cookies.delete("oauth_code_verifier");
        return response;
      }

      const userData = await userResponse.json();
      
      // プロバイダーごとにユーザー情報を正規化
      const normalizedUser = normalizeUserData(provider, userData);

      // DBでユーザーを検索または作成
      const db = await getDb();
      
      // OAuth連携テーブルで検索
      let userId: number | null = null;
      const oauthResult = db.exec(
        "SELECT user_id FROM oauth_accounts WHERE provider = ? AND provider_user_id = ?",
        [provider, normalizedUser.providerId]
      );

      if (oauthResult.length > 0 && oauthResult[0].values.length > 0) {
        userId = oauthResult[0].values[0][0] as number;
      } else if (normalizedUser.email) {
        // メールアドレスで既存ユーザーを検索
        const userResult = db.exec(
          "SELECT id FROM users WHERE email = ?",
          [normalizedUser.email]
        );
        
        if (userResult.length > 0 && userResult[0].values.length > 0) {
          userId = userResult[0].values[0][0] as number;
          // OAuth連携を追加
          db.run(
            "INSERT INTO oauth_accounts (user_id, provider, provider_user_id, provider_email) VALUES (?, ?, ?, ?)",
            [userId, provider, normalizedUser.providerId, normalizedUser.email]
          );
        }
      }

      // 新規ユーザー作成
      if (!userId) {
        const username = await generateUniqueUsername(db, normalizedUser.name);
        const randomPassword = crypto.randomBytes(32).toString("hex");
        const hashedPassword = await bcrypt.hash(randomPassword, 12); // コストを12に増加

        db.run(
          `INSERT INTO users (username, display_name, email, password, email_verified, avatar_url) 
           VALUES (?, ?, ?, ?, 1, ?)`,
          [
            username,
            normalizedUser.name,
            normalizedUser.email || `${normalizedUser.providerId}@${provider}.oauth`,
            hashedPassword,
            normalizedUser.avatarUrl,
          ]
        );

        const newUserResult = db.exec("SELECT MAX(id) FROM users");
        userId = newUserResult[0].values[0][0] as number;

        // OAuth連携を追加
        db.run(
          "INSERT INTO oauth_accounts (user_id, provider, provider_user_id, provider_email) VALUES (?, ?, ?, ?)",
          [userId, provider, normalizedUser.providerId, normalizedUser.email]
        );
      }

      // セッション固定攻撃対策: 既存セッションを削除
      const { deleteAllUserSessions } = await import("@/lib/session");
      await deleteAllUserSessions(userId);

      await saveDb();

      // ユーザー情報を取得
      const userDataResult = db.exec(
        "SELECT id, username, display_name, avatar_url FROM users WHERE id = ?",
        [userId]
      );

      if (userDataResult.length === 0) {
        const response = NextResponse.redirect(`${baseUrl}/?error=user_not_found`);
        response.cookies.delete("oauth_state");
        response.cookies.delete("oauth_code_verifier");
        return response;
      }

      const user = {
        id: userDataResult[0].values[0][0] as number,
        username: userDataResult[0].values[0][1] as string,
        display_name: userDataResult[0].values[0][2] as string,
        avatar_url: userDataResult[0].values[0][3] as string | null,
      };

      // JWTトークンを生成
      const { generateTokenPair, generateCSRFToken } = await import("@/lib/jwt");
      const { createSession } = await import("@/lib/session");
      
      const { accessToken: jwtAccessToken, refreshToken } = await generateTokenPair(user.id, user.username);
      const csrfToken = generateCSRFToken();

      // セッションを作成
      const ipAddress = request.headers.get("x-forwarded-for")?.split(",")[0] || "unknown";
      const userAgent = request.headers.get("user-agent") || "unknown";
      await createSession(user.id, refreshToken, `OAuth ${provider}`, ipAddress, userAgent);

      // セッションを作成してリダイレクト
      const response = NextResponse.redirect(`${baseUrl}/home?oauth_success=true`);
      
      // リフレッシュトークンをHttpOnly Cookieに設定
      // sameSite: "lax" でないとリダイレクト後のページでCookieが読めない
      response.cookies.set("refreshToken", refreshToken, {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        maxAge: 7 * 24 * 60 * 60, // 7日
        path: "/",
      });

      // CSRFトークンをCookieに設定
      response.cookies.set("csrfToken", csrfToken, {
        httpOnly: false,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        maxAge: 7 * 24 * 60 * 60,
        path: "/",
      });

      // アクセストークンとユーザー情報を一時的なCookieで渡す（httpOnly=trueで安全に）
      // sameSite: "lax" でないとリダイレクト後のページでCookieが読めない
      response.cookies.set("oauth_access_token", jwtAccessToken, {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        maxAge: 60, // 1分で削除
        path: "/",
      });

      // ユーザー情報は最小限のみ（IDとusernameのみ、httpOnlyで）
      response.cookies.set("oauth_user_id", String(user.id), {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        maxAge: 60,
        path: "/",
      });

      // OAuth用のクッキーを削除
      response.cookies.delete("oauth_state");
      response.cookies.delete("oauth_code_verifier");

      return response;
    } catch (error) {
      console.error("OAuth callback error:", error);
      const response = NextResponse.redirect(`${baseUrl}/?error=oauth_error`);
      response.cookies.delete("oauth_state");
      response.cookies.delete("oauth_code_verifier");
      return response;
    }
  }

  return NextResponse.json({ error: "Invalid request" }, { status: 400 });
}

function isValidProvider(provider: string): provider is Provider {
  return provider in OAUTH_CONFIG;
}

function normalizeUserData(provider: Provider, data: Record<string, unknown>) {
  switch (provider) {
    case "google":
      return {
        providerId: data.id as string,
        email: data.email as string,
        name: data.name as string,
        avatarUrl: data.picture as string,
      };
    case "discord":
      return {
        providerId: data.id as string,
        email: data.email as string,
        name: data.username as string,
        avatarUrl: data.avatar
          ? `https://cdn.discordapp.com/avatars/${data.id}/${data.avatar}.png`
          : null,
      };
    case "twitter":
      // Twitter API v2 はレスポンスが { data: { ... } } 形式
      const twitterData = data.data as Record<string, unknown> | undefined;
      if (!twitterData || !twitterData.id) {
        console.error("Twitter user data is missing or invalid:", JSON.stringify(data));
        throw new Error("Invalid Twitter user data");
      }
      return {
        providerId: twitterData.id as string,
        email: null, // Twitter API v2 ではemailは別途リクエストが必要
        name: (twitterData.name as string) || (twitterData.username as string) || "User",
        avatarUrl: (twitterData.profile_image_url as string)?.replace("_normal", "_400x400") || null,
      };
    default:
      return {
        providerId: "",
        email: null,
        name: "User",
        avatarUrl: null,
      };
  }
}

async function generateUniqueUsername(db: ReturnType<typeof getDb> extends Promise<infer T> ? T : never, baseName: string): Promise<string> {
  const sanitized = baseName
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, "")
    .slice(0, 15);
  
  let username = sanitized || "user";
  let counter = 0;

  while (true) {
    const checkName = counter === 0 ? username : `${username}${counter}`;
    const result = db.exec("SELECT id FROM users WHERE username = ?", [checkName]);
    
    if (result.length === 0 || result[0].values.length === 0) {
      return checkName;
    }
    counter++;
  }
}
