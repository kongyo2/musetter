import { getDb, saveDb } from "../db";
import type { Database as SqlJsDatabase } from "sql.js";
import {
  encrypt,
  decrypt,
  hashEmail,
  isEncryptionConfigured,
} from "../crypto";
import { logAudit } from "../audit";
import { normalizeAccountNumber } from "../accountNumber";
import { hashOpaqueToken } from "../tokenHash";

export interface UserInternal {
  id: number;
  username: string;
  display_name: string;
  avatar_url: string | null;
  header_url: string | null;
  bio: string | null;
  location: string | null;
  website: string | null;
  birth_date: string | null;
  email: string;
  email_hash: string | null;
  email_encrypted: string | null;
  password: string;
  email_verified: number;
  verification_token: string | null;
  account_number: string | null;
  created_at: string;
}

export interface User {
  id: number;
  username: string;
  display_name: string;
  avatar_url: string | null;
  header_url: string | null;
  bio: string | null;
  location: string | null;
  website: string | null;
  is_verified: number;
  created_at: string;
}

export interface UserAuthResponse {
  id: number;
  username: string;
  display_name: string;
  email: string;
  email_verified: number;
}

const PUBLIC_COLUMNS =
  "id, username, display_name, avatar_url, header_url, bio, location, website, is_verified, created_at";

function rowToObject<T>(columns: string[], row: unknown[]): T {
  const obj: Record<string, unknown> = {};
  columns.forEach((col, idx) => {
    obj[col] = row[idx];
  });
  return obj as unknown as T;
}

async function decryptEmail(
  user: UserInternal,
  requesterId?: number
): Promise<string> {
  if (user.email_encrypted && isEncryptionConfigured()) {
    await logAudit("EMAIL_DECRYPTED", {
      userId: requesterId,
      targetUserId: user.id,
      details: `Email decrypted for user ${user.id}`,
    });
    return decrypt(user.email_encrypted);
  }
  return user.email;
}


export async function getUserById(id: number): Promise<User | undefined> {
  const db = await getDb();
  const result = db.exec(`SELECT ${PUBLIC_COLUMNS} FROM users WHERE id = ?`, [id]);
  
  if (result.length === 0 || result[0].values.length === 0) return undefined;
  
  return rowToObject<User>(result[0].columns, result[0].values[0]);
}

export async function getUserByEmailForAuth(
  email: string
): Promise<UserInternal | undefined> {
  const db = await getDb();

  const emailHash = hashEmail(email);
  let result = db.exec("SELECT * FROM users WHERE email_hash = ?", [emailHash]);

  if (result.length === 0 || result[0].values.length === 0) {
    result = db.exec("SELECT * FROM users WHERE email = ?", [email]);
  }

  if (result.length === 0 || result[0].values.length === 0) return undefined;

  const user = rowToObject<UserInternal>(result[0].columns, result[0].values[0]);

  if (user.email_encrypted && isEncryptionConfigured()) {
    user.email = await decryptEmail(user);
  }

  return user;
}

export async function getUserByIdForAuth(
  id: number
): Promise<UserInternal | undefined> {
  const db = await getDb();
  const result = db.exec("SELECT * FROM users WHERE id = ?", [id]);

  if (result.length === 0 || result[0].values.length === 0) return undefined;

  const user = rowToObject<UserInternal>(result[0].columns, result[0].values[0]);

  if (user.email_encrypted && isEncryptionConfigured()) {
    user.email = await decryptEmail(user);
  }

  return user;
}

export async function getUserByUsernameForAuth(
  username: string
): Promise<UserInternal | undefined> {
  const db = await getDb();
  const result = db.exec("SELECT * FROM users WHERE LOWER(username) = LOWER(?)", [username]);

  if (result.length === 0 || result[0].values.length === 0) return undefined;

  const user = rowToObject<UserInternal>(result[0].columns, result[0].values[0]);

  if (user.email_encrypted && isEncryptionConfigured()) {
    user.email = await decryptEmail(user);
  }

  return user;
}


function getEmailClaims(
  db: SqlJsDatabase,
  emailHash: string,
  email: string
): Array<{ id: number; emailVerified: boolean }> {
  const result = db.exec(
    "SELECT id, email_verified FROM users WHERE email_hash = ? OR LOWER(email) = LOWER(?)",
    [emailHash, email]
  );
  if (result.length === 0) return [];
  return result[0].values.map((row) => ({
    id: Number(row[0]),
    emailVerified: Number(row[1]) === 1,
  }));
}

function releaseUnverifiedEmailClaim(db: SqlJsDatabase, userId: number): void {
  db.run(
    "UPDATE users SET email = ?, email_hash = NULL, email_encrypted = NULL, email_verified = 0, verification_token = NULL, verification_token_expiry = NULL, reset_token = NULL, reset_token_expiry = NULL WHERE id = ?",
    ["released_" + userId + "@musetter.local", userId]
  );
}

function releaseUnverifiedEmailClaims(
  db: SqlJsDatabase,
  claims: Array<{ id: number; emailVerified: boolean }>
): void {
  if (claims.some((claim) => claim.emailVerified)) {
    throw new Error("このメールアドレスは既に使用されています");
  }
  for (const claim of claims) {
    releaseUnverifiedEmailClaim(db, claim.id);
  }
}

