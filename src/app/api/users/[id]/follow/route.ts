import { NextRequest, NextResponse } from "next/server";
import { followUser, unfollowUser, isFollowing, getFollowStats } from "@/lib/models/follow";
import { getUserById } from "@/lib/models/user";
import { createNotification } from "@/lib/models/notification";
import { verifyAccessToken } from "@/lib/middleware/auth";
import { checkRateLimit, rateLimitPresets } from "@/lib/rateLimit";

// フォロー状態を取得
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const targetUserId = parseInt(id);
    
    if (isNaN(targetUserId)) {
      return NextResponse.json({ error: "Invalid user ID" }, { status: 400 });
    }

    // クエリパラメータから現在のユーザーIDを取得
    const currentUserId = request.nextUrl.searchParams.get("currentUserId");
    
    // フォロー統計を取得
    const stats = await getFollowStats(targetUserId);
    
    // 現在のユーザーがフォローしているかチェック
    let isFollowingUser = false;
    let isFollowedByUser = false;
    if (currentUserId) {
      const currentUserIdNum = parseInt(currentUserId);
      isFollowingUser = await isFollowing(currentUserIdNum, targetUserId);
      // 相手が自分をフォローしているかチェック
      isFollowedByUser = await isFollowing(targetUserId, currentUserIdNum);
    }

    return NextResponse.json({
      ...stats,
      isFollowing: isFollowingUser,
      isFollowedBy: isFollowedByUser,
    });
  } catch (error) {
    console.error("Failed to get follow status:", error);
    return NextResponse.json({ error: "Failed to get follow status" }, { status: 500 });
  }
}

// フォローする
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    // JWTトークンから認証済みユーザーを取得
    const authUser = await verifyAccessToken(request);
    if (!authUser) {
      console.log("Follow API: 認証失敗 - トークンなしまたは無効");
      return NextResponse.json({ error: "認証が必要です" }, { status: 401 });
    }

    const { id } = await params;
    const targetUserId = parseInt(id);
    
    if (isNaN(targetUserId)) {
      return NextResponse.json({ error: "Invalid user ID" }, { status: 400 });
    }

    // レート制限チェック
    const rateLimit = checkRateLimit(`follow:${authUser.userId}`, rateLimitPresets.engagement);
    if (!rateLimit.allowed) {
      console.log("Follow API: レート制限 - userId:", authUser.userId);
      return NextResponse.json(
        { error: "操作が多すぎます。しばらく待ってから再試行してください。" },
        { status: 429 }
      );
    }

    // 認証済みユーザーのIDを使用
    const followerId = authUser.userId;

    // ターゲットユーザーが存在するか確認
    const targetUser = await getUserById(targetUserId);
    if (!targetUser) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    // 自分自身をフォローしようとした場合はエラー
    if (followerId === targetUserId) {
      return NextResponse.json({ error: "自分自身をフォローすることはできません" }, { status: 400 });
    }

    const result = await followUser(followerId, targetUserId);
    console.log("Follow API: followUser result:", result, "follower:", followerId, "target:", targetUserId);
    
    if (!result) {
      // 既にフォロー済みの場合
      const stats = await getFollowStats(targetUserId);
      return NextResponse.json({
        success: true,
        ...stats,
        isFollowing: true,
        message: "既にフォロー済みです"
      });
    }
    
    // フォロー通知を送る
    await createNotification(targetUserId, followerId, "follow");
    
    // コイン報酬を付与（初回フォロー時のみ - 過去にフォローしたことがあるかチェック）
    try {
      const { addCoins, hasReceivedReward } = await import('@/lib/models/wallet');
      const { COIN_REWARDS, TRANSACTION_TYPES } = await import('@/lib/db/schema-economy');
      
      // 過去にこのユーザーをフォローして報酬を受け取ったことがあるかチェック
      const alreadyRewarded = await hasReceivedReward(followerId, TRANSACTION_TYPES.FOLLOWING_REWARD, targetUserId);
      
      if (!alreadyRewarded) {
        // フォローされた人に報酬
        await addCoins(targetUserId, COIN_REWARDS.RECEIVED_FOLLOW, TRANSACTION_TYPES.FOLLOW_REWARD, 'フォロー報酬', followerId);
        
        // フォローした人にも報酬
        await addCoins(followerId, COIN_REWARDS.FOLLOW_USER, TRANSACTION_TYPES.FOLLOWING_REWARD, 'フォロー報酬', targetUserId);
      }
    } catch (e) {
      console.error('Failed to add follow reward:', e);
    }
    
    const stats = await getFollowStats(targetUserId);

    return NextResponse.json({
      success: true,
      ...stats,
      isFollowing: true,
    });
  } catch (error) {
    console.error("Failed to follow user:", error);
    const message = error instanceof Error ? error.message : "Failed to follow user";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

// フォロー解除
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    // JWTトークンから認証済みユーザーを取得
    const authUser = await verifyAccessToken(request);
    if (!authUser) {
      return NextResponse.json({ error: "認証が必要です" }, { status: 401 });
    }

    const { id } = await params;
    const targetUserId = parseInt(id);
    
    if (isNaN(targetUserId)) {
      return NextResponse.json({ error: "Invalid user ID" }, { status: 400 });
    }

    // 認証済みユーザーのIDを使用
    const followerId = authUser.userId;

    await unfollowUser(followerId, targetUserId);
    const stats = await getFollowStats(targetUserId);

    return NextResponse.json({
      success: true,
      ...stats,
      isFollowing: false,
    });
  } catch (error) {
    console.error("Failed to unfollow user:", error);
    return NextResponse.json({ error: "Failed to unfollow user" }, { status: 500 });
  }
}
