import { generateAccessToken, generateRefreshToken } from "@/lib/jwt";
import { createSession, rotateSessionIfCurrent } from "@/lib/session";

export async function issueSessionTokens(
  userId: number,
  username: string,
  deviceInfo?: string,
  ipAddress?: string,
  userAgent?: string,
): Promise<{ accessToken: string; refreshToken: string; sessionId: number }> {
  const refreshToken = await generateRefreshToken(userId, username);
  const sessionId = await createSession(userId, refreshToken, deviceInfo, ipAddress, userAgent);
  const accessToken = await generateAccessToken(userId, username, sessionId);
  return { accessToken, refreshToken, sessionId };
}

export async function rotateSessionTokens(
  sessionId: number,
  userId: number,
  username: string,
  expectedRefreshToken: string,
): Promise<{ accessToken: string; refreshToken: string } | null> {
  const refreshToken = await generateRefreshToken(userId, username);
  const rotated = await rotateSessionIfCurrent(sessionId, expectedRefreshToken, refreshToken);
  if (!rotated) return null;
  const accessToken = await generateAccessToken(userId, username, sessionId);
  return { accessToken, refreshToken };
}
