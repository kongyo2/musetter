// Fix Mirror Avatars API
// 既存のミラーアカウントのアバターを修正

import { NextResponse } from 'next/server';
import { getDb, saveDb } from '@/lib/db';

export async function POST() {
  try {
    const db = await getDb();
    
    // N/Aや無効なアバターURLを持つユーザーを修正
    db.run(`
      UPDATE users 
      SET avatar_url = '/default-avatar.png' 
      WHERE avatar_url IS NULL 
         OR avatar_url = '' 
         OR avatar_url = 'N/A'
         OR avatar_url NOT LIKE 'http%' AND avatar_url != '/default-avatar.png'
    `);
    
    // ミラーアカウントのプロフィール画像も修正
    db.run(`
      UPDATE mirror_accounts 
      SET twitter_profile_image = '/default-avatar.png' 
      WHERE twitter_profile_image IS NULL 
         OR twitter_profile_image = '' 
         OR twitter_profile_image = 'N/A'
    `);
    
    await saveDb();
    
    // 修正されたユーザー数を取得
    const result = db.exec(`
      SELECT COUNT(*) FROM users 
      WHERE username LIKE 'x_%' AND avatar_url = '/default-avatar.png'
    `);
    const count = result[0]?.values[0]?.[0] || 0;
    
    return NextResponse.json({
      success: true,
      message: `アバターを修正しました`,
      fixedCount: count,
    });
  } catch (error) {
    console.error('[Fix Avatars API] Error:', error);
    return NextResponse.json(
      { success: false, error: 'Failed to fix avatars' },
      { status: 500 }
    );
  }
}
