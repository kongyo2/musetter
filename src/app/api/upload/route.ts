import { NextRequest, NextResponse } from "next/server";
import { writeFile, mkdir } from "fs/promises";
import path from "path";
import { existsSync } from "fs";
import crypto from "crypto";

// 許可されたアップロードタイプ
const ALLOWED_TYPES = ["avatar", "header", "post", "message", "list", "ad"] as const;
type UploadType = (typeof ALLOWED_TYPES)[number];

// 許可されたMIMEタイプと拡張子（画像と動画）
const ALLOWED_MIME_TYPES: Record<string, string> = {
  // 画像
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/gif": "gif",
  "image/webp": "webp",
  // 動画
  "video/mp4": "mp4",
  "video/webm": "webm",
  "video/quicktime": "mov",
  "video/x-msvideo": "avi",
  // 音声
  "audio/mpeg": "mp3",
  "audio/wav": "wav",
  "audio/ogg": "ogg",
};

// CSRF検証をインポート
import { requireCSRF } from "@/lib/middleware/auth";

// マジックバイトによるファイルタイプ検証（強化版）
function detectFileType(buffer: Buffer): string | null {
  if (buffer.length < 12) return null;
  
  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return "image/jpeg";
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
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
  // GIF: 47 49 46 38 (GIF87a or GIF89a)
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
  // WebP: 52 49 46 46 ... 57 45 42 50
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
  // MP4/MOV: ftyp at offset 4 (various brands)
  if (
    buffer.length > 12 &&
    buffer[4] === 0x66 &&
    buffer[5] === 0x74 &&
    buffer[6] === 0x79 &&
    buffer[7] === 0x70
  ) {
    // Check brand: isom, mp41, mp42, M4V, qt (QuickTime)
    const brand = buffer.slice(8, 12).toString("ascii");
    if (["isom", "mp41", "mp42", "M4V ", "avc1", "iso2"].includes(brand)) {
      return "video/mp4";
    }
    if (brand === "qt  " || brand === "moov") {
      return "video/quicktime";
    }
    // Default to mp4 for other ftyp brands
    return "video/mp4";
  }
  // WebM/MKV: 1A 45 DF A3 (EBML header)
  if (
    buffer[0] === 0x1a &&
    buffer[1] === 0x45 &&
    buffer[2] === 0xdf &&
    buffer[3] === 0xa3
  ) {
    return "video/webm";
  }
  // AVI: 52 49 46 46 ... 41 56 49 20 (RIFF...AVI )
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
  // MP3: FF FB, FF F3, FF F2 or ID3 tag
  if (
    (buffer[0] === 0xff && (buffer[1] === 0xfb || buffer[1] === 0xf3 || buffer[1] === 0xf2)) ||
    (buffer[0] === 0x49 && buffer[1] === 0x44 && buffer[2] === 0x33) // ID3
  ) {
    return "audio/mpeg";
  }
  // WAV: 52 49 46 46 ... 57 41 56 45 (RIFF...WAVE)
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
  // OGG: 4F 67 67 53 (OggS)
  if (
    buffer[0] === 0x4f &&
    buffer[1] === 0x67 &&
    buffer[2] === 0x67 &&
    buffer[3] === 0x53
  ) {
    return "audio/ogg";
  }
  return null;
}

// アップロードレート制限用のストア
const uploadRateLimit = new Map<number, { count: number; resetTime: number }>();

export async function POST(request: NextRequest) {
  try {
    // CSRF検証
    const csrfError = requireCSRF(request);
    if (csrfError) return csrfError;
    
    // JWTトークンから認証済みユーザーを取得
    const { verifyAccessToken } = await import("@/lib/middleware/auth");
    const authUser = await verifyAccessToken(request);
    if (!authUser) {
      return NextResponse.json({ error: "認証が必要です" }, { status: 401 });
    }

    // アップロードレート制限（1時間に50ファイルまで）
    const now = Date.now();
    const userLimit = uploadRateLimit.get(authUser.userId);
    if (userLimit && now < userLimit.resetTime) {
      if (userLimit.count >= 50) {
        return NextResponse.json(
          { error: "アップロード数が上限に達しました。しばらく待ってから再試行してください。" },
          { status: 429 }
        );
      }
      userLimit.count++;
    } else {
      uploadRateLimit.set(authUser.userId, { count: 1, resetTime: now + 60 * 60 * 1000 });
    }

    const formData = await request.formData();
    const file = formData.get("file") as File;
    const type = formData.get("type") as string;

    if (!file) {
      return NextResponse.json({ error: "No file provided" }, { status: 400 });
    }

    // アップロードタイプの検証
    if (!type || !ALLOWED_TYPES.includes(type as UploadType)) {
      return NextResponse.json(
        { error: "Invalid upload type" },
        { status: 400 }
      );
    }

    // ファイルサイズチェック（動画は50MB、画像は5MB）
    const isVideo = file.type.startsWith("video/");
    const maxSize = isVideo ? 50 * 1024 * 1024 : 5 * 1024 * 1024;
    
    if (file.size > maxSize) {
      return NextResponse.json(
        { error: `File size must be less than ${isVideo ? "50MB" : "5MB"}` },
        { status: 400 }
      );
    }

    // MIMEタイプの初期チェック
    if (!ALLOWED_MIME_TYPES[file.type]) {
      return NextResponse.json(
        { error: "File must be a valid image, video, or audio file" },
        { status: 400 }
      );
    }

    const bytes = await file.arrayBuffer();
    const buffer = Buffer.from(bytes);

    // マジックバイトによる実際のファイルタイプ検証
    const detected = detectFileType(buffer);
    let detectedType = file.type;
    
    if (file.type.startsWith("image/")) {
      if (!detected || !ALLOWED_MIME_TYPES[detected]) {
        return NextResponse.json(
          { error: "Invalid file content. File must be a valid image." },
          { status: 400 }
        );
      }
      detectedType = detected;
    } else if (file.type.startsWith("video/") || file.type.startsWith("audio/")) {
      // 動画・音声もマジックバイトで検証（検出できた場合のみ）
      if (detected && detected !== file.type) {
        // 検出されたタイプが許可リストにあり、同じカテゴリなら許可
        const isSameCategory = 
          (file.type.startsWith("video/") && detected.startsWith("video/")) ||
          (file.type.startsWith("audio/") && detected.startsWith("audio/"));
        if (!isSameCategory || !ALLOWED_MIME_TYPES[detected]) {
          return NextResponse.json(
            { error: "Invalid file content. File type mismatch." },
            { status: 400 }
          );
        }
        detectedType = detected;
      }
    }

    // 安全なファイル名を生成（ランダムなハッシュを使用）
    const randomBytes = crypto.randomBytes(16).toString("hex");
    const ext = ALLOWED_MIME_TYPES[detectedType];
    const fileName = `${Date.now()}-${randomBytes}.${ext}`;

    // アップロードディレクトリを作成（パストラバーサル対策済み）
    const safeType = type as UploadType;
    const uploadDir = path.join(process.cwd(), "public", "uploads", safeType);
    if (!existsSync(uploadDir)) {
      await mkdir(uploadDir, { recursive: true });
    }

    const filePath = path.join(uploadDir, fileName);

    // ファイルを保存
    await writeFile(filePath, buffer);

    // 公開URLを返す
    const url = `/uploads/${safeType}/${fileName}`;
    
    console.log("Upload successful:", url);

    return NextResponse.json({ success: true, url });
  } catch (error) {
    console.error("Upload error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
