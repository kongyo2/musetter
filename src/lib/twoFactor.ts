import { decrypt, encrypt, isEncryptionConfigured } from "@/lib/crypto";
import { getDb, saveDb } from "@/lib/db";
import { checkRateLimit, resetRateLimit } from "@/lib/rateLimit";
import { verifyTOTPWithStep } from "@/lib/totp";

const TOTP_SECRET_PREFIX = "enc:";

export function protectTotpSecret(secret: string): string {
  if (!isEncryptionConfigured()) return secret;
  return TOTP_SECRET_PREFIX + encrypt(secret);
}

export function revealTotpSecret(stored: string): string {
  if (!stored.startsWith(TOTP_SECRET_PREFIX)) return stored;
  if (!isEncryptionConfigured()) {
    throw new Error("ENCRYPTION_KEY is required to decrypt TOTP secret");
  }
  return decrypt(stored.slice(TOTP_SECRET_PREFIX.length));
}

export async function verifySecondFactor(userId: number, code: string): Promise<boolean> {
  const normalized = code.trim().replace(/\s+/g, "").toUpperCase();
  if (!normalized) return false;

  const attemptKey = `2fa-attempt:${userId}`;
  const attemptLimit = checkRateLimit(attemptKey, {
    windowMs: 15 * 60 * 1000,
    maxRequests: 10,
  });
  if (!attemptLimit.allowed) return false;

  const db = await getDb();
  const result = db.exec("SELECT totp_secret, backup_codes FROM users WHERE id = ?", [userId]);
  if (result.length === 0 || result[0].values.length === 0) return false;
  const [secret, backupRaw] = result[0].values[0] as [string | null, string | null];

  if (secret && /^[0-9]{6}$/.test(normalized)) {
    try {
      const step = await verifyTOTPWithStep(revealTotpSecret(secret), normalized);
      if (step !== null) {
        db.run(
          "UPDATE users SET totp_last_used_step = ? WHERE id = ? AND (totp_last_used_step IS NULL OR totp_last_used_step < ?)",
          [step, userId, step],
        );
        if (db.getRowsModified() > 0) {
          await saveDb();
          resetRateLimit(attemptKey);
          return true;
        }
        return false;
      }
    } catch {}
  }

  if (backupRaw) {
    try {
      const { decrypt, isEncryptionConfigured } = await import("@/lib/crypto");
      const json = isEncryptionConfigured() ? decrypt(backupRaw) : backupRaw;
      const codes = JSON.parse(json) as string[];
      const idx = codes.findIndex(
        (c) => String(c).replace(/-/g, "").toUpperCase() === normalized.replace(/-/g, ""),
      );
      if (idx >= 0) {
        const originalStored = backupRaw;
        codes.splice(idx, 1);
        const { encrypt } = await import("@/lib/crypto");
        const next = JSON.stringify(codes);
        db.run("UPDATE users SET backup_codes = ? WHERE id = ? AND backup_codes = ?", [
          isEncryptionConfigured() ? encrypt(next) : next,
          userId,
          originalStored,
        ]);
        if (db.getRowsModified() === 0) {
          return false;
        }
        await saveDb();
        resetRateLimit(attemptKey);
        return true;
      }
    } catch {}
  }

  return false;
}
