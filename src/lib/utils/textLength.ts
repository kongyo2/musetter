/**
 * テキストの正確な文字数をカウント
 * 絵文字やサロゲートペアを正しくカウント
 */
export function getTextLength(text: string): number {
  // Intl.Segmenterを使用して正確にカウント（対応ブラウザのみ）
  if (typeof Intl !== "undefined" && "Segmenter" in Intl) {
    const segmenter = new Intl.Segmenter("ja", { granularity: "grapheme" });
    return [...segmenter.segment(text)].length;
  }
  
  // フォールバック: スプレッド演算子を使用
  return [...text].length;
}

/**
 * テキストが最大文字数を超えているかチェック
 */
export function isOverLimit(text: string, maxLength: number = 280): boolean {
  return getTextLength(text) > maxLength;
}

/**
 * 残り文字数を取得
 */
export function getRemainingChars(text: string, maxLength: number = 280): number {
  return maxLength - getTextLength(text);
}

/**
 * テキストを最大文字数で切り詰め
 */
export function truncateText(text: string, maxLength: number = 280): string {
  if (typeof Intl !== "undefined" && "Segmenter" in Intl) {
    const segmenter = new Intl.Segmenter("ja", { granularity: "grapheme" });
    const segments = [...segmenter.segment(text)];
    if (segments.length <= maxLength) return text;
    return segments.slice(0, maxLength).map(s => s.segment).join("");
  }
  
  // フォールバック
  const chars = [...text];
  if (chars.length <= maxLength) return text;
  return chars.slice(0, maxLength).join("");
}