export async function createUser(
  username: string,
  displayName: string,
  email: string,
  password: string,
  avatarUrl?: string,
  bio?: string,
  verificationToken?: string,
  birthDate?: string,
  accountNumber?: string
): Promise<UserAuthResponse> {
  const db = await getDb();

  const emailHash = hashEmail(email);
  let emailEncrypted: string | null = null;
  let emailToStore = email;

  if (isEncryptionConfigured()) {
    emailEncrypted = encrypt(email);
    emailToStore = `encrypted_${emailHash.substring(0, 8)}`;
  }

  const existingUsername = db.exec(
    "SELECT id FROM users WHERE LOWER(username) = LOWER(?)",
    [username]
  );
  if (existingUsername.length > 0 && existingUsername[0].values.length > 0) {
    throw new Error("このメールアドレスまたはユーザー名は既に使用されています");
  }

  const emailClaims = getEmailClaims(db, emailHash, email);
  releaseUnverifiedEmailClaims(db, emailClaims);

  const normalizedUsername = username.toLowerCase();
  const storedVerificationToken = verificationToken ? hashOpaqueToken(verificationToken) : null;

  db.run(
    `INSERT INTO users (username, display_name, email, email_hash, email_encrypted, password, avatar_url, bio, verification_token, verification_token_expiry, birth_date, account_number) 
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, CASE WHEN ? IS NULL THEN NULL ELSE datetime('now', '+24 hours') END, ?, ?)`,
    [
      normalizedUsername,
      displayName,
      emailToStore,
      emailHash,
      emailEncrypted,
      password,
      avatarUrl || null,
      bio || null,
      storedVerificationToken,
      storedVerificationToken,
      birthDate || null,
      accountNumber || null,
    ]
  );

  await saveDb();

  const userResult = db.exec("SELECT id FROM users WHERE username = ?", [normalizedUsername]);
  const userId = userResult[0]?.values[0]?.[0] as number;

  await logAudit("USER_SIGNUP", {
    userId,
    details: `New user registered: ${normalizedUsername}`,
  });

  return {
    id: userId,
    username: normalizedUsername,
    display_name: displayName,
    email,
    email_verified: 0,
  };
}

export async function verifyUserEmail(token: string): Promise<boolean> {
  const db = await getDb();

  const result = db.exec(
    "SELECT id FROM users WHERE verification_token = ? AND verification_token_expiry IS NOT NULL AND verification_token_expiry > datetime('now')",
    [hashOpaqueToken(token)]
  );
  if (result.length === 0 || result[0].values.length === 0) {
    return false;
  }

  const userId = result[0].values[0][0] as number;
  db.run(
    "UPDATE users SET email_verified = 1, verification_token = NULL, verification_token_expiry = NULL WHERE id = ?",
    [userId]
  );

  await saveDb();

  await logAudit("USER_EMAIL_VERIFIED", {
    userId,
    details: `Email verified for user ${userId}`,
  });

  return true;
}

export async function getUserOwnEmail(userId: number): Promise<string | null> {
  const db = await getDb();
  const result = db.exec(
    "SELECT email, email_encrypted FROM users WHERE id = ?",
    [userId]
  );
  if (result.length === 0 || result[0].values.length === 0) return null;

  const email = result[0].values[0][0] as string | null;
  const emailEncrypted = result[0].values[0][1] as string | null;

  if (emailEncrypted && isEncryptionConfigured()) {
    try {
      return decrypt(emailEncrypted);
    } catch {
      return null;
    }
  }

  return publicEmail({ email });
}

export function publicEmail(user: { email?: string | null }): string | null {
  const email = user.email;
  if (!email) return null;
  if (email.startsWith("encrypted_")) return null;
  if (email.endsWith("@musetter.local")) return null;
  return email;
}

export async function getUserByAccountNumberForAuth(
  input: string
): Promise<UserInternal | undefined> {
  const normalized = normalizeAccountNumber(input);
  if (!normalized) return undefined;
  const db = await getDb();
  const result = db.exec(
    "SELECT * FROM users WHERE REPLACE(REPLACE(UPPER(account_number), '-', ''), ' ', '') = ?",
    [normalized]
  );
  if (result.length === 0 || result[0].values.length === 0) return undefined;
  return rowToObject<UserInternal>(result[0].columns, result[0].values[0]);
}

export async function getUserByLoginKeyHash(
  hash: string
): Promise<UserInternal | undefined> {
  const db = await getDb();
  const result = db.exec("SELECT * FROM users WHERE login_key_hash = ? AND login_key_issued_at IS NOT NULL AND login_key_issued_at > datetime('now', '-365 days')", [hash]);
  if (result.length === 0 || result[0].values.length === 0) return undefined;
  return rowToObject<UserInternal>(result[0].columns, result[0].values[0]);
}

export async function attachEmailToUser(
  userId: number,
  email: string
): Promise<void> {
  const db = await getDb();
  const emailHash = hashEmail(email);
  const emailClaims = getEmailClaims(db, emailHash, email).filter((claim) => claim.id !== userId);
  releaseUnverifiedEmailClaims(db, emailClaims);
  let emailToStore = email;
  let emailEncrypted: string | null = null;
  if (isEncryptionConfigured()) {
    emailEncrypted = encrypt(email);
    emailToStore = `encrypted_${emailHash.substring(0, 8)}`;
  }
  db.run(
    "UPDATE users SET email = ?, email_hash = ?, email_encrypted = ?, email_verified = 0, verification_token = NULL, verification_token_expiry = NULL, reset_token = NULL, reset_token_expiry = NULL WHERE id = ?",
    [emailToStore, emailHash, emailEncrypted, userId]
  );
  await saveDb();
}
