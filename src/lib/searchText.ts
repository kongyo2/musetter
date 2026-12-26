export const normalizeSearchText = (s: string) => s.normalize("NFKC").toLowerCase();
export const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
export const escapeLikePattern = (s: string) => s.replace(/[%_\\]/g, "\\$&");
const contains = (text: string, mark: string, word: string, chars: string, flags: string) =>
  !!word &&
  new RegExp(
    `(^|[^${chars}${mark === "#" ? "#" : ""}])${mark}${escapeRegExp(word)}(?![${chars}])`,
    flags,
  ).test(text);
export const containsMention = (content: string, name: string) =>
  contains(content, "@", name.replace(/^@/, ""), "A-Za-z0-9_", "i");
export const containsHashtag = (content: string, tag: string) =>
  contains(
    normalizeSearchText(content),
    "#",
    normalizeSearchText(tag.replace(/^#/, "")),
    "\\p{L}\\p{N}_",
    "iu",
  );
