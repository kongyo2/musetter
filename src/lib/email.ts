import { Resend } from 'resend';

const resend = new Resend(process.env.RESEND_API_KEY);

export async function sendVerificationEmail(
  email: string,
  verificationUrl: string,
  username: string
) {
  try {
    const { data, error } = await resend.emails.send({
      from: process.env.EMAIL_FROM || 'noreply@yourdomain.com',
      to: email,
      subject: 'メールアドレスの確認 - Sikotter',
      html: `
        <!DOCTYPE html>
        <html>
          <head>
            <meta charset="utf-8">
            <style>
              body {
                font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif;
                line-height: 1.6;
                color: #333;
                max-width: 600px;
                margin: 0 auto;
                padding: 20px;
              }
              .container {
                background-color: #ffffff;
                border-radius: 8px;
                padding: 40px;
                box-shadow: 0 2px 4px rgba(0,0,0,0.1);
              }
              .logo {
                text-align: center;
                margin-bottom: 30px;
              }
              h1 {
                color: #1da1f2;
                font-size: 24px;
                margin-bottom: 20px;
              }
              .button {
                display: inline-block;
                background-color: #1da1f2;
                color: #ffffff !important;
                text-decoration: none;
                padding: 12px 30px;
                border-radius: 25px;
                font-weight: bold;
                margin: 20px 0;
              }
              .footer {
                margin-top: 30px;
                padding-top: 20px;
                border-top: 1px solid #e1e8ed;
                font-size: 12px;
                color: #657786;
              }
              .link {
                color: #1da1f2;
                word-break: break-all;
              }
            </style>
          </head>
          <body>
            <div class="container">
              <div class="logo">
                <h1>🎵 Sikotter</h1>
              </div>
              
              <h1>メールアドレスの確認</h1>
              
              <p>こんにちは、${username}さん</p>
              
              <p>Sikotterへのご登録ありがとうございます。</p>
              
              <p>以下のボタンをクリックして、メールアドレスの確認を完了してください：</p>
              
              <div style="text-align: center;">
                <a href="${verificationUrl}" class="button">メールアドレスを確認する</a>
              </div>
              
              <p>ボタンが機能しない場合は、以下のURLをブラウザにコピー＆ペーストしてください：</p>
              <p class="link">${verificationUrl}</p>
              
              <div class="footer">
                <p>このメールに心当たりがない場合は、無視していただいて構いません。</p>
                <p>© ${new Date().getFullYear()} Sikotter. All rights reserved.</p>
              </div>
            </div>
          </body>
        </html>
      `,
    });

    if (error) {
      console.error('Email send error:', error);
      return { success: false, error };
    }

    console.log('Email sent successfully:', data);
    return { success: true, data };
  } catch (error) {
    console.error('Email send exception:', error);
    return { success: false, error };
  }
}
