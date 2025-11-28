import { NextResponse } from "next/server";
import { getDb, saveDb } from "@/lib/db";

// 既存の投稿からメディアURLを抽出して image_url カラムに保存
export async function POST() {
  try {
    const db = await getDb();

    // ミラー投稿を取得（image_url が NULL のもの）
    const result = db.exec(`
      SELECT p.id, p.content, p.image_url
      FROM posts p
      INNER JOIN mirror_posts mp ON mp.sikotter_post_id = p.id
      WHERE p.image_url IS NULL OR p.image_url = ''
    `);

    if (result.length === 0 || result[0].values.length === 0) {
      return NextResponse.json({ message: "No posts to fix", fixed: 0 });
    }

    let fixedCount = 0;

    for (const row of result[0].values) {
      const postId = row[0] as number;
      const content = row[1] as string;

      // コンテンツから rts-pctr.c.yimg.jp の URL を抽出
      const mediaUrlMatch = content.match(
        /https:\/\/rts-pctr\.c\.yimg\.jp\/[^\s\n]+/g
      );

      if (mediaUrlMatch && mediaUrlMatch.length > 0) {
        // 複数の画像URLをカンマ区切りで保存
        const imageUrl = mediaUrlMatch.join(",");

        db.run("UPDATE posts SET image_url = ? WHERE id = ?", [
          imageUrl,
          postId,
        ]);

        fixedCount++;
        console.log(`Fixed post ${postId}: ${imageUrl.substring(0, 50)}...`);
      }
    }

    await saveDb();

    return NextResponse.json({
      message: `Fixed ${fixedCount} posts`,
      fixed: fixedCount,
    });
  } catch (error) {
    console.error("Error fixing media:", error);
    return NextResponse.json(
      { error: "Failed to fix media" },
      { status: 500 }
    );
  }
}

export async function GET() {
  try {
    const db = await getDb();

    // 統計情報を取得
    const totalResult = db.exec(`
      SELECT COUNT(*) FROM posts p
      INNER JOIN mirror_posts mp ON mp.sikotter_post_id = p.id
    `);

    const withMediaResult = db.exec(`
      SELECT COUNT(*) FROM posts p
      INNER JOIN mirror_posts mp ON mp.sikotter_post_id = p.id
      WHERE p.image_url IS NOT NULL AND p.image_url != ''
    `);

    const withoutMediaResult = db.exec(`
      SELECT COUNT(*) FROM posts p
      INNER JOIN mirror_posts mp ON mp.sikotter_post_id = p.id
      WHERE p.image_url IS NULL OR p.image_url = ''
    `);

    // コンテンツにメディアURLが含まれているが image_url が空の投稿
    const needsFixResult = db.exec(`
      SELECT COUNT(*) FROM posts p
      INNER JOIN mirror_posts mp ON mp.sikotter_post_id = p.id
      WHERE (p.image_url IS NULL OR p.image_url = '')
      AND p.content LIKE '%rts-pctr.c.yimg.jp%'
    `);

    return NextResponse.json({
      total: totalResult[0]?.values[0]?.[0] || 0,
      withMedia: withMediaResult[0]?.values[0]?.[0] || 0,
      withoutMedia: withoutMediaResult[0]?.values[0]?.[0] || 0,
      needsFix: needsFixResult[0]?.values[0]?.[0] || 0,
    });
  } catch (error) {
    console.error("Error getting stats:", error);
    return NextResponse.json(
      { error: "Failed to get stats" },
      { status: 500 }
    );
  }
}
