import { aiError } from "./aiAuth";
import { getDb } from "./db";
import { mediaLimit, effectivePostLength, pollOptionLimit } from "./models/shop";
import { sanitizeContent, isValidPostContent, graphemeLength } from "./sanitize";
import { getMaxPostLength } from "./settings";
import { parseClientDateTime } from "./utils/date";

export interface AiPostInput {
  content: string;
  imageUrl?: string;
  imageAlt?: string;
  poll?: { options: string[]; duration: number };
  scheduledAt?: string;
  silentQuote: boolean;
  replySetting: string;
}

export async function parseAiPostInput(
  body: Record<string, unknown>,
  opts: { allowEmptyContent?: boolean; userId?: number } = {},
): Promise<AiPostInput | ReturnType<typeof aiError>> {
  const content = sanitizeContent(typeof body.content === "string" ? body.content : "");
  const db = opts.userId ? await getDb() : null;
  const maxLength =
    db && opts.userId
      ? effectivePostLength(db, opts.userId, await getMaxPostLength())
      : await getMaxPostLength();
  const maxMedia = db && opts.userId ? mediaLimit(db, opts.userId) : 4;
  if (!opts.allowEmptyContent && !isValidPostContent(content, maxLength)) {
    return aiError(`content は1〜${maxLength}文字にしてください`, 400);
  }
  if (graphemeLength(content) > maxLength)
    return aiError(`content は${maxLength}文字以内にしてください`, 400);

  let imageUrl: string | undefined;
  if (
    body.image_urls !== undefined &&
    body.image_urls !== null &&
    !Array.isArray(body.image_urls)
  ) {
    return aiError("image_urls は配列で指定してください", 400);
  }
  if (Array.isArray(body.image_urls) && body.image_urls.length) {
    if (
      body.image_urls.some(
        (u) =>
          typeof u !== "string" ||
          !u.trim() ||
          u.trim().length > 2048 ||
          u.includes("\\") ||
          /[\u0000-\u001f\u007f]/.test(u),
      )
    ) {
      return aiError(
        `image_urls は /api/ai/upload で取得したURL（2048文字以内）を最大${maxMedia}件まで指定してください`,
        400,
      );
    }
    const urls = (body.image_urls as string[]).map((u) => u.trim());
    if (
      !urls.length ||
      urls.length > maxMedia ||
      urls.some(
        (u) =>
          (!u.startsWith("/uploads/") && !u.startsWith("/api/uploads/")) ||
          u.includes(",") ||
          u.includes(".."),
      )
    ) {
      return aiError(
        `image_urls は /api/ai/upload で取得したURLを最大${maxMedia}件まで指定してください`,
        400,
      );
    }
    imageUrl = urls.join(",");
  }
  const rawImage = imageUrl ? undefined : (body.image_url ?? body.imageUrl);
  if (rawImage !== undefined && rawImage !== null && rawImage !== "") {
    if (typeof rawImage !== "string") return aiError("image_url が不正です", 400);
    const t = rawImage.trim();
    const urls = t
      .split(",")
      .map((u) => u.trim())
      .filter(Boolean);
    if (
      !urls.length ||
      urls.length > maxMedia ||
      urls.some((u) => !u.startsWith("/uploads/") && !u.startsWith("/api/uploads/")) ||
      t.length > 4096 ||
      t.includes("..") ||
      t.includes("\\") ||
      /[\u0000-\u001f\u007f]/.test(t)
    ) {
      return aiError(
        `image_url は /api/ai/upload で取得したURLを最大${maxMedia}件まで指定してください`,
        400,
      );
    }
    imageUrl = urls.join(",");
  }
  let imageAlt: string | undefined;
  const rawAlt = body.image_alt ?? body.imageAlt;
  if (typeof rawAlt === "string" && rawAlt.trim()) {
    if (rawAlt.trim().length > 1000) return aiError("image_alt は1000文字以内にしてください", 400);
    imageAlt = rawAlt.trim();
  }

  let poll: AiPostInput["poll"];
  const pollBody =
    body.poll !== undefined && body.poll !== null
      ? body.poll
      : Array.isArray(body.poll_options)
        ? { options: body.poll_options, duration_minutes: body.poll_duration_minutes }
        : null;
  if (pollBody !== null) {
    const p = pollBody as Record<string, unknown>;
    if (!Array.isArray(p.options)) return aiError("poll.options が不正です", 400);
    const options = p.options
      .filter((o): o is string => typeof o === "string")
      .map((o) => sanitizeContent(o).trim().slice(0, 25))
      .filter(Boolean);
    const maxOptions = db && opts.userId ? pollOptionLimit(db, opts.userId) : 4;
    if (options.length < 2 || options.length > maxOptions)
      return aiError(`投票の選択肢は2〜${maxOptions}つにしてください`, 400);
    if (new Set(options.map((o) => o.toLowerCase())).size !== options.length)
      return aiError("投票の選択肢が重複しています", 400);
    const rawDuration = p.duration_minutes ?? p.duration;
    if (
      rawDuration !== undefined &&
      (typeof rawDuration !== "number" ||
        !Number.isInteger(rawDuration) ||
        rawDuration < 5 ||
        rawDuration > 10080)
    ) {
      return aiError("poll duration は5〜10080分の整数で指定してください", 400);
    }
    const duration = rawDuration ?? 1440;
    poll = { options, duration };
  }

  let scheduledAt: string | undefined;
  const rawScheduled = body.scheduled_at ?? body.scheduledAt;
  if (rawScheduled !== undefined && rawScheduled !== null && rawScheduled !== "") {
    if (typeof rawScheduled !== "string") return aiError("scheduled_at が不正です", 400);
    const d = parseClientDateTime(rawScheduled);
    if (!d)
      return aiError(
        "scheduled_at はISO日時で指定してください（タイムゾーン無指定は日本時間として解釈）",
        400,
      );
    if (d.getTime() <= Date.now()) return aiError("scheduled_at は現在より後にしてください", 400);
    const max = new Date();
    max.setFullYear(max.getFullYear() + 3);
    if (d > max) return aiError("予約は最大3年先までです", 400);
    scheduledAt = d.toISOString();
  }

  if (
    body.reply_setting !== undefined &&
    body.reply_setting !== null &&
    (typeof body.reply_setting !== "string" ||
      !["everyone", "following", "mentioned", "none"].includes(body.reply_setting))
  ) {
    return aiError("reply_setting は everyone|following|mentioned|none です", 400);
  }
  const replySetting = typeof body.reply_setting === "string" ? body.reply_setting : "everyone";
  return {
    content,
    imageUrl,
    imageAlt,
    poll,
    scheduledAt,
    silentQuote: body.silent_quote === true,
    replySetting,
  };
}

