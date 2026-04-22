import { NextRequest, NextResponse } from "next/server";
import fs from "fs";
import path from "path";

// 管理者認証チェック
function verifyAdmin(request: NextRequest): boolean {
  const token = request.headers.get("X-Admin-Token");
  if (!token) return false;
  
  try {
    const decoded = atob(token);
    const [id, password] = decoded.split(":");
    return id === process.env.ADMIN_DASHBOARD_ID && password === process.env.ADMIN_DASHBOARD_PASSWORD;
  } catch {
    return false;
  }
}

interface FileInfo {
  name: string;
  path: string;
  type: string;
  size: number;
  sizeFormatted: string;
  createdAt: string;
  url: string;
}

function formatBytes(bytes: number): string {
  if (bytes === 0) return "0 B";
  const k = 1024;
  const sizes = ["B", "KB", "MB", "GB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + " " + sizes[i];
}

function getFilesRecursively(dir: string, baseDir: string, type: string): FileInfo[] {
  const files: FileInfo[] = [];
  
  if (!fs.existsSync(dir)) return files;

  const items = fs.readdirSync(dir);
  
  for (const item of items) {
    const fullPath = path.join(dir, item);
    const stat = fs.statSync(fullPath);
    
    if (stat.isDirectory()) {
      files.push(...getFilesRecursively(fullPath, baseDir, type));
    } else {
      const relativePath = fullPath.replace(baseDir, "").replace(/\\/g, "/");
      files.push({
        name: item,
        path: relativePath,
        type,
        size: stat.size,
        sizeFormatted: formatBytes(stat.size),
        createdAt: stat.birthtime.toISOString(),
        url: `/uploads${relativePath}`,
      });
    }
  }
  
  return files;
}

// ファイル一覧取得
export async function GET(request: NextRequest) {
  if (!verifyAdmin(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { searchParams } = new URL(request.url);
    const type = searchParams.get("type") || "all";
    const uploadsDir = path.join(process.cwd(), "public", "uploads");

    let files: FileInfo[] = [];
    let totalSize = 0;

    if (type === "all" || type === "avatar") {
      const avatarDir = path.join(uploadsDir, "avatar");
      files.push(...getFilesRecursively(avatarDir, uploadsDir, "avatar"));
    }

    if (type === "all" || type === "header") {
      const headerDir = path.join(uploadsDir, "header");
      files.push(...getFilesRecursively(headerDir, uploadsDir, "header"));
    }

    if (type === "all" || type === "post") {
      const postDir = path.join(uploadsDir, "post");
      files.push(...getFilesRecursively(postDir, uploadsDir, "post"));
    }

    // サイズ計算
    totalSize = files.reduce((sum, f) => sum + f.size, 0);

    // 日付でソート（新しい順）
    files.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

    // 統計情報
    const stats = {
      totalFiles: files.length,
      totalSize,
      totalSizeFormatted: formatBytes(totalSize),
      byType: {
        avatar: files.filter((f) => f.type === "avatar").length,
        header: files.filter((f) => f.type === "header").length,
        post: files.filter((f) => f.type === "post").length,
      },
    };

    return NextResponse.json({ files, stats });
  } catch (error) {
    console.error("Get files error:", error);
    return NextResponse.json({ error: "Failed to get files" }, { status: 500 });
  }
}

// ファイル削除
export async function DELETE(request: NextRequest) {
  if (!verifyAdmin(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { searchParams } = new URL(request.url);
    const filePath = searchParams.get("path");

    if (!filePath) {
      return NextResponse.json({ error: "File path required" }, { status: 400 });
    }

    // セキュリティチェック: パストラバーサル防止
    const normalizedPath = path.normalize(filePath).replace(/^(\.\.(\/|\\|$))+/, "");
    if (normalizedPath.includes("..")) {
      return NextResponse.json({ error: "Invalid path" }, { status: 400 });
    }

    const fullPath = path.join(process.cwd(), "public", "uploads", normalizedPath);
    const uploadsDir = path.join(process.cwd(), "public", "uploads");

    // uploadsディレクトリ内のファイルのみ削除可能
    if (!fullPath.startsWith(uploadsDir)) {
      return NextResponse.json({ error: "Invalid path" }, { status: 400 });
    }

    if (!fs.existsSync(fullPath)) {
      return NextResponse.json({ error: "File not found" }, { status: 404 });
    }

    fs.unlinkSync(fullPath);

    return NextResponse.json({ success: true, message: "ファイルを削除しました" });
  } catch (error) {
    console.error("Delete file error:", error);
    return NextResponse.json({ error: "Failed to delete file" }, { status: 500 });
  }
}
