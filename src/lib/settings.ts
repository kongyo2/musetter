import { getDb } from "@/lib/db";
import { DEFAULT_MAX_POST_LENGTH } from "@/lib/sanitize";

const MAX_POST_LENGTH_UPPER_BOUND = 5000;

export async function getMaxPostLength(): Promise<number> {
  try {
    const db = await getDb();
    const result = db.exec("SELECT value FROM system_settings WHERE key = 'max_post_length'");
    if (result.length > 0 && result[0].values.length > 0) {
      const parsed = parseInt(String(result[0].values[0][0] ?? ""), 10);
      if (Number.isFinite(parsed)) {
        return Math.min(Math.max(parsed, 1), MAX_POST_LENGTH_UPPER_BOUND);
      }
    }
  } catch {}
  return DEFAULT_MAX_POST_LENGTH;
}

export async function isMaintenanceMode(): Promise<boolean> {
  try {
    const db = await getDb();
    const result = db.exec("SELECT value FROM system_settings WHERE key = 'maintenance_mode'");
    if (result.length > 0 && result[0].values.length > 0) {
      const v = String(result[0].values[0][0] ?? "")
        .trim()
        .toLowerCase();
      return v === "true" || v === "1";
    }
  } catch {}
  return false;
}
