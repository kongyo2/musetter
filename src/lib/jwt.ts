import { SignJWT, jwtVerify, JWTPayload } from "jose";

function getJWTSecret(): Uint8Array {
  const secret = process.env.JWT_SECRET;

  if (process.env.NODE_ENV === "production") {
    if (!secret || secret.length < 32) {
      throw new Error("JWT_SECRET must be set in production environment (min 32 characters)");
    }
    if (secret === "your-super-secret-jwt-key-change-in-production") {
      throw new Error("JWT_SECRET must be changed from default value in production");
    }
  }

  if (!secret || secret === "your-super-secret-jwt-key-change-in-production") {
    console.warn("⚠️ WARNING: Using default JWT secret. Set JWT_SECRET environment variable!");
  }

  return new TextEncoder().encode(secret || "dev-only-secret-key-not-for-production-use");
}

const JWT_SECRET = getJWTSecret();

const ACCESS_TOKEN_EXPIRY = "15m";
const REFRESH_TOKEN_EXPIRY = "7d";

export interface TokenPayload extends JWTPayload {
  userId: number;
  username: string;
  type: "access" | "refresh";
  sid?: number;
}

export async function generateAccessToken(
  userId: number,
  username: string,
  sessionId?: number,
): Promise<string> {
  return new SignJWT({
    userId,
    username,
    type: "access",
    ...(sessionId === undefined ? {} : { sid: sessionId }),
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(ACCESS_TOKEN_EXPIRY)
    .sign(JWT_SECRET);
}

export async function generateRefreshToken(userId: number, username: string): Promise<string> {
  return new SignJWT({ userId, username, type: "refresh", jti: crypto.randomUUID() })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(REFRESH_TOKEN_EXPIRY)
    .sign(JWT_SECRET);
}

export async function verifyToken(token: string): Promise<TokenPayload | null> {
  try {
    const { payload } = await jwtVerify(token, JWT_SECRET);
    return payload as TokenPayload;
  } catch {
    return null;
  }
}

export function generateCSRFToken(): string {
  const array = new Uint8Array(32);
  crypto.getRandomValues(array);
  return Array.from(array, (byte) => byte.toString(16).padStart(2, "0")).join("");
}
