import { NextRequest, NextResponse } from "next/server";

import { verifyAccessToken, requireCSRF } from "@/lib/middleware/auth";
import { readJsonSafe } from "@/lib/middleware/readJsonSafe";
import {
  sendFollowRequest,
  approveFollowRequest,
  rejectFollowRequest,
  getPendingFollowRequests,
  isUserPrivate,
  followUser,
} from "@/lib/models/follow";
import { createNotification } from "@/lib/models/notification";
import { getUserById } from "@/lib/models/user";
import { parseStrictId } from "@/lib/queryParams";
import { checkRateLimit, rateLimitPresets } from "@/lib/rateLimit";

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const authUser = await verifyAccessToken(request);
    if (!authUser) {
      return NextResponse.json({ error: "認証が必要です" }, { status: 401 });
    }

    const { id } = await params;
    const userId = parseStrictId(id);

    if (userId === null) {
      return NextResponse.json({ error: "Invalid user ID" }, { status: 400 });
    }

    if (authUser.userId !== userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
    }

    const requests = await getPendingFollowRequests(userId);

    const requestsWithUsers = await Promise.all(
      requests.map(async (req) => {
        const user = await getUserById(req.requester_id);
        return {
          ...req,
          user: user
            ? {
                id: user.id,
                username: user.username,
                display_name: user.display_name,
                avatar_url: user.avatar_url,
                bio: user.bio,
              }
            : null,
        };
      }),
    );

    return NextResponse.json(requestsWithUsers.filter((r) => r.user));
  } catch (error) {
    console.error("Failed to get follow requests:", error);
    return NextResponse.json({ error: "Failed to get follow requests" }, { status: 500 });
  }
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const csrfError = requireCSRF(request);
    if (csrfError) return csrfError;

    const authUser = await verifyAccessToken(request);
    if (!authUser) {
      return NextResponse.json({ error: "認証が必要です" }, { status: 401 });
    }

    const { id } = await params;
    const targetUserId = parseStrictId(id);

    if (targetUserId === null) {
      return NextResponse.json({ error: "Invalid user ID" }, { status: 400 });
    }

    const rateLimit = checkRateLimit(`follow:${authUser.userId}`, rateLimitPresets.engagement);
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: "操作が多すぎます。しばらく待ってから再試行してください。" },
        { status: 429 },
      );
    }

    const requesterId = authUser.userId;

    if (requesterId === targetUserId) {
      return NextResponse.json(
        { error: "自分自身をフォローすることはできません" },
        { status: 400 },
      );
    }

    const targetUser = await getUserById(targetUserId);
    if (!targetUser) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    const { isBlockedBetween, isSuspendedUser } = await import("@/lib/privacy");
    if (await isSuspendedUser(targetUserId)) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }
    if (await isBlockedBetween(requesterId, targetUserId)) {
      return NextResponse.json(
        { error: "ブロック関係にあるためフォローできません" },
        { status: 403 },
      );
    }

    const isPrivate = await isUserPrivate(targetUserId);

    if (isPrivate) {
      await sendFollowRequest(requesterId, targetUserId);
      await createNotification(targetUserId, requesterId, "follow");
      return NextResponse.json({ success: true, status: "pending" });
    } else {
      await followUser(requesterId, targetUserId);
      await createNotification(targetUserId, requesterId, "follow");
      return NextResponse.json({ success: true, status: "following" });
    }
  } catch (error) {
    console.error("Failed to send follow request:", error);
    return NextResponse.json({ error: "フォローリクエストの処理に失敗しました" }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const csrfError = requireCSRF(request);
    if (csrfError) return csrfError;

    const authUser = await verifyAccessToken(request);
    if (!authUser) {
      return NextResponse.json({ error: "認証が必要です" }, { status: 401 });
    }

    const { id } = await params;
    const targetUserId = parseStrictId(id);

    if (targetUserId === null) {
      return NextResponse.json({ error: "Invalid user ID" }, { status: 400 });
    }

    if (authUser.userId !== targetUserId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
    }

    const body = await readJsonSafe(request);
    const { requesterId, action } = body;

    if (!requesterId || !action) {
      return NextResponse.json({ error: "Requester ID and action are required" }, { status: 400 });
    }

    if (typeof requesterId !== "number" || requesterId <= 0) {
      return NextResponse.json({ error: "Invalid requester ID" }, { status: 400 });
    }

    if (action === "approve") {
      const approved = await approveFollowRequest(requesterId, targetUserId);
      if (!approved) {
        return NextResponse.json(
          { error: "保留中のフォローリクエストが見つかりません" },
          { status: 404 },
        );
      }
      await createNotification(requesterId, targetUserId, "follow");
      return NextResponse.json({ success: true, action: "approved" });
    } else if (action === "reject") {
      await rejectFollowRequest(requesterId, targetUserId);
      return NextResponse.json({ success: true, action: "rejected" });
    } else {
      return NextResponse.json({ error: "Invalid action" }, { status: 400 });
    }
  } catch (error) {
    console.error("Failed to process follow request:", error);
    return NextResponse.json({ error: "Failed to process follow request" }, { status: 500 });
  }
}
