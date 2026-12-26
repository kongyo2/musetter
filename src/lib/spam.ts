import { escapeRegExp } from "./searchText";

export const checkSpam = (content: string) => {
  const reasons: string[] = [],
    tags = content.match(/#[^\s#]+/g) || [],
    unique = new Set(tags).size,
    counts: Record<string, number> = {},
    chars = content.match(/(.)\1{9,}/g);
  let score = 0;
  const add = (n: number, why: string) => {
    score += n;
    reasons.push(why);
  };
  if (tags.length > 3 && unique < tags.length / 2)
    add(
      Math.min((tags.length - unique) * 10, 50),
      `同じハッシュタグの繰り返し (${tags.length - unique}回)`,
    );
  if (tags.length > 10) add((tags.length - 10) * 5, `ハッシュタグが多すぎる (${tags.length}個)`);
  for (const w of content.split(/\s+/))
    if (w.length > 2) counts["_" + w.toLowerCase()] = (counts["_" + w.toLowerCase()] || 0) + 1;
  const max = Math.max(...Object.values(counts));
  if (max > 3) add(Math.min(max * 5, 30), `同じ単語の繰り返し (${max}回)`);
  if (chars) add(chars.length * 10, "連続する同じ文字");
  if (tags.join("").length / content.length > 0.7) add(20, "ハッシュタグの割合が高すぎる");
  for (let n = 5; n <= Math.min(30, content.length); n++) {
    const hits = content.match(new RegExp(escapeRegExp(content.slice(0, n)), "g"))?.length ?? 0;
    if (hits < 4) continue;
    add(Math.min(hits * 8, 40), "パターンの繰り返し");
    break;
  }
  return { score: Math.min(score, 100), reasons };
};
