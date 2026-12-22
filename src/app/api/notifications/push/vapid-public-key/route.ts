import { NextResponse } from "next/server";

export async function GET() {
  const publicKey = process.env.VAPID_PUBLIC_KEY || "";
  if (!publicKey) {
    return NextResponse.json({ enabled: false }, { headers: { "Cache-Control": "no-store" } });
  }
  return NextResponse.json(
    { enabled: true, publicKey },
    { headers: { "Cache-Control": "no-store" } },
  );
}
