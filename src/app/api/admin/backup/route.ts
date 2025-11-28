import { NextRequest, NextResponse } from 'next/server';
import { createBackup, listBackups, restoreBackup } from '@/lib/backup';

// バックアップ一覧取得
export async function GET() {
  try {
    const backups = listBackups();
    return NextResponse.json({ backups });
  } catch (error) {
    console.error('List backups error:', error);
    return NextResponse.json({ error: 'Failed to list backups' }, { status: 500 });
  }
}

// バックアップ作成
export async function POST() {
  try {
    const result = createBackup();
    if (result.success) {
      return NextResponse.json({ success: true, fileName: result.fileName });
    }
    return NextResponse.json({ error: result.error }, { status: 500 });
  } catch (error) {
    console.error('Create backup error:', error);
    return NextResponse.json({ error: 'Failed to create backup' }, { status: 500 });
  }
}

// バックアップから復元
export async function PUT(request: NextRequest) {
  try {
    const { fileName } = await request.json();
    
    if (!fileName || typeof fileName !== 'string') {
      return NextResponse.json({ error: 'fileName is required' }, { status: 400 });
    }
    
    const result = restoreBackup(fileName);
    if (result.success) {
      return NextResponse.json({ success: true, message: `Restored from ${fileName}` });
    }
    return NextResponse.json({ error: result.error }, { status: 500 });
  } catch (error) {
    console.error('Restore backup error:', error);
    return NextResponse.json({ error: 'Failed to restore backup' }, { status: 500 });
  }
}
