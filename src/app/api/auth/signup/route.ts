import { NextRequest, NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { createUser } from '@/lib/models/user';
import crypto from 'crypto';
import { sendVerificationEmail } from '@/lib/email';
import { isValidUsername, isValidEmail, isValidDisplayName } from '@/lib/sanitize';
import { checkRateLimit } from '@/lib/rateLimit';

export async function POST(request: NextRequest) {
  try {
    // レート制限（1時間に5回まで、IPベース）
    const clientIp = request.headers.get("x-forwarded-for")?.split(",")[0] || "unknown";
    const rateLimit = checkRateLimit(`signup:${clientIp}`, { windowMs: 60 * 60 * 1000, maxRequests: 5 });
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: "登録試行回数が多すぎます。しばらく待ってから再試行してください。" },
        { status: 429 }
      );
    }

    const body = await request.json();
    const { email, password, username, displayName, birthDate, inviteCode } = body;

    // バリデーション（生年月日は任意）
    if (!email || !password || !username || !displayName) {
      return NextResponse.json(
        { error: '必須項目が入力されていません' },
        { status: 400 }
      );
    }

    // ユーザー名の検証
    if (!isValidUsername(username)) {
      return NextResponse.json(
        { error: 'ユーザー名は1〜20文字の英数字とアンダースコアのみ使用できます' },
        { status: 400 }
      );
    }

    // メールアドレスの検証
    if (!isValidEmail(email)) {
      return NextResponse.json(
        { error: '有効なメールアドレスを入力してください' },
        { status: 400 }
      );
    }

    // 表示名の検証
    if (!isValidDisplayName(displayName)) {
      return NextResponse.json(
        { error: '表示名は1〜50文字で入力してください' },
        { status: 400 }
      );
    }

    // パスワードの検証（強化された強度チェック）
    const { validatePasswordRequirements } = await import('@/lib/passwordStrength');
    const passwordValidation = validatePasswordRequirements(password);
    if (!passwordValidation.valid) {
      return NextResponse.json(
        { error: passwordValidation.errors[0] },
        { status: 400 }
      );
    }

    // パスワードをハッシュ化（Pepper付き）
    const { addPepper, isPepperConfigured } = await import('@/lib/crypto');
    const passwordToHash = isPepperConfigured() ? addPepper(password) : password;
    const hashedPassword = await bcrypt.hash(passwordToHash, 12); // コストを12に増加

    // メール確認トークンを生成
    const verificationToken = crypto.randomBytes(32).toString('hex');

    // ユーザーを作成
    const user = await createUser(
      username,
      displayName,
      email,
      hashedPassword,
      undefined,
      undefined,
      verificationToken,
      birthDate
    );

    // 確認URLを生成（環境変数のベースURLを優先）
    const baseUrl = process.env.NEXT_PUBLIC_BASE_URL || request.nextUrl.origin;
    const verificationUrl = `${baseUrl}/api/auth/verify?token=${verificationToken}`;
    
    // 開発環境ではコンソールにも出力
    console.log('Verification token:', verificationToken);
    console.log('Verification URL:', verificationUrl);

    // メール送信
    if (process.env.RESEND_API_KEY && process.env.RESEND_API_KEY !== 'your_resend_api_key_here') {
      const emailResult = await sendVerificationEmail(email, verificationUrl, username);
      
      if (!emailResult.success) {
        console.error('Failed to send verification email:', emailResult.error);
        // メール送信失敗してもアカウントは作成済みなので、警告を返す
        return NextResponse.json({
          data: {
            user: {
              id: user.id,
              email: user.email,
              username: user.username,
              display_name: user.display_name,
              email_verified: user.email_verified,
            },
          },
          message: '登録が完了しましたが、確認メールの送信に失敗しました。コンソールのURLをご確認ください。',
          warning: 'email_send_failed',
        });
      }
      
      console.log('Verification email sent successfully');
    } else {
      console.log('RESEND_API_KEY not configured - email not sent');
    }

    // 招待コードがある場合は処理
    let inviteBonus = false;
    if (inviteCode) {
      try {
        const inviteRes = await fetch(`${process.env.NEXT_PUBLIC_BASE_URL || request.nextUrl.origin}/api/invite`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ inviteCode, newUserId: user.id }),
        });
        if (inviteRes.ok) {
          inviteBonus = true;
          console.log('Invite bonus applied for user:', user.id);
        }
      } catch (e) {
        console.error('Failed to apply invite bonus:', e);
      }
    }

    console.log('Signup success:', { userId: user.id });
    return NextResponse.json({
      data: {
        user: {
          id: user.id,
          email: user.email,
          username: user.username,
          display_name: user.display_name,
          email_verified: user.email_verified,
        },
      },
      message: inviteBonus 
        ? '登録が完了しました。招待ボーナス50 HMCを獲得！メールアドレスの確認をお願いします。'
        : '登録が完了しました。メールアドレスの確認をお願いします。',
    });
  } catch (error: unknown) {
    // 本番環境ではエラー詳細を隠す
    if (process.env.NODE_ENV === "production") {
      console.error('Signup error occurred');
      // 重複エラーの場合のみユーザーフレンドリーなメッセージ
      const errorMessage = error instanceof Error && error.message.includes('既に使用されています')
        ? error.message
        : '登録処理中にエラーが発生しました';
      return NextResponse.json(
        { error: errorMessage },
        { status: 500 }
      );
    } else {
      console.error('Signup error:', error);
      return NextResponse.json(
        { error: error instanceof Error ? error.message : 'Internal server error' },
        { status: 500 }
      );
    }
  }
}
