import { NextRequest, NextResponse } from 'next/server';
import { getDb, saveDb } from '@/lib/db';

// 広告クリックをカウント
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const adId = parseInt(id);
    
    if (isNaN(adId)) {
      return NextResponse.json({ error: 'Invalid ad ID' }, { status: 400 });
    }
    
    const db = await getDb();
    db.run('UPDATE ads SET clicks = clicks + 1 WHERE id = ?', [adId]);
    await saveDb();
    
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Error tracking ad click:', error);
    return NextResponse.json({ error: 'Failed to track click' }, { status: 500 });
  }
}
