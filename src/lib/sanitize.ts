// XSS対策のためのサニタイズユーティリティ

// HTMLエスケープ
export function escapeHtml(str: string): string {
  const htmlEscapes: Record<string, string> = {
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#x27;",
    "/": "&#x2F;",
    "`": "&#x60;",
  };
  return str.replace(/[&<>"'/`]/g, (char) => htmlEscapes[char]);
}

// 投稿内容のサニタイズ（基本的なHTMLタグを除去）
export function sanitizeContent(content: string): string {
  // HTMLタグを除去
  let sanitized = content
    .replace(/<[^>]*>/g, "")
    // scriptタグの内容も除去
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, "")
    // イベントハンドラを除去
    .replace(/on\w+\s*=\s*["'][^"']*["']/gi, "")
    // javascript: URLを除去
    .replace(/javascript:/gi, "")
    // data: URLを除去（画像以外）
    .replace(/data:(?!image\/)[^;]+;/gi, "")
    // NULL文字を除去
    .replace(/\x00/g, "")
    .trim();
  
  return sanitized;
}

// URLのサニタイズ
export function sanitizeUrl(url: string): string | null {
  try {
    const parsed = new URL(url);
    // 許可されたプロトコルのみ
    if (!["http:", "https:"].includes(parsed.protocol)) {
      return null;
    }
    return parsed.href;
  } catch {
    return null;
  }
}

// ユーザー名のバリデーション（英数字とアンダースコアのみ）
export function isValidUsername(username: string): boolean {
  return /^[a-zA-Z0-9_]{1,20}$/.test(username);
}

// メールアドレスのバリデーション
export function isValidEmail(email: string): boolean {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return emailRegex.test(email) && email.length <= 254;
}

// 表示名のバリデーション
export function isValidDisplayName(displayName: string): boolean {
  // 1-50文字、制御文字を含まない
  return displayName.length >= 1 && displayName.length <= 50 && !/[\x00-\x1F\x7F]/.test(displayName);
}

// URLのバリデーション
export function isValidUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return ["http:", "https:"].includes(parsed.protocol);
  } catch {
    return false;
  }
}

// 投稿内容の長さチェック
export function isValidPostContent(content: string): boolean {
  const trimmed = content.trim();
  return trimmed.length >= 1 && trimmed.length <= 280;
}
