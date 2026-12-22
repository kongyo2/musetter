export interface XStatusRef {
  id: string;
  url: string;
  raw: string;
}

const X_STATUS_RE =
  /https?:\/\/(?:www\.|mobile\.|m\.)?(?:x|twitter|vxtwitter|fxtwitter|fixupx|fixvx)\.com\/(?:[A-Za-z0-9_]+\/)*(?:status|statuses)\/(\d{5,25})[^\s"'<>]*/i;

export function extractXStatus(text: string | null | undefined): XStatusRef | null {
  if (!text) return null;
  const m = text.match(X_STATUS_RE);
  if (!m) return null;
  const raw = m[0].replace(/[.,;:!?、。)\]]+$/, "");
  const id = m[1];
  return { id, url: "https://x.com/i/status/" + id, raw };
}

const MIRROR_MARKER_RE = /🔗\s*元ツイート[:：]?/;

export function isMirroredXPost(text: string | null | undefined): boolean {
  return !!text && MIRROR_MARKER_RE.test(text);
}

export function stripXStatusUrl(text: string, ref: XStatusRef | null): string {
  if (!ref) return text;
  return text
    .replace(ref.raw, "")
    .replace(/\n*\s*🔗\s*元ツイート[:：]?\s*$/u, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
