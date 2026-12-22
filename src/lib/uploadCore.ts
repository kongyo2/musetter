import crypto from "crypto";
import { existsSync } from "fs";
import { writeFile, mkdir, statfs } from "fs/promises";
import path from "path";

import { NextRequest, NextResponse } from "next/server";

import { acquireKeyedLock } from "@/lib/locks";

const ALLOWED_TYPES = ["avatar", "header", "post", "message", "list", "ad"] as const;
type UploadType = (typeof ALLOWED_TYPES)[number];

const ALLOWED_MIME_TYPES: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/gif": "gif",
  "image/webp": "webp",
  "video/mp4": "mp4",
  "video/webm": "webm",
  "video/quicktime": "mov",
  "video/x-msvideo": "avi",
  "audio/mpeg": "mp3",
  "audio/wav": "wav",
  "audio/ogg": "ogg",
};

import { inspectAudio, stripAudioMetadata, MAX_AUDIO_DURATION_SECONDS } from "@/lib/audioInspect";
import {
  inspectImage,
  stripImageMetadata,
  MAX_IMAGE_PIXELS,
  MAX_IMAGE_SIDE,
} from "@/lib/imageInspect";
import { readFormDataLimited } from "@/lib/middleware/readBodyLimited";
import { inspectVideo, stripVideoMetadata, MAX_VIDEO_SIDE } from "@/lib/videoInspect";

function detectFileType(buffer: Buffer): string | null {
  if (buffer.length < 12) return null;

  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return "image/jpeg";
  }
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return "image/png";
  }
  if (
    buffer[0] === 0x47 &&
    buffer[1] === 0x49 &&
    buffer[2] === 0x46 &&
    buffer[3] === 0x38 &&
    (buffer[4] === 0x37 || buffer[4] === 0x39) &&
    buffer[5] === 0x61
  ) {
    return "image/gif";
  }
  if (
    buffer[0] === 0x52 &&
    buffer[1] === 0x49 &&
    buffer[2] === 0x46 &&
    buffer[3] === 0x46 &&
    buffer[8] === 0x57 &&
    buffer[9] === 0x45 &&
    buffer[10] === 0x42 &&
    buffer[11] === 0x50
  ) {
    return "image/webp";
  }
  if (
    buffer.length > 12 &&
    buffer[4] === 0x66 &&
    buffer[5] === 0x74 &&
    buffer[6] === 0x79 &&
    buffer[7] === 0x70
  ) {
    const brand = buffer.slice(8, 12).toString("ascii");
    if (["isom", "mp41", "mp42", "M4V ", "avc1", "iso2"].includes(brand)) {
      return "video/mp4";
    }
    if (brand === "qt  " || brand === "moov") {
      return "video/quicktime";
    }
    return "video/mp4";
  }
  if (buffer[0] === 0x1a && buffer[1] === 0x45 && buffer[2] === 0xdf && buffer[3] === 0xa3) {
    return "video/webm";
  }
  if (
    buffer[0] === 0x52 &&
    buffer[1] === 0x49 &&
    buffer[2] === 0x46 &&
    buffer[3] === 0x46 &&
    buffer[8] === 0x41 &&
    buffer[9] === 0x56 &&
    buffer[10] === 0x49 &&
    buffer[11] === 0x20
  ) {
    return "video/x-msvideo";
  }
  if (
    (buffer[0] === 0xff && (buffer[1] === 0xfb || buffer[1] === 0xf3 || buffer[1] === 0xf2)) ||
    (buffer[0] === 0x49 && buffer[1] === 0x44 && buffer[2] === 0x33)
  ) {
    return "audio/mpeg";
  }
  if (
    buffer[0] === 0x52 &&
    buffer[1] === 0x49 &&
    buffer[2] === 0x46 &&
    buffer[3] === 0x46 &&
    buffer[8] === 0x57 &&
    buffer[9] === 0x41 &&
    buffer[10] === 0x56 &&
    buffer[11] === 0x45
  ) {
    return "audio/wav";
  }
  if (buffer[0] === 0x4f && buffer[1] === 0x67 && buffer[2] === 0x67 && buffer[3] === 0x53) {
    return "audio/ogg";
  }
  return null;
}

