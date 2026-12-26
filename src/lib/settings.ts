import { val } from "./db";
import { DEFAULT_MAX_POST_LENGTH } from "./sanitize";

const setting = (key: string) => {
  try {
    return String(val("SELECT value FROM system_settings WHERE key = ?", key) ?? "");
  } catch {
    return "";
  }
};
export const getMaxPostLength = () => {
  const n = parseInt(setting("max_post_length"), 10);
  return Number.isNaN(n) ? DEFAULT_MAX_POST_LENGTH : Math.min(Math.max(n, 1), 5000);
};
export const isMaintenanceMode = () => /^(true|1)$/i.test(setting("maintenance_mode").trim());
