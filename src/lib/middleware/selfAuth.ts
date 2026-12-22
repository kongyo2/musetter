import { NextRequest, NextResponse } from "next/server";

import { verifyAccessToken } from "./auth";

export async function requireSelf(
  request: NextRequest,
  claimedUserId: unknown,
): Promise<NextResponse | null> {
  const authUser = await verifyAccessToken(request);
  if (!authUser) {
    return NextResponse.json({ error: "認証が必要です" }, { status: 401 });
  }
  const claimedStr = String(claimedUserId);
  const claimed = /^[1-9][0-9]*$/.test(claimedStr) ? Number(claimedStr) : NaN;
  if (!Number.isFinite(claimed) || claimed !== authUser.userId) {
    return NextResponse.json(
      { error: "他のユーザーとして操作することはできません" },
      { status: 403 },
    );
  }
  return null;
}
