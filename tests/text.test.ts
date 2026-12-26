import { describe, expect, test } from "vitest";

import { sanitizeContent } from "@/lib/sanitize";

describe("sanitizeContent", () => {
  test.each([
    ["  こんにちは #musetter @alice  ", "こんにちは #musetter @alice"],
    ["1 < 2 ですが 3 > 2 でもあります", "1  2 でもあります"],
    ["<b>太字</b>の<i>つもり</i>", "太字のつもり"],
    ["改行\nと\tタブは残す", "改行\nと\tタブは残す"],
    ["data:image/png;base64,AAAA", "data:image/png;base64,AAAA"],
    ["👨‍👩‍👧‍👦 家族", "👨‍👩‍👧‍👦 家族"],
    ["on = 'x' と書いただけ", "on = 'x' と書いただけ"],
  ])("ふつうの文章からは、タグの形をした部分と前後の空白だけを取り除く: %j", (given, kept) => {
    expect(sanitizeContent(given)).toBe(kept);
  });
});
