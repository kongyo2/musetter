import { NextRequest, NextResponse } from 'next/server';
import { getDb, saveDb } from '@/lib/db';
import { verifyAccessToken } from '@/lib/middleware/auth';
import { getOrCreateWallet, spendCoins, addCoins } from '@/lib/models/wallet';
import { HANDLE_MARKET_CONFIG, SHOP_TRANSACTION_TYPES } from '@/lib/db/schema-economy';

interface HandleListing {
  id: number;
  seller_id: number;
  username: string;
  price: number;
  description: string | null;
  status: string;
  buyer_id: number | null;
  sold_at: string | null;
  created_at: string;
  seller_username: string;
  seller_display_name: string;
  seller_avatar_url: string | null;
}

// 出品一覧取得
export async function GET(request: NextRequest) {
  try {
    const auth = await verifyAccessToken(request);
    const { searchParams } = new URL(request.url);
    const action = searchParams.get('action');
    
    const db = await getDb();

    // 自分の出品を取得
    if (action === 'my_listings' && auth) {
      const result = db.exec(`
        SELECT hl.*, u.username as seller_username, u.display_name as seller_display_name, u.avatar_url as seller_avatar_url
        FROM handle_listings hl
        JOIN users u ON hl.seller_id = u.id
        WHERE hl.seller_id = ?
        ORDER BY hl.created_at DESC
      `, [auth.userId]);

      const listings = result.length > 0 ? result[0].values.map(row => {
        const obj: Record<string, unknown> = {};
        result[0].columns.forEach((col, i) => obj[col] = row[i]);
        return obj as unknown as HandleListing;
      }) : [];

      return NextResponse.json({ listings });
    }

    // アクティブな出品一覧を取得
    const sortBy = searchParams.get('sort') || 'newest';
    const minPrice = searchParams.get('minPrice');
    const maxPrice = searchParams.get('maxPrice');
    const search = searchParams.get('search');

    let query = `
      SELECT hl.*, u.username as seller_username, u.display_name as seller_display_name, u.avatar_url as seller_avatar_url
      FROM handle_listings hl
      JOIN users u ON hl.seller_id = u.id
      WHERE hl.status = 'active'
    `;
    const params: (string | number)[] = [];

    if (minPrice) {
      query += ` AND hl.price >= ?`;
      params.push(parseInt(minPrice));
    }
    if (maxPrice) {
      query += ` AND hl.price <= ?`;
      params.push(parseInt(maxPrice));
    }
    if (search) {
      query += ` AND hl.username LIKE ?`;
      params.push(`%${search}%`);
    }

    switch (sortBy) {
      case 'price_asc':
        query += ` ORDER BY hl.price ASC`;
        break;
      case 'price_desc':
        query += ` ORDER BY hl.price DESC`;
        break;
      case 'oldest':
        query += ` ORDER BY hl.created_at ASC`;
        break;
      default:
        query += ` ORDER BY hl.created_at DESC`;
    }

    query += ` LIMIT 50`;

    const result = db.exec(query, params);
    const listings = result.length > 0 ? result[0].values.map(row => {
      const obj: Record<string, unknown> = {};
      result[0].columns.forEach((col, i) => obj[col] = row[i]);
      return obj as unknown as HandleListing;
    }) : [];

    return NextResponse.json({ listings });
  } catch (error) {
    console.error('Handle market GET error:', error);
    return NextResponse.json({ error: 'サーバーエラー' }, { status: 500 });
  }
}