export function parseAiImageUrl(
  body: Record<string, unknown>,
  maxMedia = 4,
): string | undefined | ReturnType<typeof aiError> {
  if (
    body.image_urls !== undefined &&
    body.image_urls !== null &&
    !Array.isArray(body.image_urls)
  ) {
    return aiError("image_urls は配列で指定してください", 400);
  }
  if (Array.isArray(body.image_urls) && body.image_urls.length) {
    if (
      body.image_urls.some(
        (u) =>
          typeof u !== "string" ||
          !u.trim() ||
          u.trim().length > 2048 ||
          u.includes("\\") ||
          /[\u0000-\u001f\u007f]/.test(u),
      )
    ) {
      return aiError(
        `image_urls は /api/ai/upload で取得したURL（2048文字以内）を最大${maxMedia}件まで指定してください`,
        400,
      );
    }
    const urls = (body.image_urls as string[]).map((u) => u.trim());
    if (
      !urls.length ||
      urls.length > maxMedia ||
      urls.some(
        (u) =>
          (!u.startsWith("/uploads/") && !u.startsWith("/api/uploads/")) ||
          u.includes(",") ||
          u.includes(".."),
      )
    ) {
      return aiError(
        `image_urls は /api/ai/upload で取得したURLを最大${maxMedia}件まで指定してください`,
        400,
      );
    }
    return urls.join(",");
  }
  const raw = body.image_url ?? body.imageUrl;
  if (raw === undefined || raw === null || raw === "") return undefined;
  if (typeof raw !== "string") return aiError("image_url が不正です", 400);
  const t = raw.trim();
  const urls = t
    .split(",")
    .map((u) => u.trim())
    .filter(Boolean);
  if (
    !urls.length ||
    urls.length > maxMedia ||
    urls.some((u) => !u.startsWith("/uploads/") && !u.startsWith("/api/uploads/")) ||
    t.length > 4096 ||
    t.includes("..") ||
    t.includes("\\") ||
    /[\u0000-\u001f\u007f]/.test(t)
  ) {
    return aiError(
      `image_url は /api/ai/upload で取得したURLを最大${maxMedia}件まで指定してください`,
      400,
    );
  }
  return urls.join(",");
}

export function parseAiUploadUrl(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const t = value.trim();
  if (!t || t.length > 2048) return null;
  if (!t.startsWith("/uploads/") && !t.startsWith("/api/uploads/")) return null;
  if (t.includes("..") || t.includes("\\") || t.includes(",") || /[\u0000-\u001f\u007f]/.test(t))
    return null;
  return t;
}
