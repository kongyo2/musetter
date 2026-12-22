export function sanitizeContent(content: string): string {
  if (typeof content !== "string") return "";
  const sanitized = content
    .replace(/<[^>]*>/g, "")
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, "")
    .replace(/on\w+\s*=\s*["'][^"']*["']/gi, "")
    .replace(/javascript:/gi, "")
    .replace(/data:(?!image\/)[^;]+;/gi, "")
    .replace(
      /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u200B\u200E\u200F\u202A-\u202E\u2060\u2066-\u2069\uFEFF]/g,
      "",
    )
    .trim();

  return sanitized;
}

export function isValidUsername(username: string): boolean {
  return /^[a-zA-Z0-9_]{1,20}$/.test(username);
}

export function isValidEmail(email: string): boolean {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return emailRegex.test(email) && email.length <= 254;
}

const DISPLAY_NAME_FORBIDDEN =
  /[\u0000-\u001F\u007F\u200B\u200E\u200F\u202A-\u202E\u2060\u2066-\u2069\uFEFF]/;

export function isValidDisplayName(displayName: string): boolean {
  if (typeof displayName !== "string") return false;
  if (displayName.trim().length === 0) return false;
  if (displayName.length > 50) return false;
  return !DISPLAY_NAME_FORBIDDEN.test(displayName);
}

export function isValidUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return ["http:", "https:"].includes(parsed.protocol);
  } catch {
    return false;
  }
}

export const DEFAULT_MAX_POST_LENGTH = 280;

export function graphemeLength(text: string): number {
  try {
    const seg = new Intl.Segmenter("ja", { granularity: "grapheme" });
    let n = 0;
    for (const _ of seg.segment(text)) n++;
    return n;
  } catch {
    return [...text].length;
  }
}

export function isValidPostContent(
  content: string,
  maxLength: number = DEFAULT_MAX_POST_LENGTH,
): boolean {
  const trimmed = content.trim();
  const limit =
    Number.isFinite(maxLength) && maxLength > 0 ? Math.floor(maxLength) : DEFAULT_MAX_POST_LENGTH;
  const len = graphemeLength(trimmed);
  return len >= 1 && len <= limit;
}