// ハンドル出品
export async function POST(request: NextRequest) {
  try {
    const auth = await verifyAccessToken(request);
    if (!auth) {
      return NextResponse.json({ error: '認証が必要です' }, { status: 401 });
    }

    const body = await request.json();
    const { action, listingId, price, description } = body;

    const db = await getDb();

    // ハンドル購入
    if (action === 'buy') {
      if (!listingId) {
        return NextResponse.json({ error: '出品IDが必要です' }, { status: 400 });
      }

      // 出品情報を取得
      const listingResult = db.exec(`
        SELECT hl.*, u.username as current_username
        FROM handle_listings hl
        JOIN users u ON hl.seller_id = u.id
        WHERE hl.id = ? AND hl.status = 'active'
      `, [listingId]);

      if (listingResult.length === 0 || listingResult[0].values.length === 0) {
        return NextResponse.json({ error: '出品が見つかりません' }, { status: 404 });
      }

      const cols = listingResult[0].columns;
      const row = listingResult[0].values[0];
      const listing: Record<string, unknown> = {};
      cols.forEach((col, i) => listing[col] = row[i]);

      const sellerId = listing.seller_id as number;
      const handleUsername = listing.username as string;
      const handlePrice = listing.price as number;

      // 自分の出品は購入できない
      if (sellerId === auth.userId) {
        return NextResponse.json({ error: '自分の出品は購入できません' }, { status: 400 });
      }

      // 残高確認
      const wallet = await getOrCreateWallet(auth.userId);
      if (wallet.balance < handlePrice) {
        return NextResponse.json({ 
          error: `残高が不足しています（必要: ${handlePrice}コイン、残高: ${wallet.balance}コイン）` 
        }, { status: 400 });
      }

      // 購入者の現在のユーザー名を取得
      const buyerResult = db.exec(`SELECT username FROM users WHERE id = ?`, [auth.userId]);
      if (buyerResult.length === 0) {
        return NextResponse.json({ error: 'ユーザーが見つかりません' }, { status: 404 });
      }
      const buyerCurrentUsername = buyerResult[0].values[0][0] as string;

      // 手数料計算
      const platformFee = Math.floor(handlePrice * HANDLE_MARKET_CONFIG.PLATFORM_FEE_PERCENT / 100);
      const sellerReceives = handlePrice - platformFee;

      // トランザクション実行
      // 1. 購入者からコインを引く
      await spendCoins(
        auth.userId,
        handlePrice,
        SHOP_TRANSACTION_TYPES.HANDLE_PURCHASE,
        `ハンドル「@${handleUsername}」を購入`
      );

      // 2. 売り手にコインを付与（手数料引き）
      await addCoins(
        sellerId,
        sellerReceives,
        SHOP_TRANSACTION_TYPES.HANDLE_SALE,
        `ハンドル「@${handleUsername}」を売却（手数料${platformFee}コイン）`,
        auth.userId
      );

      // 3. ユーザー名を交換
      // 売り手のユーザー名を一時的なものに変更
      const tempUsername = `_sold_${Date.now()}_${sellerId}`;
      db.run(`UPDATE users SET username = ? WHERE id = ?`, [tempUsername, sellerId]);
      
      // 購入者のユーザー名を購入したハンドルに変更
      db.run(`UPDATE users SET username = ? WHERE id = ?`, [handleUsername, auth.userId]);
      
      // 売り手のユーザー名を購入者の元のユーザー名に変更
      db.run(`UPDATE users SET username = ? WHERE id = ?`, [buyerCurrentUsername, sellerId]);

      // 4. 出品を完了状態に更新
      db.run(`
        UPDATE handle_listings 
        SET status = 'sold', buyer_id = ?, sold_at = datetime('now'), updated_at = datetime('now')
        WHERE id = ?
      `, [auth.userId, listingId]);

      await saveDb();

      return NextResponse.json({
        success: true,
        message: `ハンドル「@${handleUsername}」を購入しました！あなたの新しいユーザー名は @${handleUsername} です。`,
        newUsername: handleUsername,
        oldUsername: buyerCurrentUsername,
      });
    }

    // ハンドル出品
    if (!price || price < HANDLE_MARKET_CONFIG.MIN_PRICE || price > HANDLE_MARKET_CONFIG.MAX_PRICE) {
      return NextResponse.json({ 
        error: `価格は${HANDLE_MARKET_CONFIG.MIN_PRICE}〜${HANDLE_MARKET_CONFIG.MAX_PRICE}コインの範囲で設定してください` 
      }, { status: 400 });
    }

    if (description && description.length > HANDLE_MARKET_CONFIG.MAX_DESCRIPTION_LENGTH) {
      return NextResponse.json({ 
        error: `説明文は${HANDLE_MARKET_CONFIG.MAX_DESCRIPTION_LENGTH}文字以内で入力してください` 
      }, { status: 400 });
    }

    // ユーザー情報を取得
    const userResult = db.exec(`
      SELECT username, created_at FROM users WHERE id = ?
    `, [auth.userId]);

    if (userResult.length === 0 || userResult[0].values.length === 0) {
      return NextResponse.json({ error: 'ユーザーが見つかりません' }, { status: 404 });
    }

    const username = userResult[0].values[0][0] as string;
    const createdAt = new Date(userResult[0].values[0][1] as string);
    const accountAgeDays = Math.floor((Date.now() - createdAt.getTime()) / (1000 * 60 * 60 * 24));

    // アカウント年齢チェック
    if (accountAgeDays < HANDLE_MARKET_CONFIG.MIN_ACCOUNT_AGE_DAYS) {
      return NextResponse.json({ 
        error: `アカウント作成から${HANDLE_MARKET_CONFIG.MIN_ACCOUNT_AGE_DAYS}日以上経過している必要があります` 
      }, { status: 400 });
    }

    // ユーザー名の長さチェック
    if (username.length < HANDLE_MARKET_CONFIG.MIN_USERNAME_LENGTH) {
      return NextResponse.json({ 
        error: `ユーザー名は${HANDLE_MARKET_CONFIG.MIN_USERNAME_LENGTH}文字以上である必要があります` 
      }, { status: 400 });
    }

    // 既に出品中かチェック
    const existingResult = db.exec(`
      SELECT id FROM handle_listings WHERE seller_id = ? AND status = 'active'
    `, [auth.userId]);

    if (existingResult.length > 0 && existingResult[0].values.length > 0) {
      return NextResponse.json({ error: '既に出品中のハンドルがあります' }, { status: 400 });
    }

    // 出品を作成
    db.run(`
      INSERT INTO handle_listings (seller_id, username, price, description)
      VALUES (?, ?, ?, ?)
    `, [auth.userId, username, price, description || null]);

    await saveDb();

    return NextResponse.json({
      success: true,
      message: `ハンドル「@${username}」を${price.toLocaleString()}コインで出品しました`,
    });
  } catch (error) {
    console.error('Handle market POST error:', error);
    return NextResponse.json({ error: 'サーバーエラー' }, { status: 500 });
  }
}

// 出品取り消し
export async function DELETE(request: NextRequest) {
  try {
    const auth = await verifyAccessToken(request);
    if (!auth) {
      return NextResponse.json({ error: '認証が必要です' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const listingId = searchParams.get('id');

    if (!listingId) {
      return NextResponse.json({ error: '出品IDが必要です' }, { status: 400 });
    }

    const db = await getDb();

    // 出品を確認
    const result = db.exec(`
      SELECT * FROM handle_listings WHERE id = ? AND seller_id = ? AND status = 'active'
    `, [parseInt(listingId), auth.userId]);

    if (result.length === 0 || result[0].values.length === 0) {
      return NextResponse.json({ error: '出品が見つかりません' }, { status: 404 });
    }

    // 出品を取り消し
    db.run(`
      UPDATE handle_listings SET status = 'cancelled', updated_at = datetime('now') WHERE id = ?
    `, [parseInt(listingId)]);

    await saveDb();

    return NextResponse.json({
      success: true,
      message: '出品を取り消しました',
    });
  } catch (error) {
    console.error('Handle market DELETE error:', error);
    return NextResponse.json({ error: 'サーバーエラー' }, { status: 500 });
  }
}
