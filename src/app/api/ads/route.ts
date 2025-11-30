import { NextRequest, NextResponse } from 'next/server';
import { getDb, saveDb } from '@/lib/db';
import { AD_CONFIG, AD_TRANSACTION_TYPES } from '@/lib/db/schema-economy';
import { getOrCreateWallet, spendCoins } from '@/lib/models/wallet';

// 広告キャッシュ（5分間有効）- 広告は頻繁に変わらないため長めに
let adsCache: { data: any[]; timestamp: number } | null = null;
const ADS_CACHE_TTL = 5 * 60 * 1000;

// 広告一覧取得（アクティブな広告）
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const userId = searchParams.get('userId');
    const myAds = searchParams.get('myAds') === 'true';
    
    const db = await getDb();
    
    if (myAds && userId) {
      // 自分の広告一覧
      const result = db.exec(`
        SELECT ads.*, users.username, users.display_name, users.avatar_url
        FROM ads
        JOIN users ON ads.user_id = users.id
        WHERE ads.user_id = ?
        ORDER BY ads.created_at DESC
      `, [parseInt(userId)]);
      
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
    }
    
    // 認証バッジユーザーかどうか確認（広告削減特典）
    let adLimit = 3; // デフォルトは3件
    if (userId) {
      const userResult = db.exec('SELECT is_verified FROM users WHERE id = ?', [parseInt(userId)]);
      if (userResult.length > 0 && userResult[0].values.length > 0) {
        const isVerified = userResult[0].values[0][0];
        if (isVerified) {
          adLimit = 1; // 認証バッジユーザーは広告1件のみ（70%削減）
        }
      }
    }
    
    // キャッシュが有効ならそれを使用（認証バッジユーザーでない場合）
    const now = Date.now();
    if (!userId && adsCache && now - adsCache.timestamp < ADS_CACHE_TTL) {
      return NextResponse.json(adsCache.data.slice(0, adLimit), {
        headers: { 'Cache-Control': 'public, max-age=60, stale-while-revalidate=300' }
      });
    }
    
    // アクティブな広告をランダムに取得
    const result = db.exec(`
      SELECT ads.*, users.username, users.display_name, users.avatar_url
      FROM ads
      JOIN users ON ads.user_id = users.id
      WHERE ads.status = 'active'
        AND datetime(ads.starts_at) <= datetime('now')
        AND datetime(ads.ends_at) > datetime('now')
      ORDER BY RANDOM()
      LIMIT 5
    `);
    
    if (result.length === 0) {
      adsCache = { data: [], timestamp: now };
      return NextResponse.json([]);
    }
    
    const columns = result[0].columns;
    const allAds = result[0].values.map((row: any) => {
      const ad: any = {};
      columns.forEach((col: string, idx: number) => {
        ad[col] = row[idx];
      });
      return ad;
    });
    
    // キャッシュを更新
    adsCache = { data: allAds, timestamp: now };
    
    const ads = allAds.slice(0, adLimit);
    
    // インプレッションをカウント（非同期で実行、レスポンスをブロックしない）
    const adIds = ads.map((a: any) => a.id);
    if (adIds.length > 0) {
      setImmediate(async () => {
        try {
          const placeholders = adIds.map(() => '?').join(',');
          db.run(`UPDATE ads SET impressions = impressions + 1 WHERE id IN (${placeholders})`, adIds);
          await saveDb();
        } catch { /* ignore */ }
      });
    }
    
    return NextResponse.json(ads);
  } catch (error) {
    console.error('Error fetching ads:', error);
    return NextResponse.json({ error: 'Failed to fetch ads' }, { status: 500 });
  }
}

// 広告作成
export async function POST(request: NextRequest) {
  try {
    // 認証チェック
    const { verifyAccessToken, requireCSRF } = await import("@/lib/middleware/auth");
    
    // CSRF検証
    const csrfError = requireCSRF(request);
    if (csrfError) return csrfError;
    
    const authUser = await verifyAccessToken(request);
    if (!authUser) {
      return NextResponse.json({ error: "認証が必要です" }, { status: 401 });
    }
    
    const body = await request.json();
    const { content, imageUrl, linkUrl, days } = body;
    
    if (!content) {
      return NextResponse.json({ error: '必須項目が不足しています' }, { status: 400 });
    }
    
    // 認証済みユーザーのIDを使用（リクエストボディのuserIdは無視）
    const userIdNum = authUser.userId;
    
    if (content.length > AD_CONFIG.MAX_CONTENT_LENGTH) {
      return NextResponse.json({ error: `広告文は${AD_CONFIG.MAX_CONTENT_LENGTH}文字以内にしてください` }, { status: 400 });
    }
    
    const daysNum = Math.min(Math.max(parseInt(days) || AD_CONFIG.MIN_DAYS, AD_CONFIG.MIN_DAYS), AD_CONFIG.MAX_DAYS);
    const cost = AD_CONFIG.COST_PER_DAY * daysNum;
    
    // ウォレット残高確認
    const wallet = await getOrCreateWallet(userIdNum);
    if (wallet.balance < cost) {
      return NextResponse.json({ error: `残高が不足しています（必要: ${cost}コイン、残高: ${wallet.balance}コイン）` }, { status: 400 });
    }
    
    // コインを消費
    const spendResult = await spendCoins(userIdNum, cost, AD_TRANSACTION_TYPES.AD_PURCHASE, `広告掲載（${daysNum}日間）`);
    if (!spendResult.success) {
      return NextResponse.json({ error: spendResult.error || '残高が不足しています' }, { status: 400 });
    }
    
    // 広告を作成
    const db = await getDb();
    const endsAt = new Date();
    endsAt.setDate(endsAt.getDate() + daysNum);
    
    db.run(`
      INSERT INTO ads (user_id, content, image_url, link_url, cost, ends_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `, [userIdNum, content, imageUrl || null, linkUrl || null, cost, endsAt.toISOString()]);
    
    await saveDb();
    
    const result = db.exec('SELECT MAX(id) as id FROM ads');
    const adId = result[0]?.values[0]?.[0];
    
    return NextResponse.json({ 
      success: true, 
      adId,
      cost,
      endsAt: endsAt.toISOString(),
      message: `広告を作成しました（${cost}コイン消費）`
    }, { status: 201 });
  } catch (error) {
    console.error('Error creating ad:', error);
    return NextResponse.json({ error: '広告の作成に失敗しました' }, { status: 500 });
  }
}
