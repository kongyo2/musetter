import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { getDb } from "@/lib/db";
import { addPepper, isPepperConfigured } from "@/lib/crypto";

export async function POST(request: NextRequest) {
  try {
    const { userId, password } = await request.json();

    if (!userId || !password) {
      return NextResponse.json(
        { error: "ユーザーIDとパスワードが必要です" },
        { status: 400 }
      );
    }

    const db = await getDb();
    const result = db.exec(
      "SELECT id, username, email, password, created_at FROM users WHERE id = ?",
      [userId]
    );

    if (result.length === 0 || result[0].values.length === 0) {
      return NextResponse.json(
        { error: "ユーザーが見つかりません" },
        { status: 404 }
      );
    }

    const row = result[0].values[0];
    const user = {
      id: row[0] as number,
      username: row[1] as string,
      email: row[2] as string,
      password: row[3] as string,
      created_at: row[4] as string,
    };

    // パスワードを検証（Pepper対応）
    let isPasswordValid = false;

    if (isPepperConfigured()) {
      isPasswordValid = await bcrypt.compare(
        addPepper(password),
        user.password
      );
    }

    // Pepper付きで失敗した場合、Pepperなしでも試す
    if (!isPasswordValid) {
      isPasswordValid = await bcrypt.compare(password, user.password);
    }

    if (!isPasswordValid) {
      return NextResponse.json(
        { error: "パスワードが正しくありません" },
        { status: 401 }
      );
    }

    return NextResponse.json({
      user: {
        username: user.username,
        email: user.email,
        created_at: user.created_at,
      },
    });
  } catch (error) {
    console.error("Password verification error:", error);
    return NextResponse.json(
      { error: "エラーが発生しました" },
      { status: 500 }
    );
  }
}
