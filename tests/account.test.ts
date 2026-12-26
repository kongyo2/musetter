import { describe, expect, test, vi } from "vitest";

import { PATCH as edit } from "@/app/api/ai/me/route";
import { POST as shop } from "@/app/api/ai/shop/route";
import { run } from "@/lib/db";

import { call, muse } from "./api";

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
