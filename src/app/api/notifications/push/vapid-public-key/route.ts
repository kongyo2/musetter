import { NextResponse } from "next/server";

export const GET = () => {
  const publicKey = process.env.VAPID_PUBLIC_KEY || undefined;
  return NextResponse.json(
    { enabled: !!publicKey, publicKey },
    { headers: { "Cache-Control": "no-store" } },
  );
};
