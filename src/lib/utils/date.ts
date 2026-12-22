export function parseDbDate(dateString: string | null | undefined): Date {
  if (!dateString) return new Date();

  if (dateString.endsWith("Z")) {
    return new Date(dateString);
  }

  const normalized = dateString.replace(" ", "T");

  return new Date(normalized + "Z");
}

export function toDbFormat(date: Date): string {
  return date.toISOString().replace("T", " ").replace("Z", "");
}

export function parseClientDateTime(raw: string): Date | null {
  if (typeof raw !== "string") return null;
  const s = raw.trim();
  if (!s) return null;
  const naive = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?$/.exec(s);
  if (naive) {
    const iso =
      naive[1] +
      "-" +
      naive[2] +
      "-" +
      naive[3] +
      "T" +
      naive[4] +
      ":" +
      naive[5] +
      ":" +
      (naive[6] ?? "00") +
      "+09:00";
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return null;
    const jst = new Date(d.getTime() + 9 * 3600 * 1000);
    const ok =
      jst.getUTCFullYear() === Number(naive[1]) &&
      jst.getUTCMonth() + 1 === Number(naive[2]) &&
      jst.getUTCDate() === Number(naive[3]) &&
      jst.getUTCHours() === Number(naive[4]) &&
      jst.getUTCMinutes() === Number(naive[5]) &&
      jst.getUTCSeconds() === Number(naive[6] ?? "00");
    return ok ? d : null;
  }
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return null;
  const isoParts =
    /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?(?:\.\d+)?(Z|[+-]\d{2}:?\d{2})$/.exec(s);
  if (isoParts) {
    const offsetMin =
      isoParts[7] === "Z"
        ? 0
        : (isoParts[7][0] === "-" ? -1 : 1) *
          (Number(isoParts[7].slice(1, 3)) * 60 + Number(isoParts[7].slice(-2)));
    const local = new Date(d.getTime() + offsetMin * 60000);
    const ok =
      local.getUTCFullYear() === Number(isoParts[1]) &&
      local.getUTCMonth() + 1 === Number(isoParts[2]) &&
      local.getUTCDate() === Number(isoParts[3]) &&
      local.getUTCHours() === Number(isoParts[4]) &&
      local.getUTCMinutes() === Number(isoParts[5]) &&
      local.getUTCSeconds() === Number(isoParts[6] ?? "00");
    if (!ok) return null;
  }
  return d;
}
