import { NextRequest, NextResponse } from "next/server";
import { incrementViewsBatch } from "@/lib/models/post";

// 複数の投稿のインプレッションを一括で増加
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { postIds } = body;

    if (!postIds || !Array.isArray(postIds) || postIds.length === 0) {
      return NextResponse.json(
        { error: "postIds array is required" },
        { status: 400 }
      );
    }

    await incrementViewsBatch(postIds);

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Increment views error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
