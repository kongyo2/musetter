import { NextResponse } from "next/server";

export async function GET() {
  return NextResponse.json(
    {
      error:
        "SNS連携ログインは提供していません。アカウント番号とパスフレーズでログインしてください。",
    },
    { status: 404 },
  );
}
