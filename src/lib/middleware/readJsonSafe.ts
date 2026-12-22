import { NextRequest } from "next/server";

export const MAX_JSON_BODY_BYTES = 1 * 1024 * 1024;

export async function readJsonSafe(
  request: NextRequest,
  maxBytes: number = MAX_JSON_BODY_BYTES
): Promise<Record<string, any>> { // eslint-disable-line @typescript-eslint/no-explicit-any
  try {
    const declared = Number(request.headers.get("content-length") ?? "0");
    if (Number.isFinite(declared) && declared > maxBytes) {
      return {};
    }

    let text: string;
    if (!request.body) {
      text = await request.text();
    } else {
      const reader = request.body.getReader();
      const chunks: Uint8Array[] = [];
      let total = 0;
      let tooLarge = false;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        if (!value) continue;
        total += value.byteLength;
        if (total > maxBytes) {
          tooLarge = true;
          break;
        }
        chunks.push(value);
      }
      if (tooLarge) {
        try {
          await reader.cancel();
        } catch {
        }
        return {};
      }
      text = Buffer.concat(chunks.map((chunk) => Buffer.from(chunk))).toString("utf8");
    }
    if (!text || !text.trim()) return {};
    const parsed = JSON.parse(text);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}
