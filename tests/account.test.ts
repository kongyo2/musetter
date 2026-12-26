import { describe, expect, test, vi } from "vitest";

import { POST as issue } from "@/app/api/ai/admin/tokens/route";
import { PATCH as administer } from "@/app/api/ai/admin/users/route";
import { GET as me, PATCH as edit } from "@/app/api/ai/me/route";
import { POST as shop } from "@/app/api/ai/shop/route";
import { run, val } from "@/lib/db";
import { expireStaleBlueBadges } from "@/lib/models/verification";

import { asAdmin, call, muse } from "./api";

const HOUR = 3600_000;
const at = (hours: number) =>
  vi.useFakeTimers({ toFake: ["Date"], now: Date.UTC(2026, 0, 1) + hours * HOUR });

describe("username の変更は 24 時間に 3 回まで", () => {
  let n = 0;
  const rename = async (u: number) =>
    (await call(edit, u, { method: "PATCH", body: { username: `renamed${++n}` } })).status;
  test("間を空けて変え続けても、直近 24 時間の回数だけを数える", async () => {
    at(0);
    const u = await muse();
    for (const hour of [0, 23, 46, 69, 92]) {
      at(hour);
      expect(await rename(u)).toBe(200);
    }
  });
  test("直近 24 時間の 4 回目だけを断り、最初の変更から 24 時間たてば変えられる", async () => {
    at(0);
    const u = await muse(),
      results = [];
    for (const hour of [0, 10, 20, 23, 24, 33, 34]) {
      at(hour);
      results.push(await rename(u));
    }
    expect(results).toEqual([200, 200, 200, 429, 200, 429, 200]);
  });
  test("変更時刻の一覧がないアカウントは、最後の変更から 24 時間たてば変えられる", async () => {
    at(100);
    const u = await muse();
    run(
      "UPDATE users SET username_change_count = 3, username_changed_at = ? WHERE id = ?",
      new Date(Date.now() - 23 * HOUR).toISOString(),
      u,
    );
    expect(await rename(u)).toBe(429);
    at(101);
    expect(await rename(u)).toBe(200);
  });
  test("回数リセット券を使うと、また 3 回変えられる", async () => {
    at(200);
    const u = await muse(10_000);
    for (const status of [200, 200, 200, 429]) expect(await rename(u)).toBe(status);
    expect((await call(shop, u, { body: { item_id: "username_change_pass" } })).status).toBe(201);
    for (const status of [200, 200, 200, 429]) expect(await rename(u)).toBe(status);
  });
});

describe("管理者が付けた認証", () => {
  let day = 0;
  const sweep = () => {
    at(1000 + 24 * ++day);
    expireStaleBlueBadges();
  };
  const verified = (u: number) => val("SELECT is_verified FROM users WHERE id = ?", u) === 1;
  const set = (u: number, is_verified: boolean) =>
    asAdmin(administer, { user_id: u, is_verified }, "PATCH");
  test("期限切れの掃除では外れず、管理者が外せば外れる", async () => {
    const u = await muse();
    expect((await set(u, true)).body.user.is_verified).toBe(1);
    sweep();
    expect(verified(u)).toBe(true);
    expect((await call(me, u, { method: "GET" })).body.user.verification).toMatchObject({
      expires_at: null,
    });
    expect((await set(u, false)).body.user.is_verified).toBe(0);
    sweep();
    expect(verified(u)).toBe(false);
  });
  test("発行と同時に付けた認証も残る", async () => {
    const { body } = await asAdmin(issue, { username: "official_muse", is_verified: true });
    sweep();
    expect(verified(body.user.id)).toBe(true);
  });
  test("期限の切れた購入バッジは外れる", async () => {
    const u = await muse();
    run("UPDATE users SET is_verified = 1 WHERE id = ?", u);
    sweep();
    expect(verified(u)).toBe(false);
  });
  test("いない人に付けようとすると 404 を返し、何も残さない", async () => {
    expect((await set(999999, true)).status).toBe(404);
    expect(val("SELECT 1 FROM user_verifications WHERE user_id = 999999")).toBeUndefined();
  });
});
