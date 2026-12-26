import { createHash } from "node:crypto";

import { authClientIp } from "@/lib/authClientIp";
import { detectTextLanguage } from "@/lib/detectLanguage";
import { isLocale } from "@/lib/i18n";
import { limit } from "@/lib/rateLimit";
import { api, fail, input, need, one, run, saveDbSoon, str } from "@/lib/route";
import { translateText } from "@/lib/translateProvider";

export const POST = api(
  "Translate error:",
  async (r) => {
    const origin = r.headers.get("origin"),
      host = r.headers.get("host");
    need(
      r.headers.get("sec-fetch-site") === "same-origin" ||
        (origin && host && new URL(origin).host === host),
      "不正なリクエストです",
      403,
    );
    limit(
      `translate:ip:${authClientIp(r)}`,
      30,
      "翻訳リクエストが多すぎます。少し待ってください。",
    );
    const { text: raw, target } = await input(r),
      text = str(raw).trim(),
      source = detectTextLanguage(text),
      hash = createHash("sha256").update(text).digest("hex");
    need(text && text.length <= 2000 && isLocale(target), "text / target が不正です");
    if (source === target) return { translatedText: text, source, provider: "none" };
    run(
      "CREATE TABLE IF NOT EXISTS translations (text_hash TEXT NOT NULL, target TEXT NOT NULL, source TEXT, translated TEXT NOT NULL, created_at INTEGER NOT NULL, PRIMARY KEY (text_hash, target))",
    );
    const cached = one(
      "SELECT source, translated FROM translations WHERE text_hash = ? AND target = ?",
      hash,
      target,
    );
    if (cached)
      return {
        translatedText: cached.translated,
        source: cached.source || source,
        provider: "cache",
      };
    const { translatedText, detectedSource, provider } =
      (await translateText(text, target, source)) ?? fail("翻訳に失敗しました", 502);
    run(
      "INSERT OR REPLACE INTO translations (text_hash, target, source, translated, created_at) VALUES (?, ?, ?, ?, ?)",
      hash,
      target,
      detectedSource,
      translatedText,
      Date.now(),
    );
    saveDbSoon();
    return { translatedText, source: detectedSource, provider };
  },
  "翻訳に失敗しました",
);
