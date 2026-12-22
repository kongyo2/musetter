export function normalizeSearchText(s: string): string {
  return s.normalize("NFKC").toLowerCase();
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function containsMention(content: string, username: string): boolean {
  const name = escapeRegExp(username.replace(/^@/, ""));
  if (!name) return false;
  return new RegExp(`(^|[^A-Za-z0-9_])@${name}(?![A-Za-z0-9_])`, "i").test(content);
}

export function containsHashtag(content: string, tag: string): boolean {
  const t = escapeRegExp(normalizeSearchText(tag.replace(/^#/, "")));
  if (!t) return false;
  return new RegExp(`(^|[^\\p{L}\\p{N}_#])#${t}(?![\\p{L}\\p{N}_])`, "iu").test(
    normalizeSearchText(content),
  );
}
