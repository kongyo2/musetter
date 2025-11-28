import { NextRequest, NextResponse } from 'next/server';
import { verifyUserEmail } from '@/lib/models/user';

export async function GET(request: NextRequest) {
  try {
    const searchParams = request.nextUrl.searchParams;
    const token = searchParams.get('token');

    if (!token) {
      // エラー時もリダイレクト（エラーメッセージをクエリパラメータで渡す）
      return NextResponse.redirect(
        new URL('/?modal=login&verify_error=missing_token', request.url)
      );
    }

    // トークンの形式検証（hex文字列、64文字）
    if (!/^[a-f0-9]{64}$/i.test(token)) {
      return NextResponse.redirect(
        new URL('/?modal=login&verify_error=invalid_token', request.url)
      );
    }

    const success = await verifyUserEmail(token);

    if (!success) {
      // トークンが無効または期限切れ
      return NextResponse.redirect(
        new URL('/?modal=login&verify_error=expired_token', request.url)
      );
    }

    // 確認成功後、ログインページにリダイレクト
    return NextResponse.redirect(new URL('/?modal=login&verified=true', request.url));
  } catch (error: unknown) {
    console.error('Verification error:', error);
    return NextResponse.redirect(
      new URL('/?modal=login&verify_error=server_error', request.url)
    );
  }
}
