import { NextRequest, NextResponse } from "next/server";

import { getDb, saveDb, saveDbSoon } from "@/lib/db";
import { verifyAccessToken, requireCSRF } from "@/lib/middleware/auth";
import { readJsonSafe } from "@/lib/middleware/readJsonSafe";
import { parseStrictId, parseBoundedInt } from "@/lib/queryParams";
import { checkRateLimit } from "@/lib/rateLimit";
import { checkSpam } from "@/lib/spam";
import { deleteUploadIfUnused } from "@/lib/uploadCleanup";

type MessageReactionSummary = {
  emoji: string;
  count: number;
  users: {
    user_id: number;
    username: string;
    display_name: string;
    avatar_url: string | null;
    created_at: string;
  }[];
};

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const authUser = await verifyAccessToken(request);
    if (!authUser) {
      return NextResponse.json({ error: "認証が必要です" }, { status: 401 });
    }

    const { id } = await params;
    const conversationId = parseStrictId(id);
    if (conversationId === null) {
      return NextResponse.json({ error: "Invalid ID" }, { status: 400 });
    }
    const { searchParams } = new URL(request.url);
    const userId = searchParams.get("userId");
    const msgLimit = parseBoundedInt(searchParams.get("limit"), 500, 1, 500);
    const msgOffset = parseBoundedInt(searchParams.get("offset"), 0, 0, 1000000);

    const readerId = parseStrictId(userId);
    if (readerId === null || readerId !== authUser.userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
    }

    const db = await getDb();

    const memberCheck = db.exec(
      "SELECT 1 FROM conversation_participants WHERE conversation_id = ? AND user_id = ? LIMIT 1",
      [conversationId, readerId],
    );
    if (memberCheck.length === 0 || memberCheck[0].values.length === 0) {
      return NextResponse.json({ error: "この会話に参加していません" }, { status: 403 });
    }

    const conversationKind = db.exec("SELECT is_group FROM conversations WHERE id = ?", [
      conversationId,
    ]);
    const isGroupConversation =
      conversationKind.length > 0 &&
      conversationKind[0].values.length > 0 &&
      Number(conversationKind[0].values[0][0]) === 1;
    const participantCountResult = db.exec(
      "SELECT COUNT(*) FROM conversation_participants WHERE conversation_id = ?",
      [conversationId],
    );
    const participantCount =
      participantCountResult.length > 0 && participantCountResult[0].values.length > 0
        ? Number(participantCountResult[0].values[0][0])
        : 0;
    const readerLastReadResult = db.exec(
      "SELECT COALESCE(last_read_message_id, 0) FROM conversation_participants WHERE conversation_id = ? AND user_id = ?",
      [conversationId, readerId],
    );
    const readerLastReadId =
      readerLastReadResult.length > 0 && readerLastReadResult[0].values.length > 0
        ? Number(readerLastReadResult[0].values[0][0] ?? 0)
        : 0;
    if (!isGroupConversation || participantCount <= 2) {
      const { isBlockedBetween } = await import("@/lib/privacy");
      const others = db.exec(
        "SELECT user_id FROM conversation_participants WHERE conversation_id = ? AND user_id != ?",
        [conversationId, readerId],
      );
      const otherIds = others.length > 0 ? others[0].values.map((v) => Number(v[0])) : [];
      for (const otherId of otherIds) {
        if (await isBlockedBetween(readerId, otherId)) {
          return NextResponse.json(
            { error: "ブロック関係にあるためメッセージを送信できません" },
            { status: 403 },
          );
        }
      }
    }

    try {
      db.run("ALTER TABLE messages ADD COLUMN image_url TEXT");
    } catch {}

    const result = db.exec(
      `
      SELECT * FROM (
        SELECT 
          m.id, m.content, m.sender_id, m.is_read, m.created_at, m.image_url,
          u.username, u.display_name, u.avatar_url
        FROM messages m
        JOIN users u ON m.sender_id = u.id
        WHERE m.conversation_id = ?
          AND m.sender_id NOT IN (
            SELECT blocked_user_id FROM user_blocks WHERE user_id = ?
            UNION
            SELECT user_id FROM user_blocks WHERE blocked_user_id = ?
          )
        ORDER BY m.created_at DESC, m.id DESC
        LIMIT ? OFFSET ?
      )
      ORDER BY created_at ASC, id ASC
    `,
      [conversationId, readerId, readerId, msgLimit, msgOffset],
    );

    const readerSettingResult = db.exec(
      "SELECT show_read_receipts, filter_low_quality FROM users WHERE id = ?",
      [readerId],
    );
    const readerSettingRow =
      readerSettingResult.length > 0 && readerSettingResult[0].values.length > 0
        ? readerSettingResult[0].values[0]
        : null;
    const filterLowQuality = readerSettingRow ? Number(readerSettingRow[1]) !== 0 : true;

    const otherReceiptSetting = db.exec(
      "SELECT u.show_read_receipts, COALESCE(cp.last_read_message_id, 0) FROM conversation_participants cp JOIN users u ON u.id = cp.user_id WHERE cp.conversation_id = ? AND cp.user_id != ?",
      [conversationId, readerId],
    );
    const otherReadStates =
      otherReceiptSetting.length > 0
        ? otherReceiptSetting[0].values.map((v) => ({
            show: Number(v[0]) !== 0,
            lastReadId: Number(v[1] ?? 0),
          }))
        : [];
    const receiptsHidden = otherReadStates.some((state) => !state.show);
    const allOthersReadMessage = (messageId: number) =>
      otherReadStates.length > 0 && otherReadStates.every((state) => state.lastReadId >= messageId);

    const messages =
      result.length > 0
        ? result[0].values.map((row) => {
            const content = String(row[1] ?? "");
            const isFiltered =
              filterLowQuality &&
              Number(row[2]) !== readerId &&
              content.length > 0 &&
              checkSpam(content).score >= 50;
            return {
              id: row[0],
              content: row[1],
              sender_id: row[2],
              is_read:
                Number(row[2]) === readerId
                  ? !receiptsHidden && allOthersReadMessage(Number(row[0]))
                  : readerLastReadId >= Number(row[0]),
              created_at: row[4],
              image_url: row[5],
              username: row[6],
              display_name: row[7],
              avatar_url: row[8],
              is_filtered: isFiltered,
            };
          })
        : [];

    const reactionMap = new Map<number, Map<string, MessageReactionSummary>>();
    const messageIds = messages.map((message) => Number(message.id));
    if (messageIds.length > 0) {
      const reactionResult = db.exec(
        `SELECT mr.message_id, mr.emoji, mr.user_id, u.username, u.display_name, u.avatar_url, mr.created_at
         FROM message_reactions mr
         JOIN users u ON u.id = mr.user_id
         WHERE mr.message_id IN (${messageIds.map(() => "?").join(",")})
         ORDER BY mr.created_at ASC, mr.id ASC`,
        messageIds,
      );
      if (reactionResult.length > 0) {
        for (const row of reactionResult[0].values) {
          const messageId = Number(row[0]);
          const emoji = String(row[1]);
          let byEmoji = reactionMap.get(messageId);
          if (!byEmoji) {
            byEmoji = new Map();
            reactionMap.set(messageId, byEmoji);
          }
          let summary = byEmoji.get(emoji);
          if (!summary) {
            summary = { emoji, count: 0, users: [] };
            byEmoji.set(emoji, summary);
          }
          summary.count += 1;
          summary.users.push({
            user_id: Number(row[2]),
            username: String(row[3] ?? ""),
            display_name: String(row[4] ?? ""),
            avatar_url: row[5] === null ? null : String(row[5]),
            created_at: String(row[6] ?? ""),
          });
        }
      }
    }
    const messagesWithReactions = messages.map((message) => {
      const grouped = reactionMap.get(Number(message.id));
      return { ...message, reactions: grouped ? Array.from(grouped.values()) : [] };
    });

    const latestUnreadResult = db.exec(
      "SELECT MAX(id) FROM messages WHERE conversation_id = ? AND sender_id != ? AND sender_id NOT IN (SELECT blocked_user_id FROM user_blocks WHERE user_id = ? UNION SELECT user_id FROM user_blocks WHERE blocked_user_id = ?)",
      [conversationId, readerId, readerId, readerId],
    );
    const latestUnreadId =
      latestUnreadResult.length > 0 && latestUnreadResult[0].values.length > 0
        ? Number(latestUnreadResult[0].values[0][0] ?? 0)
        : 0;
    if (latestUnreadId > 0) {
      db.run(
        "UPDATE conversation_participants SET last_read_message_id = ? WHERE conversation_id = ? AND user_id = ?",
        [latestUnreadId, conversationId, readerId],
      );
      if (!isGroupConversation || participantCount <= 2) {
        db.run(
          "UPDATE messages SET is_read = 1 WHERE conversation_id = ? AND sender_id != ? AND sender_id NOT IN (SELECT blocked_user_id FROM user_blocks WHERE user_id = ? UNION SELECT user_id FROM user_blocks WHERE blocked_user_id = ?)",
          [conversationId, readerId, readerId, readerId],
        );
      }
    }
    void saveDbSoon();

    return NextResponse.json(messagesWithReactions);
  } catch (error) {
    console.error("Get messages error:", error);
    return NextResponse.json({ error: "Failed to get messages" }, { status: 500 });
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

    const rateLimit = checkRateLimit(`message-send:${authUser.userId}`, {
      windowMs: 60 * 1000,
      maxRequests: 30,
    });
    if (!rateLimit.allowed) {
      const retryAfter =
        rateLimit.retryAfter ?? Math.ceil((rateLimit.resetTime - Date.now()) / 1000);
      return NextResponse.json(
        { error: "メッセージの送信が多すぎます。しばらく待ってから再試行してください。" },
        { status: 429, headers: { "Retry-After": String(Math.max(1, retryAfter)) } },
      );
    }

    const { id } = await params;
    const conversationId = parseStrictId(id);
    if (conversationId === null) {
      return NextResponse.json({ error: "Invalid ID" }, { status: 400 });
    }
    const { userId, content, imageUrl } = await readJsonSafe(request);

    if (
      (content !== undefined && content !== null && typeof content !== "string") ||
      (imageUrl !== undefined && imageUrl !== null && typeof imageUrl !== "string")
    ) {
      return NextResponse.json(
        { error: "content と imageUrl は文字列で指定してください" },
        { status: 400 },
      );
    }

    if (!userId || Number(userId) !== authUser.userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
    }

    const hasContentBody = typeof content === "string" && content.trim().length > 0;
    const hasImageBody = typeof imageUrl === "string" && imageUrl.trim().length > 0;
    if (!hasContentBody && !hasImageBody) {
      return NextResponse.json({ error: "メッセージ本文または画像が必要です" }, { status: 400 });
    }
    if (typeof content === "string" && content.length > 1000) {
      return NextResponse.json(
        { error: "メッセージは1000文字以内で入力してください" },
        { status: 400 },
      );
    }

    let safeImageUrl: string | null = null;
    if (hasImageBody) {
      const trimmedImage = imageUrl.trim();
      if (!trimmedImage.startsWith("/uploads/") && !trimmedImage.startsWith("/api/uploads/")) {
        return NextResponse.json({ error: "画像URLが不正です" }, { status: 400 });
      }
      if (trimmedImage.length > 2048) {
        return NextResponse.json({ error: "画像URLが長すぎます" }, { status: 400 });
      }
      safeImageUrl = trimmedImage;
    }

    const db = await getDb();

    const memberCheck = db.exec(
      "SELECT 1 FROM conversation_participants WHERE conversation_id = ? AND user_id = ? LIMIT 1",
      [conversationId, userId],
    );
    if (memberCheck.length === 0 || memberCheck[0].values.length === 0) {
      return NextResponse.json({ error: "この会話に参加していません" }, { status: 403 });
    }

    const conversationKind = db.exec("SELECT is_group FROM conversations WHERE id = ?", [
      conversationId,
    ]);
    const isGroupConversation =
      conversationKind.length > 0 &&
      conversationKind[0].values.length > 0 &&
      Number(conversationKind[0].values[0][0]) === 1;
    const participantCountResult = db.exec(
      "SELECT COUNT(*) FROM conversation_participants WHERE conversation_id = ?",
      [conversationId],
    );
    const participantCount =
      participantCountResult.length > 0 && participantCountResult[0].values.length > 0
        ? Number(participantCountResult[0].values[0][0])
        : 0;
    if (!isGroupConversation || participantCount <= 2) {
      const { isBlockedBetween, isSuspendedUser } = await import("@/lib/privacy");
      const others = db.exec(
        "SELECT user_id FROM conversation_participants WHERE conversation_id = ? AND user_id != ?",
        [conversationId, userId],
      );
      const otherIds = others.length > 0 ? others[0].values.map((v) => Number(v[0])) : [];
      for (const otherId of otherIds) {
        if (await isSuspendedUser(otherId)) {
          return NextResponse.json(
            { error: "このユーザーにはメッセージを送信できません" },
            { status: 403 },
          );
        }
        if (await isBlockedBetween(userId, otherId)) {
          return NextResponse.json(
            { error: "ブロック関係にあるためメッセージを送信できません" },
            { status: 403 },
          );
        }
      }
    }

    try {
      db.run("ALTER TABLE messages ADD COLUMN image_url TEXT");
    } catch {}

    db.run(
      "INSERT INTO messages (conversation_id, sender_id, content, image_url) VALUES (?, ?, ?, ?)",
      [conversationId, userId, content ? content.slice(0, 1000) : "", safeImageUrl],
    );

    db.run("UPDATE conversations SET updated_at = CURRENT_TIMESTAMP WHERE id = ?", [
      conversationId,
    ]);

    const msgResult = db.exec("SELECT last_insert_rowid()");
    const messageId = msgResult[0]?.values[0]?.[0];

    await saveDb();

    {
      const { createNotification } = await import("@/lib/models/notification");
      const others = db.exec(
        "SELECT user_id FROM conversation_participants WHERE conversation_id = ? AND user_id != ?",
        [conversationId, userId],
      );
      if (others.length > 0) {
        for (const v of others[0].values) {
          await createNotification(Number(v[0]), userId, "dm", undefined, undefined, {
            data: { conversation_id: conversationId, message_id: Number(messageId) },
          });
        }
      }
    }

    return NextResponse.json({ success: true, messageId });
  } catch (error) {
    console.error("Send message error:", error);
    return NextResponse.json({ error: "Failed to send message" }, { status: 500 });
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const csrfError = requireCSRF(request);
    if (csrfError) return csrfError;

    const authUser = await verifyAccessToken(request);
    if (!authUser) {
      return NextResponse.json({ error: "認証が必要です" }, { status: 401 });
    }

    const { id } = await params;
    const conversationId = parseStrictId(id);
    if (conversationId === null) {
      return NextResponse.json({ error: "Invalid ID" }, { status: 400 });
    }
    const { userId, messageId } = await readJsonSafe(request);

    if (!userId || Number(userId) !== authUser.userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
    }

    if (typeof messageId !== "number" || !Number.isInteger(messageId) || messageId <= 0) {
      return NextResponse.json({ error: "messageId が不正です" }, { status: 400 });
    }

    const db = await getDb();

    const msg = db.exec(
      "SELECT sender_id, image_url FROM messages WHERE id = ? AND conversation_id = ?",
      [messageId, conversationId],
    );

    if (msg.length === 0 || msg[0].values.length === 0) {
      return NextResponse.json({ error: "Message not found" }, { status: 404 });
    }

    if (msg[0].values[0][0] !== Number(userId)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
    }

    const messageImageUrl = msg[0].values[0][1] ? String(msg[0].values[0][1]) : null;

    db.run("DELETE FROM message_reactions WHERE message_id = ?", [messageId]);
    db.run("DELETE FROM messages WHERE id = ?", [messageId]);
    await saveDb();

    if (messageImageUrl) await deleteUploadIfUnused(db, messageImageUrl);

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Delete message error:", error);
    return NextResponse.json({ error: "Failed to delete message" }, { status: 500 });
  }
}
