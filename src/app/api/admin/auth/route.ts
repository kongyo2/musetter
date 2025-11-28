import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';

// 管理者セッショントークンを生成
function generateAdminToken(): string {
  return crypto.randomBytes(32).toString('hex');
}

// 管理者トークンを検証（メモリ内で管理、本番ではRedis等を使用）
const adminTokens = new Map<string, { expiresAt: number }>();

export async function POST(request: NextRequest) {
  try {
    const { adminId, adminPassword } = await request.json();
    
    const validId = process.env.ADMIN_DASHBOARD_ID;
    const validPassword = process.env.ADMIN_DASHBOARD_PASSWORD;
    
    if (!validId || !validPassword) {
      return NextResponse.json({ error: '管理者認証が設定されていません' }, { status: 500 });
    }
    
    if (adminId !== validId || adminPassword !== validPassword) {
      return NextResponse.json({ error: 'IDまたはパスワードが正しくありません' }, { status: 401 });
    }
    
    // トークン生成（24時間有効）
    const token = generateAdminToken();
    const expiresAt = Date.now() + 24 * 60 * 60 * 1000;
    adminTokens.set(token, { expiresAt });
    
    // 古いトークンをクリーンアップ
    const now = Date.now();
    for (const [t, data] of adminTokens.entries()) {
      if (data.expiresAt < now) adminTokens.delete(t);
    }
    
    return NextResponse.json({ token, expiresAt });
  } catch (error) {
    console.error('Admin auth error:', error);
    return NextResponse.json({ error: '認証に失敗しました' }, { status: 500 });
  }
}

// トークン検証用のヘルパー関数をエクスポート
export function verifyAdminToken(token: string): boolean {
  const data = adminTokens.get(token);
  if (!data) return false;
  if (data.expiresAt < Date.now()) {
    adminTokens.delete(token);
    return false;
  }
  return true;
}
