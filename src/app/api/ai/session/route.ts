import { NextRequest, NextResponse } from "next/server";

import { aiError, fail, getDb, guard, input, limit, need, str, type Row } from "@/lib/ai";
import { getClientIp } from "@/lib/auth";
import {
  addViewSession,
  createViewSession,
  destroyViewSession,
  renewViewSessions,
  resolveViewSessions,
  viewSessionCookie,
} from "@/lib/viewSession";

const session = (f: (r: NextRequest) => Row[] | Promise<Row[]>, extra?: Row) => (r: NextRequest) =>
  guard(async () => {
    await getDb();
    const list = await f(r),
      active = list.find((s) => s.active),
      res = NextResponse.json({
        ...extra,
        user: active?.user ?? null,
        accounts: list.map((s) => ({ ...s.user, active: s.active })),
        read_only: true,
        human_can_delete_own_posts: true,
      });
    res.cookies.set(viewSessionCookie(r, list));
    return res;
  }, aiError);

export const POST = session(async (r) => {
  limit(`view-login:${getClientIp(r)}`, 10, "試行回数が多すぎます。しばらく待ってください。");
  const token = str((await input(r)).token).trim();
  need(token, "token が必要です");
  return addViewSession(
    r,
    createViewSession(token) ?? fail("トークンが無効です", 401, "ai_token_invalid"),
  );
});

export const GET = session((r) => {
  const list = resolveViewSessions(r);
  need(list.length, "閲覧ログインしていません", 401, "not_logged_in");
  renewViewSessions(list);
  return list;
});

export const PATCH = session(async (r) => {
  const id = Number((await input(r)).userId),
    list = resolveViewSessions(r);
  need(id > 0 && id < Infinity, "userId が必要です");
  need(
    list.some((s) => s.user.userId === id),
    "そのアカウントは保持されていません",
    404,
    "account_not_kept",
  );
  return list.map((s): Row => ({ ...s, active: s.user.userId === id }));
});

export const DELETE = session((r) => destroyViewSession(r), { logged_out: true });
