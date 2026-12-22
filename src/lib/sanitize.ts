const HIDDEN = "\\u007F\\u200B\\u200E\\u200F\\u202A-\\u202E\\u2060\\u2066-\\u2069\\uFEFF";
const CONTROL = new RegExp(`[\\u0000-\\u0008\\u000B\\u000C\\u000E-\\u001F${HIDDEN}]`, "g"),
  FORBIDDEN = new RegExp(`[\\u0000-\\u001F${HIDDEN}]`);

export const sanitizeContent = (s: unknown) =>
  typeof s === "string"
    ? s
        .replace(/<[^>]*>/g, "")
        .replace(/on\w+\s*=\s*["'][^"']*["']/gi, "")
        .replace(/javascript:/gi, "")
        .replace(/data:(?!image\/)[^;]+;/gi, "")
        .replace(CONTROL, "")
        .trim()
    : "";
export const isValidUsername = (s: string) => /^[a-zA-Z0-9_]{1,20}$/.test(s);
export const isValidEmail = (s: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s) && s.length <= 254;
export const isValidDisplayName = (s: unknown) =>
  typeof s === "string" && !!s.trim() && s.length <= 50 && !FORBIDDEN.test(s);
export const isValidUrl = (s: string) => {
  try {
    return /^https?:$/.test(new URL(s).protocol);
  } catch {
    return false;
  }
};
export const DEFAULT_MAX_POST_LENGTH = 280;
const segmenter = new Intl.Segmenter("ja");
export const graphemeLength = (s: string) => {
  let n = 0;
  for (const x of segmenter.segment(s)) if (x) n++;
  return n;
};
export const isValidPostContent = (s: string, max: number) => {
  const n = graphemeLength(s.trim());
  return n > 0 && n <= max;
};
