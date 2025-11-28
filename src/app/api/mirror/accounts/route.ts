// Twitter Mirror Accounts API
// ミラーアカウント管理用エンドポイント

import { NextRequest, NextResponse } from 'next/server';
import { getDb, saveDb } from '@/lib/db';
import { 
  createMirrorAccountsTable,
  getAllMirrorAccounts,
  getOrCreateMirrorAccount 
} from '@/lib/scraper/mirror-accounts';

// GET: 全ミラーアカウントを取得
export async function GET() {
  try {
    await createMirrorAccountsTable();
    const accounts = await getAllMirrorAccounts();
    
    return NextResponse.json({
      success: true,
      accounts,
      count: accounts.length,
    });
  } catch (error) {
    console.error('[Mirror Accounts API] Error:', error);
    return NextResponse.json(
      { success: false, error: 'Failed to get accounts' },
      { status: 500 }
    );
  }
}

// POST: 新しいミラーアカウントを追加
export async function POST(request: NextRequest) {
  try {
    await createMirrorAccountsTable();
    
    const body = await request.json();
    const { twitter_handle, twitter_name, twitter_profile_image } = body;
    
    if (!twitter_handle) {
      return NextResponse.json(
        { success: false, error: 'twitter_handle is required' },
        { status: 400 }
      );
    }
    
    const account = await getOrCreateMirrorAccount(
      twitter_handle,
      twitter_name || twitter_handle,
      twitter_profile_image || '/default-avatar.png'
    );
    
    return NextResponse.json({
      success: true,
      account,
    });
  } catch (error) {
    console.error('[Mirror Accounts API] Error:', error);
    return NextResponse.json(
      { success: false, error: 'Failed to create account' },
      { status: 500 }
    );
  }
}

// PATCH: ミラーアカウントの有効/無効を切り替え
export async function PATCH(request: NextRequest) {
  try {
    const body = await request.json();
    const { id, is_active } = body;
    
    if (id === undefined) {
      return NextResponse.json(
        { success: false, error: 'id is required' },
        { status: 400 }
      );
    }
    
    const db = await getDb();
    db.run('UPDATE mirror_accounts SET is_active = ? WHERE id = ?', [is_active ? 1 : 0, parseInt(id)]);
    await saveDb();
    
    return NextResponse.json({
      success: true,
      message: is_active ? 'Account activated' : 'Account deactivated',
    });
  } catch (error) {
    console.error('[Mirror Accounts API] Error:', error);
    return NextResponse.json(
      { success: false, error: 'Failed to update account' },
      { status: 500 }
    );
  }
}

// DELETE: ミラーアカウントを無効化
export async function DELETE(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');
    
    if (!id) {
      return NextResponse.json(
        { success: false, error: 'id is required' },
        { status: 400 }
      );
    }
    
    const db = await getDb();
    db.run('UPDATE mirror_accounts SET is_active = 0 WHERE id = ?', [parseInt(id)]);
    await saveDb();
    
    return NextResponse.json({
      success: true,
      message: 'Account deactivated',
    });
  } catch (error) {
    console.error('[Mirror Accounts API] Error:', error);
    return NextResponse.json(
      { success: false, error: 'Failed to deactivate account' },
      { status: 500 }
    );
  }
}
