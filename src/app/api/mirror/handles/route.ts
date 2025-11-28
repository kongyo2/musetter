// Twitter Mirror Handles API
// 監視対象ハンドルリスト管理

import { NextRequest, NextResponse } from 'next/server';
import { getDb, saveDb } from '@/lib/db';

// ハンドルリストテーブル作成
async function createHandlesTable() {
  const db = await getDb();
  db.run(`
    CREATE TABLE IF NOT EXISTS mirror_handles (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      handle TEXT UNIQUE NOT NULL,
      is_active INTEGER DEFAULT 1,
      priority INTEGER DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);
  await saveDb();
}

// GET: ハンドルリストを取得
export async function GET() {
  try {
    await createHandlesTable();
    const db = await getDb();
    
    const result = db.exec('SELECT * FROM mirror_handles WHERE is_active = 1 ORDER BY priority DESC, handle ASC');
    
    const handles = result.length > 0 
      ? result[0].values.map(row => ({
          id: row[0] as number,
          handle: row[1] as string,
          is_active: row[2] === 1,
          priority: row[3] as number,
          created_at: row[4] as string,
        }))
      : [];
    
    return NextResponse.json({
      success: true,
      handles,
      count: handles.length,
    });
  } catch (error) {
    console.error('[Mirror Handles API] Error:', error);
    return NextResponse.json(
      { success: false, error: 'Failed to get handles' },
      { status: 500 }
    );
  }
}

// POST: ハンドルを追加
export async function POST(request: NextRequest) {
  try {
    await createHandlesTable();
    const db = await getDb();
    
    const body = await request.json();
    const { handle, handles, priority = 0 } = body;
    
    // 単一ハンドル追加
    if (handle) {
      const cleanHandle = handle.replace('@', '').toLowerCase();
      try {
        db.run(
          'INSERT INTO mirror_handles (handle, priority) VALUES (?, ?)',
          [cleanHandle, priority]
        );
        await saveDb();
        return NextResponse.json({ success: true, handle: cleanHandle });
      } catch {
        return NextResponse.json(
          { success: false, error: 'Handle already exists' },
          { status: 400 }
        );
      }
    }
    
    // 複数ハンドル追加
    if (handles && Array.isArray(handles)) {
      let added = 0;
      let skipped = 0;
      
      for (const h of handles) {
        const cleanHandle = h.replace('@', '').toLowerCase();
        try {
          db.run(
            'INSERT INTO mirror_handles (handle, priority) VALUES (?, ?)',
            [cleanHandle, priority]
          );
          added++;
        } catch {
          skipped++;
        }
      }
      
      await saveDb();
      return NextResponse.json({ success: true, added, skipped });
    }
    
    return NextResponse.json(
      { success: false, error: 'handle or handles is required' },
      { status: 400 }
    );
  } catch (error) {
    console.error('[Mirror Handles API] Error:', error);
    return NextResponse.json(
      { success: false, error: 'Failed to add handle' },
      { status: 500 }
    );
  }
}

// DELETE: ハンドルを削除
export async function DELETE(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const handle = searchParams.get('handle');
    const id = searchParams.get('id');
    
    const db = await getDb();
    
    if (handle) {
      const cleanHandle = handle.replace('@', '').toLowerCase();
      db.run('UPDATE mirror_handles SET is_active = 0 WHERE handle = ?', [cleanHandle]);
    } else if (id) {
      db.run('UPDATE mirror_handles SET is_active = 0 WHERE id = ?', [parseInt(id)]);
    } else {
      return NextResponse.json(
        { success: false, error: 'handle or id is required' },
        { status: 400 }
      );
    }
    
    await saveDb();
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('[Mirror Handles API] Error:', error);
    return NextResponse.json(
      { success: false, error: 'Failed to delete handle' },
      { status: 500 }
    );
  }
}

// PUT: ハンドルリストを一括インポート（handle.txtの内容）
export async function PUT(request: NextRequest) {
  try {
    await createHandlesTable();
    const db = await getDb();
    
    const body = await request.json();
    const { handles } = body;
    
    if (!handles || !Array.isArray(handles)) {
      return NextResponse.json(
        { success: false, error: 'handles array is required' },
        { status: 400 }
      );
    }
    
    let added = 0;
    let skipped = 0;
    
    for (const h of handles) {
      if (!h || typeof h !== 'string') continue;
      const cleanHandle = h.trim().replace('@', '').toLowerCase();
      if (!cleanHandle) continue;
      
      try {
        db.run(
          'INSERT OR IGNORE INTO mirror_handles (handle) VALUES (?)',
          [cleanHandle]
        );
        added++;
      } catch {
        skipped++;
      }
    }
    
    await saveDb();
    
    return NextResponse.json({
      success: true,
      added,
      skipped,
      total: handles.length,
    });
  } catch (error) {
    console.error('[Mirror Handles API] Error:', error);
    return NextResponse.json(
      { success: false, error: 'Failed to import handles' },
      { status: 500 }
    );
  }
}
