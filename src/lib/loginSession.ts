import { NextResponse } from "next/server";

import { logAudit } from "@/lib/audit";
import { generateCSRFToken } from "@/lib/jwt";
import { publicEmail } from "@/lib/models/user";
import { issueSessionTokens } from "@/lib/tokenIssue";

export interface LoginUserLike {
  id: number;
  username: string;
  display_name: string;
  email: string;
  email_verified: number;
}

export async function issueLoginResponse(
  user: LoginUserLike,
  opts: { ipAddress: string; userAgent: string; extra?: Record<string, unknown> },
): Promise<NextResponse> {
  const { ipAddress, userAgent, extra } = opts;
  const emailUnverified = !user.email_verified;

  await logAudit("USER_LOGIN", {
    userId: user.id,
    ipAddress,
    userAgent,
    details: "Login successful",
  });

  try {
    const { getDb, saveDb } = await import("@/lib/db");
    const db = await getDb();
    db.run(
      "INSERT INTO login_history (user_id, ip_address, user_agent, success) VALUES (?, ?, ?, ?)",
      [user.id, ipAddress, userAgent, 1],
    );
    await saveDb();
  } catch (e) {
    console.error("Failed to record login history:", e);
  }

  try {
    const { getDb, saveDb } = await import("@/lib/db");
    const db = await getDb();
    db.run(
      "DELETE FROM sessions WHERE user_id = ? AND ip_address = ? AND IFNULL(user_agent, '') = ?",
      [user.id, ipAddress, userAgent ?? ""],
    );
    await saveDb();
  } catch (e) {
    console.error("Failed to clean old sessions:", e);
  }

  try {
    const { cleanExpiredSessions } = await import("@/lib/session");
    await cleanExpiredSessions();
  } catch (e) {
    console.error("Failed to clean expired sessions:", e);
  }

  const { accessToken, refreshToken } = await issueSessionTokens(
    user.id,
    user.username,
    undefined,
    ipAddress,
    userAgent,
  );
  const csrfToken = generateCSRFToken();

  const response = NextResponse.json({
    data: {
      user: {
        id: user.id,
        email: publicEmail(user),
        username: user.username,
        display_name: user.display_name,
        email_verified: user.email_verified,
      },
      accessToken,
      emailVerified: Boolean(user.email_verified),
      ...(emailUnverified ? { warning: "email_unverified" } : {}),
      ...(extra ?? {}),
    },
  });

  response.cookies.set("refreshToken", refreshToken, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 7 * 24 * 60 * 60,
    path: "/",
  });

  response.cookies.set("csrfToken", csrfToken, {
    httpOnly: false,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 7 * 24 * 60 * 60,
    path: "/",
  });

  response.cookies.set("accessToken", accessToken, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 15 * 60,
    path: "/",
  });

  return response;
}
