import { NextRequest, NextResponse } from 'next/server';
import { getDb, saveDb } from '@/lib/db';
import { sanitizeContent } from '@/lib/sanitize';
import { checkRateLimit } from '@/lib/rateLimit';

export async function POST(request: NextRequest) {
  try {
    // レート制限（1時間に5回まで）
    const clientIp = request.headers.get("x-forwarded-for")?.split(",")[0] || "unknown";
    const rateLimit = checkRateLimit(`contact:${clientIp}`, { windowMs: 60 * 60 * 1000, maxRequests: 5 });
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: "お問い合わせが多すぎます。しばらく待ってから再試行してください。" },
        { status: 429 }
      );
    }

    const { email, category, subject, message } = await request.json();

    // 入力検証
    if (!email || !category || !subject || !message) {
      return NextResponse.json(
        { error: 'すべての項目を入力してください' },
        { status: 400 }
      );
    }

    // メール形式の検証
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      return NextResponse.json(
        { error: '有効なメールアドレスを入力してください' },
        { status: 400 }
      );
    }

    // カテゴリの検証
    const validCategories = ['bug', 'feature', 'account', 'abuse', 'other'];
    if (!validCategories.includes(category)) {
      return NextResponse.json(
        { error: '無効なカテゴリです' },
        { status: 400 }
      );
    }

    // サニタイズ
    const sanitizedSubject = sanitizeContent(subject).slice(0, 200);
    const sanitizedMessage = sanitizeContent(message).slice(0, 2000);

    const db = await getDb();
    db.run(
      'INSERT INTO contacts (email, category, subject, message) VALUES (?, ?, ?, ?)',
      [email, category, sanitizedSubject, sanitizedMessage]
    );
    await saveDb();

    return NextResponse.json({
      success: true,
      message: 'お問い合わせを受け付けました。内容を確認の上、ご連絡いたします。',
    });
  } catch (error) {
    console.error('Contact form error:', error);
    return NextResponse.json(
      { error: 'お問い合わせの送信に失敗しました' },
      { status: 500 }
    );
  }
}
