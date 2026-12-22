export function parseBoundedInt(
  raw: string | null | undefined,
  fallback: number,
  min: number,
  max: number,
): number {
  if (raw === null || raw === undefined || raw.trim() === "") return fallback;
  if (!/^-?[0-9]+$/.test(raw)) return fallback;
  const n = Number.parseInt(raw, 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(Math.max(n, min), max);
}

export function parseBoolQuery(raw: string | null | undefined): boolean {
  if (raw === null || raw === undefined) return false;
  const v = raw.toLowerCase();
  return v === "1" || v === "true";
}

export function parseStrictId(raw: string | null | undefined): number | null {
  if (raw === null || raw === undefined) return null;
  if (!/^[1-9][0-9]*$/.test(raw)) return null;
  const n = Number.parseInt(raw, 10);
  if (!Number.isSafeInteger(n) || n <= 0) return null;
  return n;
}
