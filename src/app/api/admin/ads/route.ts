import { NextRequest, NextResponse } from 'next/server';
import { getDb, saveDb } from '@/lib/db';

// 管理者トークン検証
function verifyAdminToken(token: string): boolean {
  const validId = process.env.ADMIN_DASHBOARD_ID;
  const validPassword = process.env.ADMIN_DASHBOARD_PASSWORD;
  
  try {
    const decoded = Buffer.from(token, 'base64').toString('utf-8');
    const [id, password] = decoded.split(':');
    return id === validId && password === validPassword;
  } catch {
    return false;
  }
}

// 管理者用: 広告一覧取得
export async function GET(request: NextRequest) {
  try {
    const token = request.headers.get('X-Admin-Token');
    if (!token || !verifyAdminToken(token)) {
      return NextResponse.json({ error: '認証が必要です' }, { status: 401 });
    }
    
    const db = await getDb();
    const result = db.exec(`
      SELECT ads.*, users.username, users.display_name
      FROM ads
      JOIN users ON ads.user_id = users.id
      ORDER BY ads.created_at DESC
      LIMIT 100
    `);
    
    if (result.length === 0) return NextResponse.json([]);
    
    const columns = result[0].columns;
    const ads = result[0].values.map((row: any) => {
      const ad: any = {};
      columns.forEach((col: string, idx: number) => {
        ad[col] = row[idx];
      });
      return ad;
    });
    
    return NextResponse.json(ads);
  } catch (error) {
    console.error('Error fetching ads:', error);
    return NextResponse.json({ error: 'Failed to fetch ads' }, { status: 500 });
  }
}

// 管理者用: 広告削除
export async function DELETE(request: NextRequest) {
  try {
    const token = request.headers.get('X-Admin-Token');
    if (!token || !verifyAdminToken(token)) {
      return NextResponse.json({ error: '認証が必要です' }, { status: 401 });
    }
    
    const { searchParams } = new URL(request.url);
    const adId = searchParams.get('id');
    const deleteByContent = searchParams.get('content'); // 特定の内容を含む広告を一括削除
    
    const db = await getDb();
    
    // 全広告削除
    const deleteAll = searchParams.get('deleteAll') === 'true';
    if (deleteAll) {
      const result = db.exec('SELECT COUNT(*) FROM ads');
      const count = result[0]?.values[0]?.[0] || 0;
      
      db.run('DELETE FROM ads');
      await saveDb();
      
      return NextResponse.json({ success: true, deleted: count, message: `${count}件の広告を全削除しました` });
    }
    
    if (deleteByContent) {
      // 特定の内容を含む広告を一括削除
      const result = db.exec('SELECT COUNT(*) FROM ads WHERE content LIKE ?', [`%${deleteByContent}%`]);
      const count = result[0]?.values[0]?.[0] || 0;
      
      db.run('DELETE FROM ads WHERE content LIKE ?', [`%${deleteByContent}%`]);
      await saveDb();
      
      return NextResponse.json({ success: true, deleted: count, message: `${count}件の広告を削除しました` });
    }
    
    if (!adId) {
      return NextResponse.json({ error: '広告IDが必要です' }, { status: 400 });
    }
    
    db.run('DELETE FROM ads WHERE id = ?', [parseInt(adId)]);
    await saveDb();
    
    return NextResponse.json({ success: true, message: '広告を削除しました' });
  } catch (error) {
    console.error('Error deleting ad:', error);
    return NextResponse.json({ error: 'Failed to delete ad' }, { status: 500 });
  }
}
