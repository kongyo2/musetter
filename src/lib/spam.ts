export interface SpamCheckResult {
  isSpam: boolean;
  score: number;
  reasons: string[];
}

export function checkSpam(content: string): SpamCheckResult {
  const reasons: string[] = [];
  let score = 0;

  const hashtags = content.match(/#[^\s#]+/g) || [];
  const uniqueHashtags = new Set(hashtags);
  if (hashtags.length > 3 && uniqueHashtags.size < hashtags.length / 2) {
    const repeatCount = hashtags.length - uniqueHashtags.size;
    score += Math.min(repeatCount * 10, 50);
    reasons.push(`同じハッシュタグの繰り返し (${repeatCount}回)`);
  }

  if (hashtags.length > 10) {
    score += (hashtags.length - 10) * 5;
    reasons.push(`ハッシュタグが多すぎる (${hashtags.length}個)`);
  }

  const words = content.split(/\s+/).filter((w) => w.length > 2);
  const wordCounts = new Map<string, number>();
  words.forEach((word) => {
    const lower = word.toLowerCase();
    wordCounts.set(lower, (wordCounts.get(lower) || 0) + 1);
  });

  let maxRepeat = 0;
  wordCounts.forEach((count, word) => {
    if (count > 3 && count > maxRepeat) {
      maxRepeat = count;
    }
  });
  if (maxRepeat > 3) {
    score += Math.min(maxRepeat * 5, 30);
    reasons.push(`同じ単語の繰り返し (${maxRepeat}回)`);
  }

  const repeatedChars = content.match(/(.)\1{9,}/g);
  if (repeatedChars) {
    score += repeatedChars.length * 10;
    reasons.push(`連続する同じ文字`);
  }

  const hashtagChars = hashtags.join("").length;
  const contentLength = content.length;
  if (contentLength > 0 && hashtagChars / contentLength > 0.7) {
    score += 20;
    reasons.push(`ハッシュタグの割合が高すぎる`);
  }

  for (let len = 5; len <= 30; len++) {
    const pattern = content.slice(0, len);
    if (pattern.length >= 5) {
      const regex = new RegExp(escapeRegex(pattern), "g");
      const matches = content.match(regex);
      if (matches && matches.length > 3) {
        score += Math.min(matches.length * 8, 40);
        reasons.push(`パターンの繰り返し`);
        break;
      }
    }
  }

  return {
    isSpam: score >= 50,
    score: Math.min(score, 100),
    reasons,
  };
}

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
