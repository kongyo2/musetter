/**
 * 日付ユーティリティ
 * SQLiteのCURRENT_TIMESTAMPはUTCで保存されるが、
 * タイムゾーン情報（Z）が付かないため、明示的にUTCとして扱う
 */

/**
 * DBから取得した日時文字列をDateオブジェクトに変換
 * UTCとして解釈する
 */
export function parseDbDate(dateString: string | null | undefined): Date {
  if (!dateString) return new Date();
  
  // すでにZが付いている場合はそのまま
  if (dateString.endsWith('Z')) {
    return new Date(dateString);
  }
  
  // ISO形式でない場合（スペース区切り）はTに変換
  const normalized = dateString.replace(' ', 'T');
  
  // UTCとして解釈するためにZを付加
  return new Date(normalized + 'Z');
}

/**
 * 現在時刻をUTC ISO文字列で取得（DB保存用）
 */
export function getNowUtc(): string {
  return new Date().toISOString();
}

/**
 * 日時をDB保存用のフォーマットに変換
 */
export function toDbFormat(date: Date): string {
  return date.toISOString().replace('T', ' ').replace('Z', '');
}