const uploadRateLimit = new Map<number, { count: number; resetTime: number }>();
const MAX_UPLOAD_BODY_BYTES = 55 * 1024 * 1024;
const MAX_USER_UPLOAD_BYTES = Math.max(
  1,
  Number(process.env.SIK_MAX_USER_UPLOAD_BYTES) || 500 * 1024 * 1024,
);
const MAX_USER_UPLOAD_MB = Math.floor(MAX_USER_UPLOAD_BYTES / (1024 * 1024));
const MIN_FREE_DISK_BYTES = 512 * 1024 * 1024;

export async function handleUpload(request: NextRequest, userId: number) {
  try {
    const authUser = { userId };

    const now = Date.now();
    const userLimit = uploadRateLimit.get(authUser.userId);
    if (userLimit && now < userLimit.resetTime) {
      if (userLimit.count >= 50) {
        return NextResponse.json(
          { error: "アップロード数が上限に達しました。しばらく待ってから再試行してください。" },
          { status: 429 },
        );
      }
      userLimit.count++;
    } else {
      uploadRateLimit.set(authUser.userId, { count: 1, resetTime: now + 60 * 60 * 1000 });
    }

    const contentLength = request.headers.get("content-length");
    if (contentLength) {
      const bodyBytes = Number(contentLength);
      if (!Number.isFinite(bodyBytes) || bodyBytes < 0) {
        return NextResponse.json({ error: "Invalid Content-Length" }, { status: 400 });
      }
      if (bodyBytes > MAX_UPLOAD_BODY_BYTES) {
        return NextResponse.json({ error: "File is too large" }, { status: 413 });
      }
    }

    let formData: FormData;
    try {
      const limitedForm = await readFormDataLimited(request, MAX_UPLOAD_BODY_BYTES);
      if (!limitedForm) {
        return NextResponse.json({ error: "File is too large" }, { status: 413 });
      }
      formData = limitedForm;
    } catch {
      return NextResponse.json(
        { error: "multipart/form-data でファイルを送信してください" },
        { status: 400 },
      );
    }
    const file = formData.get("file") as File;
    const type = formData.get("type") as string;

    if (!file) {
      return NextResponse.json({ error: "No file provided" }, { status: 400 });
    }

    if (!type || !ALLOWED_TYPES.includes(type as UploadType)) {
      return NextResponse.json({ error: "Invalid upload type" }, { status: 400 });
    }

    const isVideo = file.type.startsWith("video/");
    const isAudio = file.type.startsWith("audio/");
    const isMedia = isVideo || isAudio;
    const maxSize = isMedia ? 50 * 1024 * 1024 : 5 * 1024 * 1024;

    if (file.size > maxSize) {
      return NextResponse.json(
        { error: `File size must be less than ${isMedia ? "50MB" : "5MB"}` },
        { status: 400 },
      );
    }

    if (!Object.hasOwn(ALLOWED_MIME_TYPES, file.type)) {
      return NextResponse.json(
        { error: "File must be a valid image, video, or audio file" },
        { status: 400 },
      );
    }

    const bytes = await file.arrayBuffer();
    const buffer = Buffer.from(bytes);

    const detected = detectFileType(buffer);
    let detectedType = file.type;

    if (file.type.startsWith("image/")) {
      if (
        !detected ||
        !detected.startsWith("image/") ||
        !Object.hasOwn(ALLOWED_MIME_TYPES, detected)
      ) {
        return NextResponse.json(
          { error: "Invalid file content. File must be a valid image." },
          { status: 400 },
        );
      }
      detectedType = detected;
    } else if (file.type.startsWith("video/") || file.type.startsWith("audio/")) {
      if (!detected) {
        return NextResponse.json(
          { error: "Invalid file content. File must be a valid video or audio file." },
          { status: 400 },
        );
      }
      if (detected !== file.type) {
        const isSameCategory =
          (file.type.startsWith("video/") && detected.startsWith("video/")) ||
          (file.type.startsWith("audio/") && detected.startsWith("audio/"));
        if (!isSameCategory || !Object.hasOwn(ALLOWED_MIME_TYPES, detected)) {
          return NextResponse.json(
            { error: "Invalid file content. File type mismatch." },
            { status: 400 },
          );
        }
        detectedType = detected;
      }
    }

    let outBuffer: Buffer = buffer;
    if (detectedType.startsWith("image/")) {
      const info = inspectImage(buffer);
      if (!info || info.width < 1 || info.height < 1) {
        return NextResponse.json(
          { error: "画像を読み取れませんでした。ファイルが破損している可能性があります。" },
          { status: 400 },
        );
      }
      if (
        info.width > MAX_IMAGE_SIDE ||
        info.height > MAX_IMAGE_SIDE ||
        info.width * info.height > MAX_IMAGE_PIXELS
      ) {
        return NextResponse.json(
          {
            error:
              "画像の解像度が大きすぎます（上限: 一辺10000px・3000万画素）。縮小してからアップロードしてください。",
          },
          { status: 400 },
        );
      }
      outBuffer = stripImageMetadata(buffer, detectedType);
    }

    if (detectedType.startsWith("video/")) {
      const vinfo = inspectVideo(buffer, detectedType);
      if (vinfo && (vinfo.width > MAX_VIDEO_SIDE || vinfo.height > MAX_VIDEO_SIDE)) {
        return NextResponse.json(
          {
            error:
              "動画の解像度が大きすぎます（上限: 一辺8192px）。縮小してからアップロードしてください。",
          },
          { status: 400 },
        );
      }
      outBuffer = stripVideoMetadata(buffer, detectedType);
    }
    if (detectedType.startsWith("audio/")) {
      const ainfo = inspectAudio(buffer, detectedType);
      if (!ainfo) {
        return NextResponse.json(
          { error: "音声を読み取れませんでした。ファイルが破損している可能性があります。" },
          { status: 400 },
        );
      }
      if (ainfo.durationSeconds > MAX_AUDIO_DURATION_SECONDS) {
        return NextResponse.json(
          { error: "音声が長すぎます（上限: 6時間）。分割してからアップロードしてください。" },
          { status: 400 },
        );
      }
      const strippedAudio = stripAudioMetadata(buffer, detectedType);
      if (!strippedAudio) {
        return NextResponse.json(
          { error: "音声を読み取れませんでした。ファイルが破損している可能性があります。" },
          { status: 400 },
        );
      }
      outBuffer = strippedAudio;
    }
    const releaseUploadLock = await acquireKeyedLock("upload:" + authUser.userId);
    try {
      const { getDb, saveDb } = await import("@/lib/db");
      const db = await getDb();
      const usageRows = db.exec(
        "SELECT COALESCE(SUM(bytes), 0) FROM upload_files WHERE user_id = ?",
        [authUser.userId],
      );
      const usedBytes =
        usageRows.length > 0 && usageRows[0].values.length > 0
          ? Number(usageRows[0].values[0][0])
          : 0;
      if (usedBytes + outBuffer.length > MAX_USER_UPLOAD_BYTES) {
        return NextResponse.json(
          {
            error:
              "アップロードの保存容量が上限に達しました（上限: " +
              MAX_USER_UPLOAD_MB +
              "MB）。不要なファイルを削除してから再試行してください。",
          },
          { status: 413 },
        );
      }
      const uploadRoot = path.join(process.cwd(), "data", "uploads");
      try {
        if (!existsSync(uploadRoot)) {
          await mkdir(uploadRoot, { recursive: true });
        }
        const st = await statfs(uploadRoot);
        const freeBytes = Number(st.bavail) * Number(st.bsize);
        if (freeBytes < MIN_FREE_DISK_BYTES) {
          return NextResponse.json(
            {
              error: "ストレージの空き容量が不足しています。しばらく待ってから再試行してください。",
            },
            { status: 507 },
          );
        }
      } catch {}

      const randomBytes = crypto.randomBytes(16).toString("hex");
      const ext = ALLOWED_MIME_TYPES[detectedType];
      const fileName = `${Date.now()}-${randomBytes}.${ext}`;

      const safeType = type as UploadType;
      const uploadDir = path.join(process.cwd(), "data", "uploads", safeType);
      if (!existsSync(uploadDir)) {
        await mkdir(uploadDir, { recursive: true });
      }

      const filePath = path.join(uploadDir, fileName);

      await writeFile(filePath, outBuffer);

      db.run(
        "INSERT INTO upload_files (path, user_id, bytes) VALUES (?, ?, ?) " +
          "ON CONFLICT(path) DO UPDATE SET user_id = excluded.user_id, bytes = excluded.bytes",
        [safeType + "/" + fileName, authUser.userId, outBuffer.length],
      );
      await saveDb();

      const url = `/api/uploads/${safeType}/${fileName}`;

      console.log("Upload successful:", url);

      return NextResponse.json({ success: true, url });
    } finally {
      releaseUploadLock();
    }
  } catch (error) {
    console.error("Upload error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
